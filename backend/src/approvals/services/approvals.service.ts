import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { page, pagination } from '../../business/business.utils';
import { ApprovedFulfillmentService } from '../../business/inventory/services/approved-fulfillment.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ApprovalStatus, WorkflowStatus } from '../../common/statuses';
import { PrismaService } from '../../database/prisma.service';
import { assertTransition } from '../../workflows/workflow.constants';
import { ApprovalProposalService } from './approval-proposal.service';
import { ApprovalDecision, ApprovalDecisionDto } from '../dto/approvals.dto';

@Injectable()
export class ApprovalsService {
  constructor(private readonly prisma: PrismaService, private readonly proposals: ApprovalProposalService,
    private readonly fulfillment: ApprovedFulfillmentService) {}

  list(query: PaginationDto) {
    return page(this.prisma.approval.findMany(pagination(query)), this.prisma.approval.count(), query);
  }

  async detail(id: string) {
    const approval = await this.prisma.approval.findUnique({ where: { id } });
    if (!approval) throw new NotFoundException('Approval not found');
    return approval;
  }

  async decide(id: string, actorId: string, body: ApprovalDecisionDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const approval = await tx.approval.findUnique({ where: { id }, include: { workflow: true } });
      if (!approval) throw new NotFoundException('Approval not found');
      if (approval.status !== ApprovalStatus.PENDING || approval.workflow.status !== WorkflowStatus.WAITING_FOR_APPROVAL) {
        throw new ConflictException('Approval is not pending');
      }
      if (body.proposalHash !== approval.proposalHash) throw new ConflictException('Proposal hash does not match');
      const storedHash = createHash('sha256').update(JSON.stringify(approval.proposedActions), 'utf8').digest('hex');
      const current = await this.proposals.build(tx, approval.workflowId, [WorkflowStatus.WAITING_FOR_APPROVAL]);
      const stale = storedHash !== approval.proposalHash || current.status !== 'PROPOSAL_PREVIEW' ||
        current.proposalHash !== approval.proposalHash;
      const status = stale ? ApprovalStatus.STALE :
        body.decision === ApprovalDecision.APPROVED ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED;
      const workflowStatus = status === ApprovalStatus.REJECTED ? WorkflowStatus.CANCELLED : WorkflowStatus.PAUSED;
      const autoExecute = body.executeApprovedActions ?? !!(approval.workflow.context && typeof approval.workflow.context === 'object' &&
        !Array.isArray(approval.workflow.context) && approval.workflow.context.executeApprovedActions === true);
      assertTransition(approval.workflow.status, workflowStatus);
      const updated = await tx.approval.updateMany({
        where: { id, status: ApprovalStatus.PENDING, proposalHash: body.proposalHash },
        data: { status, decidedAt: new Date(), decidedBy: actorId, ...(body.note !== undefined ? { decisionNote: body.note } : {}) },
      });
      if (updated.count !== 1) throw new ConflictException('Approval changed concurrently');
      const workflow = await tx.workflow.updateMany({
        where: { id: approval.workflowId, status: WorkflowStatus.WAITING_FOR_APPROVAL },
        data: { status: workflowStatus, context: {
          requireApproval: true, approvalGate: status,
          executeApprovedActions: autoExecute,
        },
          ...(workflowStatus === WorkflowStatus.CANCELLED ? { completedAt: new Date() } : {}) },
      });
      if (workflow.count !== 1) throw new ConflictException('Workflow changed concurrently');
      await tx.activityEvent.create({ data: {
        workflowId: approval.workflowId, eventType: `APPROVAL_${status}`,
        message: stale ? 'Approval became stale' : `Approval ${status.toLowerCase()}`,
        metadata: { approvalId: id, actorId, from: WorkflowStatus.WAITING_FOR_APPROVAL, to: workflowStatus },
      } });
      return { stale, autoExecute,
      approval: await tx.approval.findUniqueOrThrow({ where: { id } }) };
    });
    if (result.stale) throw new ConflictException('Approval is stale; a new investigation is required');
    if (result.autoExecute && result.approval.status === ApprovalStatus.APPROVED) await this.fulfillment.execute(id, actorId);
    return result.approval;
  }

  execute(id: string, actorId: string) {
    return this.fulfillment.execute(id, actorId);
  }
}
