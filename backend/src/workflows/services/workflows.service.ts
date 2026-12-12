import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentError } from '../../ai/agent-error';
import { AiConsentService } from '../../ai/services/ai-consent.service';
import { StepStatus, WorkflowStatus } from '../../common/statuses';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { page, pagination, requireRecord } from '../../business/business.utils';
import { ACTIVE_STATUSES, STEP_ORDER, WORKFLOW_TYPE, WorkflowExecutionMode } from '../workflow.constants';
import { WorkflowOrchestrator } from '../workflow.orchestrator';
import { AgentInstructionsService } from '../../agents/services/agent-instructions.service';

const agentSelect = { id: true, name: true, role: true, status: true } as const;
const eventSelect = {
  id: true, eventType: true, message: true, metadata: true, createdAt: true,
  agent: { select: agentSelect },
} as const;
const workflowSelect = {
  id: true, name: true, type: true, status: true, executionMode: true, currentStep: true, orderId: true,
  startedAt: true, completedAt: true, createdAt: true, updatedAt: true,
  order: { select: { id: true, status: true, primaryWarehouseId: true, destinationZone: true } },
} as const;
const detailSelect = {
  ...workflowSelect,
  steps: { select: {
    id: true, stepKey: true, status: true, input: true, output: true, error: true,
    startedAt: true, completedAt: true, agent: { select: agentSelect },
  } },
  events: { select: eventSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 25 },
  actions: { select: { id: true, approvalId: true, actionKey: true, type: true, parameters: true, status: true, result: true, createdAt: true, completedAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  approvals: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 },
} satisfies Prisma.WorkflowSelect;

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: WorkflowOrchestrator,
    private readonly config: ConfigService,
    private readonly consent: AiConsentService,
    private readonly instructions: AgentInstructionsService,
  ) {}

  async create(orderId: string, actorId: string, executionMode = WorkflowExecutionMode.AI,
    requireApproval = executionMode === WorkflowExecutionMode.AI,
    executeApprovedActions = false) {
    if (executeApprovedActions && !requireApproval) {
      throw new ConflictException('Automatic execution requires approval');
    }
    if (requireApproval && executionMode !== WorkflowExecutionMode.AI) {
      throw new ConflictException('Approval preparation requires AI analysis');
    }
    if (executionMode === WorkflowExecutionMode.AI) {
      if (!await this.prisma.order.findUnique({ where: { id: orderId }, select: { id: true } })) {
        throw new NotFoundException('Order not found');
      }
      if (this.config.get<boolean>('AI_ENABLED') !== true || this.config.get<boolean>('AI_PROVIDER_CALLS_ENABLED') !== true) {
        throw new ConflictException('AI workflow execution is disabled');
      }
      try {
        await this.consent.requireActive();
      } catch (error) {
        if (error instanceof AgentError && error.code === 'CONSENT_REQUIRED') {
          throw new ConflictException('AI provider consent is required');
        }
        throw error;
      }
    }
    let id: string;
    try {
      id = await this.prisma.$transaction(async (tx) => {
        if (!await tx.order.findUnique({ where: { id: orderId }, select: { id: true } })) throw new NotFoundException('Order not found');
        const existing = await tx.workflow.findFirst({
          where: { orderId, type: WORKFLOW_TYPE, status: { in: ACTIVE_STATUSES } }, select: { id: true },
        });
        if (existing) throw new ConflictException('An active fulfillment workflow already exists for this order');
        const agentInstructions = executionMode === WorkflowExecutionMode.AI
          ? await this.instructions.read(tx) : undefined;
        const workflow = await tx.workflow.create({ data: {
          name: 'Order fulfillment', type: WORKFLOW_TYPE, status: WorkflowStatus.PENDING, orderId, executionMode,
          ...(requireApproval ? { context: { requireApproval: true, executeApprovedActions } } : {}),
          ...(agentInstructions ? { agentInstructions: agentInstructions.map(({ role, instruction, version }) => ({ role, instruction, version })) } : {}),
          steps: { create: STEP_ORDER.map((stepKey) => ({ stepKey, status: StepStatus.PENDING })) },
          events: { create: { eventType: 'WORKFLOW_CREATED', message: 'Workflow created', metadata: { actorId } } },
        }, select: { id: true } });
        return workflow.id;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An active fulfillment workflow already exists for this order');
      }
      throw error;
    }
    await this.orchestrator.control(id, 'start', actorId);
    return this.detail(id);
  }

  list(query: PaginationDto) {
    return page(this.prisma.workflow.findMany({ ...pagination(query), select: workflowSelect }), this.prisma.workflow.count(), query);
  }

  async detail(id: string) {
    const workflow = requireRecord(await this.prisma.workflow.findUnique({ where: { id }, select: detailSelect }), 'Workflow');
    const order = new Map<string, number>(STEP_ORDER.map((key, index) => [key, index]));
    return { ...workflow, steps: workflow.steps.sort((a, b) =>
      (order.get(a.stepKey) ?? STEP_ORDER.length) - (order.get(b.stepKey) ?? STEP_ORDER.length) || a.id.localeCompare(b.id)) };
  }

  async events(id: string, query: PaginationDto) {
    requireRecord(await this.prisma.workflow.findUnique({ where: { id }, select: { id: true } }), 'Workflow');
    return page(
      this.prisma.activityEvent.findMany({
        where: { workflowId: id }, skip: (query.page - 1) * query.limit, take: query.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: eventSelect,
      }),
      this.prisma.activityEvent.count({ where: { workflowId: id } }), query,
    );
  }

  async control(id: string, operation: 'start' | 'pause' | 'resume' | 'cancel', actorId: string) {
    await this.orchestrator.control(id, operation, actorId);
    return this.detail(id);
  }
}
