import { ConflictException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { AgentError } from '../ai/agent-error';
import { AgentExecutionAuditService, AgentExecutionCompletion, AgentFailureCode } from '../agents/services/agent-execution-audit.service';
import { OrderAgentsService } from '../agents/services/order-agents.service';
import { ApprovalProposalService } from '../approvals/services/approval-proposal.service';
import { ApprovalStatus, StepStatus, WorkflowStatus } from '../common/statuses';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { assertTransition, STEP_ORDER, WORKFLOW_TYPE, WorkflowExecutionMode, WorkflowStepKey } from './workflow.constants';
import { WorkflowStepsService } from './services/workflow-steps.service';

type Transaction = Prisma.TransactionClient;

@Injectable()
export class WorkflowOrchestrator implements OnModuleInit {
  private readonly logger = new Logger(WorkflowOrchestrator.name);
  private readonly scheduled = new Set<string>();
  private readonly controllers = new Map<string, AbortController>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly steps: WorkflowStepsService,
    private readonly agents: OrderAgentsService,
    private readonly audit: AgentExecutionAuditService,
    private readonly proposals: ApprovalProposalService,
  ) {}

  async onModuleInit(): Promise<void> {
    const interrupted = await this.prisma.workflow.findMany({
      where: {
        type: WORKFLOW_TYPE, executionMode: WorkflowExecutionMode.AI,
        OR: [{ status: WorkflowStatus.RUNNING }, { status: WorkflowStatus.PAUSED, currentStep: { not: null } }],
      },
      select: { id: true },
    });
    for (const { id } of interrupted) {
      await this.prisma.$transaction(async (tx) => {
        const workflow = await tx.workflow.findUnique({ where: { id }, include: {
          steps: { where: { status: StepStatus.RUNNING }, include: { attempts: { where: { status: 'RUNNING' } } } },
        } });
        if (!workflow || (workflow.status !== WorkflowStatus.RUNNING &&
            !(workflow.status === WorkflowStatus.PAUSED && workflow.currentStep !== null))) return;
        for (const step of workflow.steps) {
          for (const attempt of step.attempts) {
            await tx.toolExecution.updateMany({
              where: { attemptId: attempt.id, status: 'RUNNING' },
              data: { status: 'CANCELLED', completedAt: new Date() },
            });
            await tx.agentExecutionAttempt.updateMany({
              where: { id: attempt.id, status: 'RUNNING' },
              data: { status: 'FAILED', errorCode: AgentFailureCode.INTERRUPTED, completedAt: new Date() },
            });
            await tx.activityEvent.create({ data: {
              workflowId: id, agentId: attempt.agentId, eventType: 'AGENT_ATTEMPT_FAILED',
              message: 'Agent attempt interrupted', metadata: { stepKey: step.stepKey, errorCode: AgentFailureCode.INTERRUPTED },
            } });
          }
          await tx.workflowStep.updateMany({ where: { id: step.id, status: StepStatus.RUNNING },
            data: { status: StepStatus.FAILED, error: 'Agent execution interrupted', completedAt: new Date() } });
          await tx.activityEvent.create({ data: { workflowId: id, eventType: 'STEP_FAILED',
            message: `${step.stepKey} interrupted`, metadata: { stepKey: step.stepKey, errorCode: AgentFailureCode.INTERRUPTED } } });
        }
        await tx.workflow.updateMany({ where: { id, status: workflow.status }, data: { currentStep: null } });
        await this.transition(tx, id, workflow.status, WorkflowStatus.FAILED, 'WORKFLOW_FAILED', 'Workflow interrupted');
      });
    }
  }

  private async transition(tx: Transaction, id: string, from: string, to: WorkflowStatus, eventType: string, message: string, actorId?: string) {
    assertTransition(from, to);
    const result = await tx.workflow.updateMany({
      where: { id, status: from },
      data: {
        status: to,
        ...(to === WorkflowStatus.RUNNING && from === WorkflowStatus.PENDING ? { startedAt: new Date() } : {}),
        ...([WorkflowStatus.COMPLETED, WorkflowStatus.FAILED, WorkflowStatus.CANCELLED].includes(to) ? { completedAt: new Date() } : {}),
      },
    });
    if (result.count !== 1) throw new ConflictException('Workflow changed concurrently');
    await tx.activityEvent.create({ data: {
      workflowId: id, eventType, message,
      metadata: { from, to, ...(actorId ? { actorId } : {}) },
    } });
  }

  async control(id: string, operation: 'start' | 'pause' | 'resume' | 'cancel', actorId: string): Promise<void> {
    const targets = {
      start: WorkflowStatus.RUNNING, pause: WorkflowStatus.PAUSED,
      resume: WorkflowStatus.RUNNING, cancel: WorkflowStatus.CANCELLED,
    } as const;
    const expected = {
      start: [WorkflowStatus.PENDING],
      pause: [WorkflowStatus.RUNNING],
      resume: [WorkflowStatus.PAUSED],
      cancel: [WorkflowStatus.RUNNING, WorkflowStatus.PAUSED, WorkflowStatus.WAITING_FOR_APPROVAL],
    };
    await this.prisma.$transaction(async (tx) => {
      const workflow = await tx.workflow.findUnique({ where: { id }, select: { status: true, type: true, executionMode: true, context: true } });
      if (!workflow) throw new NotFoundException('Workflow not found');
      if (workflow.type !== WORKFLOW_TYPE) throw new ConflictException('Unsupported workflow type');
      if (!expected[operation].some((status) => status === workflow.status)) {
        throw new ConflictException(`Cannot ${operation} workflow in ${workflow.status} status`);
      }
      if (operation === 'resume' && workflow.context && typeof workflow.context === 'object' &&
          !Array.isArray(workflow.context) && 'approvalGate' in workflow.context) {
        throw new ConflictException('Use the approved execution endpoint or cancel this workflow');
      }
      const verb = { start: 'started', pause: 'paused', resume: 'resumed', cancel: 'cancelled' }[operation];
      await this.transition(tx, id, workflow.status, targets[operation], `WORKFLOW_${verb.toUpperCase()}`, `Workflow ${verb}`, actorId);
      if (operation === 'cancel' && workflow.status === WorkflowStatus.WAITING_FOR_APPROVAL) {
        const cancelled = await tx.approval.updateMany({ where: { workflowId: id, status: ApprovalStatus.PENDING },
          data: { status: ApprovalStatus.CANCELLED, decidedBy: actorId, decidedAt: new Date() } });
        if (cancelled.count !== 1) throw new ConflictException('Pending approval changed concurrently');
        await tx.activityEvent.create({ data: { workflowId: id, eventType: 'APPROVAL_CANCELLED',
          message: 'Approval cancelled', metadata: { actorId } } });
      }
      if (operation === 'cancel' && workflow.executionMode === WorkflowExecutionMode.AI) {
        const steps = await tx.workflowStep.findMany({ where: { workflowId: id, status: StepStatus.RUNNING },
          include: { attempts: { where: { status: 'RUNNING' } } } });
        for (const step of steps) {
          for (const attempt of step.attempts) {
            await this.audit.finish(tx, attempt.id, { status: AgentExecutionCompletion.CANCELLED });
          }
          await tx.workflowStep.updateMany({ where: { id: step.id, status: StepStatus.RUNNING },
            data: { status: StepStatus.CANCELLED, completedAt: new Date() } });
          await tx.activityEvent.create({ data: { workflowId: id, eventType: 'STEP_CANCELLED',
            message: `${step.stepKey} cancelled`, metadata: { stepKey: step.stepKey } } });
        }
        await tx.workflow.updateMany({ where: { id, status: WorkflowStatus.CANCELLED }, data: { currentStep: null } });
      }
    });
    if (operation === 'cancel') this.controllers.get(id)?.abort(new AgentError('CANCELLED'));
    if (operation === 'start' || operation === 'resume') this.schedule(id);
  }

  schedule(id: string): void {
    if (this.scheduled.has(id)) return;
    this.scheduled.add(id);
    setImmediate(() => {
      let failed = false;
      void this.run(id).catch((error: unknown) => {
        failed = true;
        this.logger.error(`Workflow ${id} execution could not be persisted (${error instanceof Error ? error.name : 'unknown error'})`);
      }).finally(async () => {
        this.scheduled.delete(id);
        if (failed) return;
        try {
          const workflow = await this.prisma.workflow.findUnique({ where: { id }, select: { status: true, currentStep: true } });
          if (workflow?.status === WorkflowStatus.RUNNING && workflow.currentStep === null) this.schedule(id);
        } catch (error) {
          this.logger.error(`Could not check workflow ${id} after execution (${error instanceof Error ? error.name : 'unknown error'})`);
        }
      });
    });
  }

  private async claim(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const workflow = await tx.workflow.findUnique({ where: { id }, include: { steps: true } });
      if (!workflow || workflow.status !== WorkflowStatus.RUNNING || workflow.currentStep !== null) return null;
      if (workflow.executionMode !== WorkflowExecutionMode.AI && workflow.executionMode !== WorkflowExecutionMode.DETERMINISTIC) {
        throw new Error('Unsupported workflow execution mode');
      }
      const ordered = STEP_ORDER.map((key) => workflow.steps.find((step) => step.stepKey === key));
      if (ordered.some((step) => !step) || workflow.steps.length !== STEP_ORDER.length) {
        throw new Error('Workflow steps do not match its definition');
      }
      let foundUnfinished = false;
      for (const step of ordered) {
        if (step?.status !== StepStatus.PENDING && step?.status !== StepStatus.COMPLETED) {
          throw new Error('Workflow contains an invalid step state');
        }
        if (step?.status !== StepStatus.COMPLETED) foundUnfinished = true;
        else if (foundUnfinished) throw new Error('Workflow steps are out of sequence');
      }
      const next = ordered.find((step) => step?.status === StepStatus.PENDING);
      if (!next) {
        if (ordered.some((step) => step?.status !== StepStatus.COMPLETED)) throw new Error('Workflow contains an invalid step state');
        if (workflow.context && typeof workflow.context === 'object' && !Array.isArray(workflow.context) &&
            workflow.context.requireApproval === true) {
          if ('approvalGate' in workflow.context) throw new ConflictException('Approval workflow cannot continue');
          const result = await this.proposals.build(tx, id, [WorkflowStatus.RUNNING]);
          if (result.status === 'REVIEW_REQUIRED') {
            if (result.reason === 'NO_STRATEGY') {
              await this.transition(tx, id, workflow.status, WorkflowStatus.FAILED, 'WORKFLOW_FAILED',
                'No fulfillment strategy is available; no approval was created');
              await tx.activityEvent.create({ data: { workflowId: id, eventType: 'APPROVAL_UNAVAILABLE',
                message: 'No approvable proposal is available', metadata: { reason: result.reason } } });
              return null;
            }
            await tx.workflow.update({ where: { id }, data: { context: { ...workflow.context, approvalGate: 'REVIEW_REQUIRED' } } });
            await this.transition(tx, id, workflow.status, WorkflowStatus.PAUSED, 'WORKFLOW_REVIEW_REQUIRED', 'Workflow requires review');
            await tx.activityEvent.create({ data: { workflowId: id, eventType: 'APPROVAL_REVIEW_REQUIRED',
              message: 'No approvable proposal is available', metadata: { reason: result.reason } } });
            return null;
          }
          const approval = await tx.approval.create({ data: {
            workflowId: id, status: ApprovalStatus.PENDING, title: 'Review fulfillment proposal',
            description: workflow.context.executeApprovedActions === true
              ? 'Review proposed simulated stock transfers and reservations. Approval triggers execution.'
              : 'Review proposed simulated stock transfers and reservations. Execution requires a separate owner request.',
            proposedActions: result.proposal, proposalHash: result.proposalHash,
          } });
          await tx.workflow.update({ where: { id }, data: { context: { ...workflow.context, approvalGate: 'PENDING' } } });
          await this.transition(tx, id, workflow.status, WorkflowStatus.WAITING_FOR_APPROVAL, 'WORKFLOW_WAITING_FOR_APPROVAL', 'Workflow waiting for approval');
          await tx.activityEvent.create({ data: { workflowId: id, eventType: 'APPROVAL_CREATED',
            message: 'Approval requested', metadata: { approvalId: approval.id } } });
          return null;
        }
        await this.transition(tx, id, workflow.status, WorkflowStatus.COMPLETED, 'WORKFLOW_COMPLETED', 'Workflow completed');
        return null;
      }
      const key = STEP_ORDER.find((item) => item === next.stepKey);
      if (!key) throw new Error('Unknown workflow step');
      const previousSteps: Record<string, Prisma.InputJsonValue> = {};
      for (const step of ordered) {
        if (step?.status === StepStatus.COMPLETED && step.output !== null) {
          previousSteps[step.stepKey] = step.output;
        }
      }
      const claimed = await tx.workflow.updateMany({
        where: { id, status: WorkflowStatus.RUNNING, currentStep: null },
        data: { currentStep: key },
      });
      if (claimed.count !== 1) return null;
      const started = await tx.workflowStep.updateMany({
        where: { id: next.id, status: StepStatus.PENDING },
        data: { status: StepStatus.RUNNING, startedAt: new Date(), input: { orderId: workflow.orderId, previousSteps } },
      });
      if (started.count !== 1) throw new ConflictException('Workflow step changed concurrently');
      await tx.activityEvent.create({ data: { workflowId: id, eventType: 'STEP_STARTED', message: `${key} started`, metadata: { stepKey: key } } });
      const attempt = workflow.executionMode === WorkflowExecutionMode.AI &&
        (key === WorkflowStepKey.INVENTORY_ANALYSIS || key === WorkflowStepKey.LOGISTICS_ANALYSIS)
        ? await this.audit.start(tx, next.id) : null;
      return { id: next.id, key, orderId: workflow.orderId, previousSteps, attemptId: attempt?.id ?? null };
    });
  }

  private async run(id: string): Promise<void> {
    while (true) {
      let step: Awaited<ReturnType<WorkflowOrchestrator['claim']>>;
      try {
        step = await this.claim(id);
      } catch (error) {
        await this.fail(id, null, error);
        return;
      }
      if (!step) return;
      const controller = step.attemptId ? new AbortController() : null;
      if (controller) this.controllers.set(id, controller);
      try {
        const agent = step.attemptId && controller ? await this.agents.execute(step.attemptId, controller.signal) : null;
        const output = agent
          ? { recommendation: { ...agent.output }, evidence: { ...agent.evidence } }
          : await this.steps.execute(step.key, step.orderId, step.previousSteps);
        await this.prisma.$transaction(async (tx) => {
          if (step.attemptId) {
            await this.audit.finish(tx, step.attemptId, {
              status: AgentExecutionCompletion.COMPLETED, ...agent?.usage,
            });
          }
          const updated = await tx.workflowStep.updateMany({
            where: { id: step.id, status: StepStatus.RUNNING },
            data: { status: StepStatus.COMPLETED, output, completedAt: new Date() },
          });
          if (updated.count !== 1) throw new ConflictException('Workflow step changed concurrently');
          await tx.workflow.updateMany({ where: { id, currentStep: step.key }, data: { currentStep: null } });
          await tx.activityEvent.create({ data: { workflowId: id, eventType: 'STEP_COMPLETED', message: `${step.key} completed`, metadata: { stepKey: step.key } } });
        });
      } catch (error) {
        await this.fail(id, step, error);
        return;
      } finally {
        if (controller && this.controllers.get(id) === controller) this.controllers.delete(id);
      }
    }
  }

  private async fail(id: string, step: { id: string; key: WorkflowStepKey; attemptId: string | null } | null, error: unknown): Promise<void> {
    this.logger.error(`Workflow ${id} failed${step ? ` at ${step.key}` : ''} (${error instanceof Error ? error.name : 'unknown error'})`);
    await this.prisma.$transaction(async (tx) => {
      const workflow = await tx.workflow.findUnique({ where: { id }, select: { status: true, executionMode: true } });
      if (!workflow) return;
      if (workflow.executionMode === WorkflowExecutionMode.AI && workflow.status === WorkflowStatus.CANCELLED) return;
      if (step) {
        let errorCode = error instanceof ConflictException ? AgentFailureCode.STATE_CONFLICT : AgentFailureCode.INTERNAL_ERROR;
        if (error instanceof AgentError) {
          const found = Object.values(AgentFailureCode).find((code) => code === error.code);
          if (found) errorCode = found;
        }
        if (step.attemptId) {
          await this.audit.finish(tx, step.attemptId, {
            status: AgentExecutionCompletion.FAILED, errorCode, ...(error instanceof AgentError ? error.usage : undefined),
          });
        }
        await tx.workflowStep.updateMany({ where: { id: step.id, status: StepStatus.RUNNING },
          data: { status: StepStatus.FAILED, error: step.attemptId ? errorCode : 'Step execution failed', completedAt: new Date() } });
        await tx.workflow.updateMany({ where: { id, currentStep: step.key }, data: { currentStep: null } });
        await tx.activityEvent.create({ data: { workflowId: id, eventType: 'STEP_FAILED', message: `${step.key} failed`,
          metadata: { stepKey: step.key, ...(step.attemptId ? { errorCode } : {}) } } });
      }
      if (workflow.status === WorkflowStatus.RUNNING || workflow.status === WorkflowStatus.PAUSED) {
        await this.transition(tx, id, workflow.status, WorkflowStatus.FAILED, 'WORKFLOW_FAILED', 'Workflow failed');
      }
    });
  }
}
