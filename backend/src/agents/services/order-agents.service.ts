import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type OpenAI from 'openai';
import { AgentError, abortable, abortError } from '../../ai/agent-error';
import { OpenAiProviderService } from '../../ai/services/openai-provider.service';
import { OrderAnalysisService } from '../../business/orders/services/order-analysis.service';
import { StepStatus } from '../../common/statuses';
import { PrismaService } from '../../database/prisma.service';
import { AgentRole, AgentToolsService } from '../../tools/services/agent-tools.service';
import { WorkflowStepKey } from '../../workflows/workflow.constants';
import { AgentExecutionAuditService } from './agent-execution-audit.service';
import { orderAgents } from '../order-agent-registry';
import {
  type InventoryRecommendation, type LogisticsRecommendation, InvalidAgentRecommendationError,
  parseAgentOutput,
  validateInventoryRecommendation, validateLogisticsRecommendation,
} from '../recommendation-contracts';

const MAX_FACT_ROWS = 200;
const MAX_TOOL_RESULT_BYTES = 128 * 1024;
type Usage = { inputTokens: number; outputTokens: number };
type InventoryEvidence = {
  primaryWarehouseId: string;
  primaryCanFulfill: boolean | null;
  items: {
    productId: string; requiredQuantity: number; primaryAvailable: number | null;
    missingQuantity: number | null; unallocatedQuantity: number;
    alternatives: { warehouseId: string; availableQuantity: number }[];
  }[];
};
type LogisticsEvidence = {
  currency: string;
  transferRoutes: { id: string; originWarehouseId: string; destinationWarehouseId: string; durationHours: number; costCents: number; currency: string }[];
  shippingOptions: { id: string; warehouseId: string; destinationZone: string; serviceName: string; durationHours: number; costCents: number; currency: string }[];
  selectedTransferRoutes: { id: string; originWarehouseId: string; destinationWarehouseId: string; durationHours: number; costCents: number; currency: string }[];
  selectedShippingOption: { id: string; warehouseId: string; destinationZone: string; serviceName: string; durationHours: number; costCents: number; currency: string } | null;
};
type Result =
  | { role: AgentRole.INVENTORY; output: InventoryRecommendation; evidence: InventoryEvidence; usage?: Usage }
  | { role: AgentRole.LOGISTICS; output: LogisticsRecommendation; evidence: LogisticsEvidence; usage?: Usage };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseReply(value: unknown) {
  if (!record(value) || !Array.isArray(value.choices) || value.choices.length !== 1) throw new AgentError('INVALID_OUTPUT');
  const choice: unknown = value.choices[0];
  if (!record(choice) || !record(choice.message) || choice.message.role !== 'assistant' ||
      (choice.message.refusal !== null && choice.message.refusal !== undefined)) throw new AgentError('INVALID_OUTPUT');
  let usage: Usage | undefined;
  if (value.usage !== undefined && value.usage !== null) {
    if (!record(value.usage) || typeof value.usage.prompt_tokens !== 'number' ||
        typeof value.usage.completion_tokens !== 'number' ||
        !Number.isSafeInteger(value.usage.prompt_tokens) || !Number.isSafeInteger(value.usage.completion_tokens) ||
        value.usage.prompt_tokens < 0 || value.usage.completion_tokens < 0 ||
        value.usage.prompt_tokens > 2147483647 || value.usage.completion_tokens > 2147483647) {
      throw new AgentError('INVALID_OUTPUT');
    }
    usage = { inputTokens: value.usage.prompt_tokens, outputTokens: value.usage.completion_tokens };
  }
  if (choice.finish_reason === 'stop') {
    if (typeof choice.message.content !== 'string' ||
        (choice.message.tool_calls !== undefined &&
          (!Array.isArray(choice.message.tool_calls) || choice.message.tool_calls.length !== 0))) throw new AgentError('INVALID_OUTPUT');
    return { content: choice.message.content, calls: null, usage };
  }
  if (choice.finish_reason !== 'tool_calls' || !Array.isArray(choice.message.tool_calls) ||
      choice.message.tool_calls.length === 0 || choice.message.tool_calls.length > 8) throw new AgentError('INVALID_OUTPUT');
  const calls = choice.message.tool_calls.map((call: unknown) => {
    if (!record(call) || call.type !== 'function' || typeof call.id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(call.id) || !record(call.function) ||
        typeof call.function.name !== 'string' || call.function.name.length > 128 ||
        typeof call.function.arguments !== 'string' || Buffer.byteLength(call.function.arguments, 'utf8') > 4096) {
      throw new AgentError('INVALID_OUTPUT');
    }
    return { id: call.id, type: 'function' as const, function: { name: call.function.name, arguments: call.function.arguments } };
  });
  if (new Set(calls.map((call) => call.id)).size !== calls.length) throw new AgentError('INVALID_OUTPUT');
  return { content: null, calls, usage };
}

@Injectable()
export class OrderAgentsService {
  private readonly running = new Set<string>();

  constructor(
    private readonly config: ConfigService,
    private readonly provider: OpenAiProviderService,
    private readonly audit: AgentExecutionAuditService,
    private readonly tools: AgentToolsService,
    private readonly analysis: OrderAnalysisService,
    private readonly prisma: PrismaService,
  ) {}

  async execute(attemptId: string, cancellation?: AbortSignal): Promise<Result> {
    if (this.config.get<boolean>('AI_ENABLED') !== true) throw new AgentError('DISABLED');
    if (this.running.has(attemptId)) throw new ConflictException('Agent attempt is already executing');
    this.running.add(attemptId);
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(new AgentError('TIMEOUT')), this.config.getOrThrow<number>('AI_EXECUTION_TIMEOUT_MS'));
    const signal = cancellation ? AbortSignal.any([deadline.signal, cancellation]) : deadline.signal;
    let totalUsage: Usage | undefined = { inputTokens: 0, outputTokens: 0 };
    let receivedUsage = false;
    try {
      if (signal.aborted) throw abortError(signal);
      const context = await abortable(this.audit.context(attemptId), signal);
      let handoff: InventoryRecommendation | undefined;
      let logisticsOrder: { primaryWarehouseId: string; items: { productId: string; quantity: number }[] } | undefined;
      if (context.role === AgentRole.LOGISTICS) {
        const step = await abortable(this.prisma.workflowStep.findUnique({
          where: { workflowId_stepKey: { workflowId: context.workflowId, stepKey: WorkflowStepKey.INVENTORY_ANALYSIS } },
          select: { status: true, output: true },
        }), signal);
        if (!step || step.status !== StepStatus.COMPLETED || step.output === null) throw new AgentError('INVALID_OUTPUT');
        const order = await abortable(this.analysis.order(context.orderId, MAX_FACT_ROWS), signal);
        const facts = await abortable(this.analysis.inventory(order, MAX_FACT_ROWS), signal);
        const proposal = record(step.output) && 'recommendation' in step.output ? step.output.recommendation : step.output;
        handoff = validateInventoryRecommendation(proposal, facts);
        logisticsOrder = {
          primaryWarehouseId: facts.primaryWarehouseId,
          items: facts.items.map(({ productId, quantity }) => ({ productId, quantity })),
        };
      }

      const policy = orderAgents[context.role];
      const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        { role: 'system', content: [
          ...policy.systemPrompt,
          JSON.stringify(policy.schema), policy.instruction,
        ].join('\n') },
        { role: 'user', content: JSON.stringify(handoff ? {
          task: 'Recommend logistics for this validated inventory proposal.',
          ...(context.instruction ? { ownerGuidance: context.instruction } : {}),
          order: logisticsOrder,
          inventory: { version: handoff.version, allocations: handoff.allocations },
        } : { task: 'Recommend inventory allocations for this order.', ...(context.instruction ? { ownerGuidance: context.instruction } : {}) }) },
      ];
      const definitions: OpenAI.Chat.Completions.ChatCompletionTool[] = this.tools.definitions(context.role)
        .map((tool) => ({ type: 'function', function: { ...tool, strict: true } }));
      const maxTurns = this.config.getOrThrow<number>('AI_MAX_MODEL_TURNS');
      const maxCalls = this.config.getOrThrow<number>('AI_MAX_TOOL_CALLS');
      const seenCalls = new Set<string>();
      const completedTools = new Set<string>();
      for (let turn = 0; turn < maxTurns; turn++) {
        const reply = parseReply(await abortable(this.provider.complete(messages, definitions, signal), signal));
        receivedUsage = true;
        if (!reply.usage || !totalUsage) totalUsage = undefined;
        else {
          totalUsage.inputTokens += reply.usage.inputTokens;
          totalUsage.outputTokens += reply.usage.outputTokens;
          if (totalUsage.inputTokens > 2147483647 || totalUsage.outputTokens > 2147483647) {
            totalUsage = undefined;
            throw new AgentError('INVALID_OUTPUT');
          }
        }
        if (reply.content !== null) {
          if (definitions.some((tool) => tool.type === 'function' && !completedTools.has(tool.function.name))) {
            throw new AgentError('INVALID_OUTPUT');
          }
          const parsed = parseAgentOutput(reply.content);
          const order = await abortable(this.analysis.order(context.orderId, MAX_FACT_ROWS), signal);
          const inventory = await abortable(this.analysis.inventory(order, MAX_FACT_ROWS), signal);
          let result: Result;
          if (context.role === AgentRole.INVENTORY) {
            const recommendation = validateInventoryRecommendation(parsed, inventory);
            const items = inventory.items.map((item) => {
              const primary = item.inventory.find((stock) => stock.warehouseId === inventory.primaryWarehouseId);
              const allocated = recommendation.allocations.filter((allocation) => allocation.productId === item.productId)
                .reduce((sum, allocation) => sum + allocation.quantity, 0);
              return {
                productId: item.productId, requiredQuantity: item.quantity,
                primaryAvailable: primary?.availableQuantity ?? null,
                missingQuantity: primary ? Math.max(0, item.quantity - primary.availableQuantity) : null,
                unallocatedQuantity: item.quantity - allocated,
                alternatives: item.inventory.filter((stock) =>
                  stock.warehouseId !== inventory.primaryWarehouseId && stock.availableQuantity > 0)
                  .map((stock) => ({ warehouseId: stock.warehouseId, availableQuantity: stock.availableQuantity })),
              };
            });
            const primaryCanFulfill = items.some((item) => item.missingQuantity !== null && item.missingQuantity > 0)
              ? false : items.length === 0 || items.some((item) => item.missingQuantity === null) ? null : true;
            result = {
              role: AgentRole.INVENTORY, output: recommendation,
              evidence: { primaryWarehouseId: inventory.primaryWarehouseId, primaryCanFulfill, items },
              ...(totalUsage ? { usage: totalUsage } : {}),
            };
          } else {
            if (!handoff) throw new AgentError('INVALID_OUTPUT');
            const origins = [...new Set(inventory.items.flatMap((item) => item.inventory)
              .filter((stock) => stock.warehouseId !== order.primaryWarehouseId && stock.availableQuantity > 0)
              .map((stock) => stock.warehouseId))];
            const [transferRoutes, shippingOptions] = await abortable(Promise.all([
              this.analysis.routes(order, MAX_FACT_ROWS, origins), this.analysis.shipping(order, MAX_FACT_ROWS, true),
            ]), signal);
            const recommendation = validateLogisticsRecommendation(parsed, handoff, inventory, {
              primaryWarehouseId: order.primaryWarehouseId, destinationZone: order.destinationZone,
              currency: order.currency, transferRoutes, shippingOptions,
            });
            result = {
              role: AgentRole.LOGISTICS,
              output: recommendation,
              evidence: {
                currency: order.currency, transferRoutes, shippingOptions,
                selectedTransferRoutes: transferRoutes.filter((route) => recommendation.strategy?.transferRouteIds.includes(route.id)),
                selectedShippingOption: shippingOptions.find((option) => option.id === recommendation.strategy?.shippingOptionId) ?? null,
              },
              ...(totalUsage ? { usage: totalUsage } : {}),
            };
          }
          await abortable(this.audit.context(attemptId), signal);
          return result;
        }
        if (!reply.calls || turn === maxTurns - 1 || seenCalls.size + reply.calls.length > maxCalls) throw new AgentError('LIMIT_EXCEEDED');
        messages.push({ role: 'assistant', content: null, tool_calls: reply.calls });
        for (const call of reply.calls) {
          if (signal.aborted) throw abortError(signal);
          if (seenCalls.has(call.id)) throw new AgentError('INVALID_OUTPUT');
          seenCalls.add(call.id);
          let content: string;
          try {
            const output = await abortable(this.audit.executeTool(attemptId, call.id, call.function.name, call.function.arguments, maxCalls), signal);
            content = JSON.stringify(output);
            if (Buffer.byteLength(content, 'utf8') > MAX_TOOL_RESULT_BYTES) throw new AgentError('LIMIT_EXCEEDED');
            completedTools.add(call.function.name);
          } catch (error) {
            if (error instanceof BadRequestException) content = JSON.stringify({ error: 'TOOL_REJECTED' });
            else if (error instanceof AgentError || error instanceof ConflictException) throw error;
            else throw new AgentError('TOOL_ERROR');
          }
          messages.push({ role: 'tool', tool_call_id: call.id, content });
        }
      }
      throw new AgentError('LIMIT_EXCEEDED');
    } catch (error) {
      const usage = receivedUsage ? totalUsage : undefined;
      if (error instanceof InvalidAgentRecommendationError) throw new AgentError('INVALID_OUTPUT', usage);
      if (error instanceof AgentError && usage) throw new AgentError(error.code, usage);
      throw error;
    } finally {
      clearTimeout(timer);
      this.running.delete(attemptId);
    }
  }
}
