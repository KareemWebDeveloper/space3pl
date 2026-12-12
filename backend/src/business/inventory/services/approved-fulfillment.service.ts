import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ApprovalProposalService } from '../../../approvals/services/approval-proposal.service';
import { ActionStatus, ApprovalStatus, OrderStatus, ReservationStatus, TransferStatus, UserRole, WorkflowStatus } from '../../../common/statuses';
import { PrismaService } from '../../../database/prisma.service';
import { assertTransition } from '../../../workflows/workflow.constants';

@Injectable()
export class ApprovedFulfillmentService {
  private readonly logger = new Logger(ApprovedFulfillmentService.name);

  constructor(private readonly prisma: PrismaService, private readonly proposals: ApprovalProposalService) {}

  async execute(approvalId: string, actorId: string) {
    let started = false;
    const result = await this.prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { id: actorId }, select: { active: true, role: true } });
      if (!actor?.active || actor.role !== UserRole.OWNER) throw new ForbiddenException();
      const approval = await tx.approval.findUnique({ where: { id: approvalId }, include: { workflow: true } });
      if (!approval) throw new NotFoundException('Approval not found');
      if (approval.status !== ApprovalStatus.APPROVED) throw new ConflictException('Approval is not approved');
      const context = approval.workflow.context;
      if (!context || typeof context !== 'object' || Array.isArray(context) ||
          context.requireApproval !== true) throw new ConflictException('Workflow is not an approval workflow');
      if (approval.workflow.status === WorkflowStatus.COMPLETED && context.approvalGate === 'EXECUTED' &&
          context.executedApprovalId === approvalId) {
        return { status: 'COMPLETED' as const, approvalId, workflowId: approval.workflowId };
      }
      if (approval.workflow.status !== WorkflowStatus.PAUSED || context.approvalGate !== 'APPROVED' ||
          approval.workflow.currentStep !== null) throw new ConflictException('Workflow is not ready for execution');
      if (await tx.workflowAction.count({ where: { workflowId: approval.workflowId } }) !== 0) {
        throw new ConflictException('Workflow contains existing actions and requires investigation');
      }
      const storedHash = createHash('sha256').update(JSON.stringify(approval.proposedActions), 'utf8').digest('hex');
      const current = await this.proposals.build(tx, approval.workflowId, [WorkflowStatus.PAUSED]);
      if (storedHash !== approval.proposalHash || current.status !== 'PROPOSAL_PREVIEW' ||
          current.proposalHash !== approval.proposalHash) {
        await tx.workflow.update({ where: { id: approval.workflowId },
          data: { context: { ...context, approvalGate: 'STALE' } } });
        await tx.activityEvent.create({ data: {
          workflowId: approval.workflowId, eventType: 'EXECUTION_REVIEW_REQUIRED',
          message: 'Approved proposal no longer matches current facts', metadata: { approvalId, actorId },
        } });
        return { status: 'REVIEW_REQUIRED' as const, approvalId, workflowId: approval.workflowId };
      }
      started = true;
      const existingReservation = await tx.stockReservation.findFirst({ where: {
        status: ReservationStatus.ACTIVE, action: { workflow: { orderId: approval.workflow.orderId } },
      }, select: { id: true } });
      if (existingReservation) throw new ConflictException('Order already has active reservations');
      assertTransition(WorkflowStatus.PAUSED, WorkflowStatus.COMPLETED);
      const chargedRoutes = new Set<string>();
      for (const [index, proposed] of current.proposal.actions.entries()) {
        const action = await tx.workflowAction.create({ data: {
          workflowId: approval.workflowId, approvalId, actionKey: `proposal-v1-${index}`,
          type: proposed.type, parameters: proposed, status: ActionStatus.RUNNING,
        } });
        let resultId: string;
        if (proposed.type === 'TRANSFER_STOCK') {
          const route = current.proposal.transferRoutes.find((entry) => entry.id === proposed.routeId);
          if (!route) throw new ConflictException('Approved route is unavailable');
          const origin = await tx.warehouseInventory.findUnique({
            where: { warehouseId_productId: { warehouseId: proposed.originWarehouseId, productId: proposed.productId } },
          });
          if (!origin || origin.quantityOnHand - origin.reservedQuantity < proposed.quantity) {
            throw new ConflictException('Approved stock is unavailable');
          }
          const removed = await tx.warehouseInventory.updateMany({
            where: { id: origin.id, quantityOnHand: origin.quantityOnHand, reservedQuantity: origin.reservedQuantity },
            data: { quantityOnHand: { decrement: proposed.quantity } },
          });
          if (removed.count !== 1) throw new ConflictException('Inventory changed concurrently');
          const destination = await tx.warehouseInventory.findUnique({
            where: { warehouseId_productId: { warehouseId: proposed.destinationWarehouseId, productId: proposed.productId } },
          });
          if (destination && destination.quantityOnHand + proposed.quantity > 2147483647) {
            throw new ConflictException('Destination stock exceeds the supported limit');
          }
          if (destination) {
            const added = await tx.warehouseInventory.updateMany({
              where: { id: destination.id, quantityOnHand: destination.quantityOnHand, reservedQuantity: destination.reservedQuantity },
              data: { quantityOnHand: { increment: proposed.quantity } },
            });
            if (added.count !== 1) throw new ConflictException('Inventory changed concurrently');
          } else {
            await tx.warehouseInventory.create({ data: {
              warehouseId: proposed.destinationWarehouseId, productId: proposed.productId,
              quantityOnHand: proposed.quantity, reservedQuantity: 0,
            } });
          }
          const transfer = await tx.stockTransfer.create({ data: {
            actionId: action.id, productId: proposed.productId, originWarehouseId: proposed.originWarehouseId,
            destinationWarehouseId: proposed.destinationWarehouseId, quantity: proposed.quantity, status: TransferStatus.COMPLETED,
            costCents: chargedRoutes.has(route.id) ? 0 : route.costCents, currency: route.currency,
          } });
          chargedRoutes.add(route.id);
          const savedOrigin = await tx.warehouseInventory.findUniqueOrThrow({ where: { id: origin.id } });
          const savedDestination = await tx.warehouseInventory.findUniqueOrThrow({
            where: { warehouseId_productId: { warehouseId: proposed.destinationWarehouseId, productId: proposed.productId } },
          });
          if (savedOrigin.quantityOnHand !== origin.quantityOnHand - proposed.quantity ||
              savedDestination.quantityOnHand !== (destination?.quantityOnHand ?? 0) + proposed.quantity) {
            throw new ConflictException('Transfer verification failed');
          }
          resultId = transfer.id;
        } else {
          const inventory = await tx.warehouseInventory.findUnique({
            where: { warehouseId_productId: { warehouseId: proposed.warehouseId, productId: proposed.productId } },
          });
          if (!inventory || inventory.quantityOnHand - inventory.reservedQuantity < proposed.quantity) {
            throw new ConflictException('Approved stock is unavailable');
          }
          const reserved = await tx.warehouseInventory.updateMany({
            where: { id: inventory.id, quantityOnHand: inventory.quantityOnHand, reservedQuantity: inventory.reservedQuantity },
            data: { reservedQuantity: { increment: proposed.quantity } },
          });
          if (reserved.count !== 1) throw new ConflictException('Inventory changed concurrently');
          const reservation = await tx.stockReservation.create({ data: {
            actionId: action.id, inventoryId: inventory.id, quantity: proposed.quantity, status: ReservationStatus.ACTIVE,
          } });
          const savedInventory = await tx.warehouseInventory.findUniqueOrThrow({ where: { id: inventory.id } });
          if (savedInventory.reservedQuantity !== inventory.reservedQuantity + proposed.quantity) {
            throw new ConflictException('Reservation verification failed');
          }
          resultId = reservation.id;
        }
        await tx.workflowAction.update({ where: { id: action.id }, data: {
          status: ActionStatus.COMPLETED, result: { id: resultId }, completedAt: new Date(),
        } });
        await tx.activityEvent.create({ data: { workflowId: approval.workflowId, eventType: 'ACTION_COMPLETED',
          message: 'Approved action completed', metadata: { approvalId, actionId: action.id, type: proposed.type, actorId } } });
      }
      const orderUpdated = await tx.order.updateMany({
        where: { id: approval.workflow.orderId, status: OrderStatus.PENDING },
        data: { status: OrderStatus.INVENTORY_RESERVED },
      });
      if (orderUpdated.count !== 1) throw new ConflictException('Order changed concurrently');
      await tx.activityEvent.create({ data: { workflowId: approval.workflowId, eventType: 'ORDER_STATUS_CHANGED',
        message: 'Inventory reserved for order', metadata: { orderId: approval.workflow.orderId, approvalId, actorId,
          from: OrderStatus.PENDING, to: OrderStatus.INVENTORY_RESERVED } } });
      const completed = await tx.workflow.updateMany({
        where: { id: approval.workflowId, status: WorkflowStatus.PAUSED, currentStep: null },
        data: { status: WorkflowStatus.COMPLETED, completedAt: new Date(),
          context: { ...context, approvalGate: 'EXECUTED', executedApprovalId: approvalId } },
      });
      if (completed.count !== 1) throw new ConflictException('Workflow changed concurrently');
      await tx.activityEvent.create({ data: { workflowId: approval.workflowId, eventType: 'WORKFLOW_COMPLETED',
        message: 'Approved actions completed and verified', metadata: { approvalId, actorId, from: 'PAUSED', to: 'COMPLETED' } } });
      return { status: 'COMPLETED' as const, approvalId, workflowId: approval.workflowId };
    }).catch(async (error: unknown) => {
      this.logger.error(`Approved fulfillment ${approvalId} failed (${error instanceof Error ? error.name : 'unknown error'})`);
      if (started) {
        try {
          await this.prisma.$transaction(async (tx) => {
            const approval = await tx.approval.findUnique({
              where: { id: approvalId }, select: { status: true, workflowId: true, workflow: { select: { status: true } } },
            });
            if (approval?.status === ApprovalStatus.APPROVED && approval.workflow.status === WorkflowStatus.PAUSED) {
              await tx.activityEvent.create({ data: {
                workflowId: approval.workflowId, eventType: 'EXECUTION_FAILED', message: 'Approved execution failed',
                metadata: { approvalId, actorId },
              } });
            }
          });
        } catch (recordError) {
          this.logger.error(`Could not record fulfillment failure ${approvalId} (${recordError instanceof Error ? recordError.name : 'unknown error'})`);
        }
      }
      throw error;
    });
    if (result.status === 'REVIEW_REQUIRED') throw new ConflictException('Approved proposal is stale; a new investigation is required');
    return result;
  }
}
