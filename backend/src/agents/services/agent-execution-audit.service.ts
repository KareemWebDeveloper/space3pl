import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { AgentError } from '../../ai/agent-error';
import { StepStatus, WorkflowStatus } from '../../common/statuses';
import { PrismaService } from '../../database/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { AgentTool, AgentToolsService } from '../../tools/services/agent-tools.service';
import { WORKFLOW_TYPE, WorkflowStepKey } from '../../workflows/workflow.constants';
import { inventoryAgent } from '../inventory/inventory.agent';
import { logisticsAgent } from '../logistics/logistics.agent';

enum ExecutionStatus {
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum AgentFailureCode {
  PROVIDER_ERROR = 'PROVIDER_ERROR',
  TIMEOUT = 'TIMEOUT',
  INVALID_OUTPUT = 'INVALID_OUTPUT',
  TOOL_ERROR = 'TOOL_ERROR',
  LIMIT_EXCEEDED = 'LIMIT_EXCEEDED',
  DISABLED = 'DISABLED',
  PROVIDER_CALLS_DISABLED = 'PROVIDER_CALLS_DISABLED',
  CONSENT_REQUIRED = 'CONSENT_REQUIRED',
  INTERRUPTED = 'INTERRUPTED',
  STATE_CONFLICT = 'STATE_CONFLICT',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

type Completion =
  | { status: ExecutionStatus.COMPLETED; inputTokens?: number; outputTokens?: number }
  | { status: ExecutionStatus.FAILED; errorCode: AgentFailureCode; inputTokens?: number; outputTokens?: number }
  | { status: ExecutionStatus.CANCELLED };

export const AgentExecutionCompletion = {
  COMPLETED: ExecutionStatus.COMPLETED,
  FAILED: ExecutionStatus.FAILED,
  CANCELLED: ExecutionStatus.CANCELLED,
} as const;
const MAX_TOOL_CALLS = 8;
const MAX_TOOL_RESULT_BYTES = 128 * 1024;
const activeWorkflows: string[] = [WorkflowStatus.RUNNING, WorkflowStatus.PAUSED];
const agents = {
  [WorkflowStepKey.INVENTORY_ANALYSIS]: inventoryAgent,
  [WorkflowStepKey.LOGISTICS_ANALYSIS]: logisticsAgent,
} as const;

function agentForStep(key: string) {
  if (key === WorkflowStepKey.INVENTORY_ANALYSIS) return agents[WorkflowStepKey.INVENTORY_ANALYSIS];
  if (key === WorkflowStepKey.LOGISTICS_ANALYSIS) return agents[WorkflowStepKey.LOGISTICS_ANALYSIS];
  throw new ConflictException('Step has no registered agent');
}

function definitionHash(agent: typeof inventoryAgent | typeof logisticsAgent): string {
  return createHash('sha256').update(JSON.stringify(agent)).digest('hex');
}

function assertActive(step: { status: string; stepKey: string; workflow: { type: string; status: string; currentStep: string | null } }) {
  if (step.status !== StepStatus.RUNNING || step.workflow.type !== WORKFLOW_TYPE ||
      !activeWorkflows.includes(step.workflow.status) || step.workflow.currentStep !== step.stepKey) {
    throw new ConflictException('Agent execution is no longer active');
  }
}

@Injectable()
export class AgentExecutionAuditService {
  private readonly logger = new Logger(AgentExecutionAuditService.name);

  constructor(private readonly prisma: PrismaService, private readonly tools: AgentToolsService) {}

  async context(attemptId: string) {
    const attempt = await this.prisma.agentExecutionAttempt.findUnique({
      where: { id: attemptId },
      include: { step: { include: { workflow: { select: {
        id: true, type: true, status: true, currentStep: true, orderId: true, agentInstructions: true,
      } } } } },
    });
    if (!attempt || attempt.status !== ExecutionStatus.RUNNING) throw new ConflictException('Agent attempt is not running');
    assertActive(attempt.step);
    const agent = agentForStep(attempt.step.stepKey);
    if (attempt.agentId !== agent.id || attempt.step.agentId !== agent.id) throw new ConflictException('Agent assignment changed');
    if (attempt.definitionHash !== null && attempt.definitionHash !== definitionHash(agent)) {
      throw new ConflictException('Agent definition changed during execution');
    }
    const snapshot = attempt.step.workflow.agentInstructions;
    let instruction: string | undefined;
    if (snapshot !== null) {
      if (!Array.isArray(snapshot)) throw new ConflictException('Invalid agent instruction snapshot');
      const matches = snapshot.filter((item) => typeof item === 'object' && item !== null &&
        !Array.isArray(item) && item.role === agent.role);
      const selected = matches[0];
      if (matches.length !== 1 || typeof selected !== 'object' || selected === null || Array.isArray(selected) ||
          typeof selected.instruction !== 'string' || !selected.instruction.trim() || selected.instruction.length > 4000 ||
          typeof selected.version !== 'number' || !Number.isSafeInteger(selected.version) || selected.version < 0) {
        throw new ConflictException('Invalid agent instruction snapshot');
      }
      instruction = selected.instruction;
    }
    return { role: agent.role, orderId: attempt.step.workflow.orderId, workflowId: attempt.step.workflow.id, instruction };
  }

  async start(tx: Prisma.TransactionClient, stepId: string) {
    const step = await tx.workflowStep.findUnique({
      where: { id: stepId },
      include: { workflow: { select: { id: true, type: true, status: true, currentStep: true } } },
    });
    if (!step) throw new ConflictException('Workflow step not found');
    assertActive(step);
    const agent = agentForStep(step.stepKey);
    const registered = await tx.agent.findUnique({ where: { id: agent.id }, select: { role: true } });
    if (!registered || registered.role !== agent.role) throw new ConflictException('Registered agent is unavailable');
    if (step.agentId !== null && step.agentId !== agent.id) throw new ConflictException('Workflow step has a different agent');
    const previous = await tx.agentExecutionAttempt.findFirst({
      where: { stepId }, orderBy: { attemptNumber: 'desc' }, select: { attemptNumber: true, status: true },
    });
    if (previous?.status === ExecutionStatus.RUNNING) throw new ConflictException('Agent attempt already running');
    if (previous?.status === ExecutionStatus.COMPLETED) throw new ConflictException('Agent attempt already completed');
    const changed = await tx.workflowStep.updateMany({
      where: { id: stepId, status: StepStatus.RUNNING, agentId: step.agentId },
      data: { agentId: agent.id },
    });
    if (changed.count !== 1) throw new ConflictException('Workflow step changed concurrently');
    const attempt = await tx.agentExecutionAttempt.create({ data: {
      stepId, agentId: agent.id, attemptNumber: (previous?.attemptNumber ?? 0) + 1, status: ExecutionStatus.RUNNING,
      definitionHash: definitionHash(agent),
    } });
    await tx.activityEvent.create({ data: {
      workflowId: step.workflow.id, agentId: agent.id, eventType: 'AGENT_ATTEMPT_STARTED',
      message: 'Agent attempt started', metadata: { stepKey: step.stepKey, attemptNumber: attempt.attemptNumber },
    } });
    return attempt;
  }

  async finish(tx: Prisma.TransactionClient, attemptId: string, completion: Completion): Promise<void> {
    if (!Object.values(AgentExecutionCompletion).some((status) => status === completion.status)) {
      throw new BadRequestException('Invalid agent completion status');
    }
    const attempt = await tx.agentExecutionAttempt.findUnique({
      where: { id: attemptId },
      include: { step: { include: { workflow: { select: { id: true, type: true, status: true, currentStep: true } } } } },
    });
    if (!attempt || attempt.status !== ExecutionStatus.RUNNING) throw new ConflictException('Agent attempt is not running');
    if (completion.status === ExecutionStatus.CANCELLED) {
      if (attempt.step.workflow.status !== WorkflowStatus.CANCELLED) throw new ConflictException('Workflow is not cancelled');
    } else {
      assertActive(attempt.step);
    }
    if (completion.status === ExecutionStatus.FAILED && !Object.values(AgentFailureCode).includes(completion.errorCode)) {
      throw new BadRequestException('Invalid agent failure code');
    }
    if (completion.status !== ExecutionStatus.CANCELLED) {
      for (const count of [completion.inputTokens, completion.outputTokens]) {
        if (count !== undefined && (!Number.isSafeInteger(count) || count < 0 || count > 2147483647)) {
          throw new BadRequestException('Invalid token count');
        }
      }
    }
    if (completion.status === ExecutionStatus.COMPLETED) {
      if (await tx.toolExecution.count({ where: { attemptId, status: ExecutionStatus.RUNNING } })) {
        throw new ConflictException('Agent tool calls are still running');
      }
    } else {
      await tx.toolExecution.updateMany({
        where: { attemptId, status: ExecutionStatus.RUNNING },
        data: { status: ExecutionStatus.CANCELLED, completedAt: new Date() },
      });
    }
    const updated = await tx.agentExecutionAttempt.updateMany({
      where: { id: attemptId, status: ExecutionStatus.RUNNING },
      data: {
        status: completion.status, completedAt: new Date(),
        ...(completion.status !== ExecutionStatus.CANCELLED ? {
          inputTokens: completion.inputTokens, outputTokens: completion.outputTokens,
        } : {}),
        ...(completion.status === ExecutionStatus.FAILED ? { errorCode: completion.errorCode } : {}),
      },
    });
    if (updated.count !== 1) throw new ConflictException('Agent attempt changed concurrently');
    await tx.activityEvent.create({ data: {
      workflowId: attempt.step.workflow.id, agentId: attempt.agentId,
      eventType: `AGENT_ATTEMPT_${completion.status}`, message: `Agent attempt ${completion.status.toLowerCase()}`,
      metadata: {
        stepKey: attempt.step.stepKey, attemptNumber: attempt.attemptNumber,
        ...(completion.status === ExecutionStatus.FAILED ? { errorCode: completion.errorCode } : {}),
      },
    } });
  }

  async executeTool(attemptId: string, callId: string, tool: string, rawArguments: string, maxCalls = MAX_TOOL_CALLS) {
    if (typeof callId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(callId)) {
      throw new BadRequestException('Invalid tool call identifier');
    }
    if (!Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > MAX_TOOL_CALLS) {
      throw new BadRequestException('Invalid tool call limit');
    }
    const name = Object.values(AgentTool).find((candidate) => candidate === tool) ?? 'INVALID';
    const claimed = await this.prisma.$transaction(async (tx) => {
      const attempt = await tx.agentExecutionAttempt.findUnique({
        where: { id: attemptId },
        include: { step: { include: { workflow: { select: { type: true, status: true, currentStep: true, orderId: true } } } } },
      });
      if (!attempt || attempt.status !== ExecutionStatus.RUNNING) throw new ConflictException('Agent attempt is not running');
      assertActive(attempt.step);
      const agent = agentForStep(attempt.step.stepKey);
      if (attempt.agentId !== agent.id || attempt.step.agentId !== agent.id) throw new ConflictException('Agent assignment changed');
      if (await tx.toolExecution.findUnique({ where: { attemptId_callId: { attemptId, callId } } })) {
        throw new ConflictException('Tool call already recorded');
      }
      if (await tx.toolExecution.count({ where: { attemptId } }) >= maxCalls) {
        throw new ConflictException('Agent tool call limit reached');
      }
      const call = await tx.toolExecution.create({ data: {
        attemptId, callId, name, status: ExecutionStatus.RUNNING,
      } });
      return { id: call.id, role: agent.role, orderId: attempt.step.workflow.orderId };
    });

    let result: Awaited<ReturnType<AgentToolsService['execute']>>;
    try {
      result = await this.tools.execute(claimed.role, tool, rawArguments, claimed.orderId);
      if (Buffer.byteLength(JSON.stringify(result), 'utf8') > MAX_TOOL_RESULT_BYTES) {
        throw new AgentError('LIMIT_EXCEEDED');
      }
    } catch (error) {
      const rejected = error instanceof BadRequestException || error instanceof ForbiddenException;
      this.logger.warn(`Agent tool call failed (${rejected ? 'rejected' : 'execution error'})`);
      await this.finishTool(claimed.id, ExecutionStatus.FAILED, rejected ? 'TOOL_REJECTED' : 'TOOL_FAILED');
      if (rejected) throw new BadRequestException('Agent tool call rejected');
      if (error instanceof AgentError) throw error;
      throw new Error('Agent tool execution failed');
    }
    await this.finishTool(claimed.id, ExecutionStatus.COMPLETED, undefined, result);
    return result;
  }

  private async finishTool(
    id: string, status: ExecutionStatus.COMPLETED | ExecutionStatus.FAILED, errorCode?: string,
    result?: Prisma.InputJsonValue,
  ) {
    const active = await this.prisma.$transaction(async (tx) => {
      const call = await tx.toolExecution.findUnique({
        where: { id },
        include: { attempt: { include: { step: { include: {
          workflow: { select: { id: true, type: true, status: true, currentStep: true } },
        } } } } },
      });
      if (!call || call.status !== ExecutionStatus.RUNNING) throw new ConflictException('Tool call is no longer active');
      const step = call.attempt.step;
      const valid = call.attempt.status === ExecutionStatus.RUNNING && step.status === StepStatus.RUNNING &&
        step.workflow.type === WORKFLOW_TYPE && activeWorkflows.includes(step.workflow.status) &&
        step.workflow.currentStep === step.stepKey;
      const updated = await tx.toolExecution.updateMany({
        where: { id, status: ExecutionStatus.RUNNING },
        data: {
          status: valid ? status : ExecutionStatus.CANCELLED, completedAt: new Date(),
          ...(valid && errorCode ? { errorCode } : {}),
          ...(valid && status === ExecutionStatus.COMPLETED && result !== undefined ? { result } : {}),
        },
      });
      if (updated.count !== 1) throw new ConflictException('Tool call changed concurrently');
      await tx.activityEvent.create({ data: {
        workflowId: step.workflow.id, agentId: call.attempt.agentId,
        eventType: `AGENT_TOOL_${valid ? status : ExecutionStatus.CANCELLED}`,
        message: 'Agent tool call finished',
        metadata: { stepKey: step.stepKey, tool: call.name, status: valid ? status : ExecutionStatus.CANCELLED },
      } });
      return valid;
    });
    if (!active) throw new ConflictException('Agent execution is no longer active');
  }
}
