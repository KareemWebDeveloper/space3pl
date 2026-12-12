import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { InvalidAgentRecommendationError, validateInventoryRecommendation, validateLogisticsRecommendation } from '../../agents/recommendation-contracts';
import { OrderAnalysisService } from '../../business/orders/services/order-analysis.service';
import { OrderStatus, StepStatus, WorkflowStatus } from '../../common/statuses';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { WORKFLOW_TYPE, WorkflowExecutionMode, WorkflowStepKey } from '../../workflows/workflow.constants';

const MAX_FACT_ROWS = 200;

function recommendation(output: unknown): unknown {
  if (typeof output !== 'object' || output === null || Array.isArray(output) || !('recommendation' in output)) {
    throw new ConflictException('Workflow has no valid AI recommendation');
  }
  return output.recommendation;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

@Injectable()
export class ApprovalProposalService {
  constructor(private readonly prisma: PrismaService, private readonly analysis: OrderAnalysisService) {}

  async preview(workflowId: string) {
    return this.prisma.$transaction((tx) => this.build(tx, workflowId, [WorkflowStatus.COMPLETED]));
  }

  async build(tx: Prisma.TransactionClient, workflowId: string, allowedStatuses: readonly WorkflowStatus[]) {
      const workflow = await tx.workflow.findUnique({
        where: { id: workflowId },
        select: { id: true, orderId: true, type: true, status: true, executionMode: true, steps: {
          select: { stepKey: true, status: true, output: true },
        } },
      });
      if (!workflow) throw new NotFoundException('Workflow not found');
      if (workflow.type !== WORKFLOW_TYPE || !allowedStatuses.some((status) => status === workflow.status) ||
          workflow.executionMode !== WorkflowExecutionMode.AI) {
        throw new ConflictException('A completed AI analysis is required');
      }
      const inventoryStep = workflow.steps.find((step) => step.stepKey === WorkflowStepKey.INVENTORY_ANALYSIS);
      const logisticsStep = workflow.steps.find((step) => step.stepKey === WorkflowStepKey.LOGISTICS_ANALYSIS);
      if (inventoryStep?.status !== StepStatus.COMPLETED || logisticsStep?.status !== StepStatus.COMPLETED) {
        throw new ConflictException('A completed AI analysis is required');
      }
      const inventoryOutput = recommendation(inventoryStep.output);
      const logisticsOutput = recommendation(logisticsStep.output);
      const order = await this.analysis.order(workflow.orderId, MAX_FACT_ROWS, tx);
      if (order.status !== OrderStatus.PENDING) {
        return { status: 'REVIEW_REQUIRED' as const, reason: 'ORDER_NOT_PENDING' as const };
      }
      const inventoryFacts = await this.analysis.inventory(order, MAX_FACT_ROWS, false, tx);
      const origins = [...new Set(inventoryFacts.items.flatMap((item) => item.inventory)
        .filter((stock) => stock.warehouseId !== order.primaryWarehouseId && stock.availableQuantity > 0)
        .map((stock) => stock.warehouseId))];
      const routes = await this.analysis.routes(order, MAX_FACT_ROWS, origins, tx);
      const shippingOptions = await this.analysis.shipping(order, MAX_FACT_ROWS, true, tx);
      let inventory: ReturnType<typeof validateInventoryRecommendation>;
      let logistics: ReturnType<typeof validateLogisticsRecommendation>;
      try {
        inventory = validateInventoryRecommendation(inventoryOutput, inventoryFacts);
        logistics = validateLogisticsRecommendation(logisticsOutput, inventory, inventoryFacts, {
          primaryWarehouseId: order.primaryWarehouseId, destinationZone: order.destinationZone,
          currency: order.currency, transferRoutes: routes, shippingOptions,
        });
      } catch (error) {
        if (error instanceof InvalidAgentRecommendationError) {
          return { status: 'REVIEW_REQUIRED' as const, reason: 'RECOMMENDATION_NO_LONGER_VALID' as const };
        }
        throw error;
      }
      if (!logistics.strategy) return { status: 'REVIEW_REQUIRED' as const, reason: 'NO_STRATEGY' as const };

      const selectedRoutes = routes.filter((route) => logistics.strategy?.transferRouteIds.includes(route.id))
        .sort((a, b) => compare(a.id, b.id))
        .map(({ id, originWarehouseId, destinationWarehouseId, durationHours, costCents, currency }) =>
          ({ id, originWarehouseId, destinationWarehouseId, durationHours, costCents, currency }));
      const shipping = shippingOptions.find((option) => option.id === logistics.strategy?.shippingOptionId);
      if (!shipping) throw new ConflictException('Selected shipping option is missing');
      const transfers = inventory.allocations
        .filter((allocation) => allocation.warehouseId !== order.primaryWarehouseId)
        .sort((a, b) => compare(a.productId, b.productId) || compare(a.warehouseId, b.warehouseId))
        .map((allocation) => {
          const route = selectedRoutes.find((item) => item.originWarehouseId === allocation.warehouseId);
          if (!route) throw new ConflictException('Selected transfer route is missing');
          return {
            type: 'TRANSFER_STOCK' as const, productId: allocation.productId, quantity: allocation.quantity,
            originWarehouseId: allocation.warehouseId, destinationWarehouseId: order.primaryWarehouseId, routeId: route.id,
          };
        });
      const reservations = [...order.items].sort((a, b) => compare(a.productId, b.productId)).map((item) => ({
        type: 'RESERVE_STOCK' as const, productId: item.productId, quantity: item.quantity, warehouseId: order.primaryWarehouseId,
      }));
      const proposal = {
        version: 1 as const, workflowId: workflow.id, orderId: order.id,
        order: { primaryWarehouseId: order.primaryWarehouseId, destinationZone: order.destinationZone,
          currency: order.currency, promisedDeliveryAt: order.promisedDeliveryAt.toISOString() },
        actions: [...transfers, ...reservations],
        transferRoutes: selectedRoutes,
        shippingSelection: {
          id: shipping.id, warehouseId: shipping.warehouseId, destinationZone: shipping.destinationZone,
          serviceName: shipping.serviceName, durationHours: shipping.durationHours, costCents: shipping.costCents,
          currency: shipping.currency,
        },
      };
      return {
        status: 'PROPOSAL_PREVIEW' as const,
        proposal,
        proposalHash: createHash('sha256').update(JSON.stringify(proposal), 'utf8').digest('hex'),
      };
  }
}
