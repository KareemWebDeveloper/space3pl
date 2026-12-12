import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type OpenAI from 'openai';
import { AgentExecutionAuditService, AgentExecutionCompletion, AgentFailureCode } from '../src/agents/services/agent-execution-audit.service';
import { inventoryAgent } from '../src/agents/inventory/inventory.agent';
import { logisticsAgent } from '../src/agents/logistics/logistics.agent';
import { OrderAgentsService } from '../src/agents/services/order-agents.service';
import { OpenAiProviderService } from '../src/ai/services/openai-provider.service';
import { AiConsentService } from '../src/ai/services/ai-consent.service';
import { OrderAnalysisService } from '../src/business/orders/services/order-analysis.service';
import { StepStatus, WorkflowStatus } from '../src/common/statuses';
import { PrismaService } from '../src/database/prisma.service';
import { AgentTool, AgentToolsService } from '../src/tools/services/agent-tools.service';
import { WORKFLOW_TYPE, WorkflowStepKey } from '../src/workflows/workflow.constants';

type Completion = OpenAI.Chat.Completions.ChatCompletion;
function modelTool(id: string, name: string, args = '{}'): Completion {
  return {
    id: 'mock', object: 'chat.completion', created: 1, model: 'mock',
    choices: [{ index: 0, finish_reason: 'tool_calls', logprobs: null, message: {
      role: 'assistant', content: null, refusal: null, tool_calls: [{ id, type: 'function', function: { name, arguments: args } }],
    } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}
function modelOutput(content: unknown): Completion {
  return {
    id: 'mock', object: 'chat.completion', created: 1, model: 'mock',
    choices: [{ index: 0, finish_reason: 'stop', logprobs: null, message: {
      role: 'assistant', content: JSON.stringify(content), refusal: null,
    } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}
const inventoryProposal = {
  version: 1,
  allocations: [
    { productId: 'product-headphones', warehouseId: 'warehouse-central', quantity: 1 },
    { productId: 'product-headphones', warehouseId: 'warehouse-east', quantity: 1 },
  ],
  explanation: 'Propose recorded stock.',
};

describe('Agent execution audit', () => {
  let directory: string;
  let prisma: PrismaService;
  let tools: AgentToolsService;
  let audit: AgentExecutionAuditService;
  let provider: OpenAiProviderService;
  let agents: OrderAgentsService;
  let workflowId: string;
  let stepId: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'space3pl-agent-audit-'));
    const url = `file:${join(directory, 'test.db')}`;
    const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url };
    const cli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
    execFileSync(process.execPath, [cli, 'migrate', 'deploy'], { env, stdio: 'pipe' });
    execFileSync(process.execPath, [cli, 'db', 'seed'], { env, stdio: 'pipe' });
    prisma = new PrismaService(new ConfigService({ DATABASE_URL: url }));
    tools = new AgentToolsService(new OrderAnalysisService(prisma));
    audit = new AgentExecutionAuditService(prisma, tools);
    const config = new ConfigService({
      AI_ENABLED: true, AI_EXECUTION_TIMEOUT_MS: 5000, AI_MAX_MODEL_TURNS: 4, AI_MAX_TOOL_CALLS: 8,
    });
    provider = new OpenAiProviderService(config, new AiConsentService(prisma));
    agents = new OrderAgentsService(config, provider, audit, tools, new OrderAnalysisService(prisma), prisma);
  }, 60000);

  beforeEach(async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network access disabled in tests'));
    const workflow = await prisma.workflow.create({
      data: {
        name: 'Audit test', type: WORKFLOW_TYPE, status: WorkflowStatus.RUNNING,
        currentStep: WorkflowStepKey.INVENTORY_ANALYSIS, orderId: 'order-1042',
        steps: { create: { stepKey: WorkflowStepKey.INVENTORY_ANALYSIS, status: StepStatus.RUNNING } },
      },
      include: { steps: true },
    });
    workflowId = workflow.id;
    const step = workflow.steps[0];
    if (!step) throw new Error('Missing test step');
    stepId = step.id;
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await prisma.workflow.update({ where: { id: workflowId }, data: { status: WorkflowStatus.CANCELLED } });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  async function start() {
    return prisma.$transaction((tx) => audit.start(tx, stepId));
  }

  it('records scoped tool results and completion without storing arguments', async () => {
    const attempt = await start();
    expect(attempt).toMatchObject({
      agentId: 'agent-inventory', status: 'RUNNING', attemptNumber: 1,
      definitionHash: createHash('sha256').update(JSON.stringify(inventoryAgent)).digest('hex'),
    });

    expect(await audit.executeTool(attempt.id, 'call_1', AgentTool.GET_ORDER_INVENTORY, '{}'))
      .toMatchObject({ primaryWarehouseId: 'warehouse-central' });
    await prisma.$transaction((tx) => audit.finish(tx, attempt.id, {
      status: AgentExecutionCompletion.COMPLETED, inputTokens: 10, outputTokens: 5,
    }));
    const stored = await prisma.agentExecutionAttempt.findUniqueOrThrow({
      where: { id: attempt.id }, include: { toolCalls: true, step: true },
    });

    expect(stored).toMatchObject({
      status: 'COMPLETED', inputTokens: 10, outputTokens: 5, step: { agentId: 'agent-inventory' },
      toolCalls: [{ callId: 'call_1', name: AgentTool.GET_ORDER_INVENTORY, status: 'COMPLETED', errorCode: null,
        result: { primaryWarehouseId: 'warehouse-central' } }],
    });
    expect(JSON.stringify(stored.toolCalls)).not.toContain('customer');
    await expect(start()).rejects.toThrow('already completed');
    await expect(prisma.$transaction((tx) => audit.finish(tx, attempt.id, {
      status: AgentExecutionCompletion.COMPLETED,
    }))).rejects.toThrow('not running');
    const events = await prisma.activityEvent.findMany({ where: { workflowId }, orderBy: { createdAt: 'asc' } });
    expect(events.map((event) => event.eventType).sort()).toEqual(['AGENT_ATTEMPT_COMPLETED', 'AGENT_ATTEMPT_STARTED', 'AGENT_TOOL_COMPLETED']);
  });

  it('rejects oversized tool results before marking the call completed', async () => {
    const attempt = await start();
    jest.spyOn(tools, 'execute').mockResolvedValueOnce({ primaryWarehouseId: 'x'.repeat(128 * 1024), items: [] });
    await expect(audit.executeTool(attempt.id, 'oversized', AgentTool.GET_ORDER_INVENTORY, '{}'))
      .rejects.toThrow('LIMIT_EXCEEDED');
    expect(await prisma.toolExecution.findUniqueOrThrow({ where: { attemptId_callId: { attemptId: attempt.id, callId: 'oversized' } } }))
      .toMatchObject({ status: 'FAILED', result: null });
  });

  it('rejects attempts whose agent definition changed and accepts legacy attempts without a hash', async () => {
    const attempt = await start();
    await prisma.agentExecutionAttempt.update({ where: { id: attempt.id }, data: { definitionHash: 'outdated' } });
    await expect(audit.context(attempt.id)).rejects.toThrow('Agent definition changed');
    await prisma.agentExecutionAttempt.update({ where: { id: attempt.id }, data: { definitionHash: null } });
    await expect(audit.context(attempt.id)).resolves.toMatchObject({ role: 'INVENTORY', orderId: 'order-1042' });
  });

  it('rejects malformed or ambiguous workflow instruction snapshots', async () => {
    const attempt = await start();
    await prisma.workflow.update({ where: { id: workflowId }, data: {
      agentInstructions: [{ role: 'INVENTORY', instruction: 'Valid', version: 1 }, { role: 'INVENTORY', instruction: 'Other', version: 2 }],
    } });
    await expect(audit.context(attempt.id)).rejects.toThrow('Invalid agent instruction snapshot');
    await prisma.workflow.update({ where: { id: workflowId }, data: {
      agentInstructions: [{ role: 'INVENTORY', instruction: ' ', version: 1 }],
    } });
    await expect(audit.context(attempt.id)).rejects.toThrow('Invalid agent instruction snapshot');
  });

  it('rejects duplicate attempts and enforces the database running-attempt invariant', async () => {
    const attempt = await start();
    await expect(start()).rejects.toThrow('already running');
    await expect(prisma.agentExecutionAttempt.create({ data: {
      stepId, agentId: attempt.agentId, attemptNumber: 2, status: 'RUNNING',
    } })).rejects.toThrow();
    const indexes = await prisma.$queryRaw<{ name: string }[]>`
      SELECT name FROM sqlite_master WHERE type = 'index'
      AND name IN ('one_active_order_fulfillment_workflow', 'one_running_agent_attempt_per_step')
    `;
    expect(indexes.map(({ name }) => name).sort())
      .toEqual(['one_active_order_fulfillment_workflow', 'one_running_agent_attempt_per_step']);
  });

  it('derives logistics permissions from the claimed workflow step', async () => {
    await prisma.$transaction([
      prisma.workflow.update({ where: { id: workflowId }, data: { currentStep: WorkflowStepKey.LOGISTICS_ANALYSIS } }),
      prisma.workflowStep.update({ where: { id: stepId }, data: { stepKey: WorkflowStepKey.LOGISTICS_ANALYSIS } }),
    ]);
    const attempt = await start();
    expect(attempt.agentId).toBe('agent-logistics');
    await expect(audit.executeTool(attempt.id, 'inventory', AgentTool.GET_ORDER_INVENTORY, '{}')).rejects.toThrow('rejected');
    await expect(audit.executeTool(attempt.id, 'shipping', AgentTool.GET_SHIPPING_OPTIONS, '{}'))
      .resolves.toMatchObject({
        currency: 'USD', shippingOptions: expect.arrayContaining([expect.objectContaining({ id: 'shipping-central-express' })]),
      });
  });

  it('records rejected tool calls, blocks duplicate IDs and respects the call budget', async () => {
    const attempt = await start();
    await expect(audit.executeTool(attempt.id, 'forbidden', AgentTool.GET_TRANSFER_ROUTES, '{}')).rejects.toThrow('rejected');
    await expect(audit.executeTool(attempt.id, 'malformed', AgentTool.GET_ORDER_INVENTORY, '{"secret":"never-store"}')).rejects.toThrow('rejected');
    await expect(audit.executeTool(attempt.id, 'unknown', 'secret-unknown-tool', '{}')).rejects.toThrow('rejected');
    await expect(audit.executeTool(attempt.id, 'forbidden', AgentTool.GET_ORDER_INVENTORY, '{}')).rejects.toThrow('already recorded');
    for (let i = 0; i < 5; i++) {
      await audit.executeTool(attempt.id, `valid_${i}`, AgentTool.GET_ORDER_INVENTORY, '{}');
    }
    await expect(audit.executeTool(attempt.id, 'over_limit', AgentTool.GET_ORDER_INVENTORY, '{}')).rejects.toThrow('limit');
    const calls = await prisma.toolExecution.findMany({ where: { attemptId: attempt.id } });
    expect(calls).toHaveLength(8);
    expect(calls.filter((call) => call.status === 'FAILED').map((call) => call.errorCode)).toEqual([
      'TOOL_REJECTED', 'TOOL_REJECTED', 'TOOL_REJECTED',
    ]);
    expect(calls.find((call) => call.callId === 'unknown')?.name).toBe('INVALID');
    expect(JSON.stringify(calls)).not.toContain('secret');
  });

  it('allows a failed attempt to be retried with a new number and rolls back state on failure', async () => {
    const first = await start();
    await expect(prisma.$transaction(async (tx) => {
      await audit.finish(tx, first.id, { status: AgentExecutionCompletion.FAILED, errorCode: AgentFailureCode.TIMEOUT });
      throw new Error('rollback');
    })).rejects.toThrow('rollback');
    expect((await prisma.agentExecutionAttempt.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('RUNNING');
    await prisma.$transaction((tx) => audit.finish(tx, first.id, {
      status: AgentExecutionCompletion.FAILED, errorCode: AgentFailureCode.TIMEOUT,
    }));
    const second = await start();
    expect(second.attemptNumber).toBe(2);
    const events = await prisma.activityEvent.findMany({ where: { workflowId, eventType: 'AGENT_ATTEMPT_FAILED' } });
    expect(events).toHaveLength(1);
    expect(events[0]?.metadata).toMatchObject({ errorCode: 'TIMEOUT', attemptNumber: 1 });
  });

  it('does not repeat an in-flight call or complete an attempt before it settles', async () => {
    const attempt = await start();
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const execute = tools.execute.bind(tools);
    const spy = jest.spyOn(tools, 'execute').mockImplementation(async (...args) => {
      entered();
      await gate;
      return execute(...args);
    });
    const pending = audit.executeTool(attempt.id, 'same_call', AgentTool.GET_ORDER_INVENTORY, '{}');
    await started;
    try {
      await expect(audit.executeTool(attempt.id, 'same_call', AgentTool.GET_ORDER_INVENTORY, '{}'))
        .rejects.toThrow('already recorded');
      await expect(prisma.$transaction((tx) => audit.finish(tx, attempt.id, {
        status: AgentExecutionCompletion.COMPLETED,
      }))).rejects.toThrow('still running');
    } finally {
      release();
    }
    await pending;
    expect(spy).toHaveBeenCalledTimes(1);
    await prisma.$transaction((tx) => audit.finish(tx, attempt.id, { status: AgentExecutionCompletion.COMPLETED }));
  });

  it('allows a claimed step to finish after pause, but rejects invalid usage counts', async () => {
    const attempt = await start();
    await prisma.workflow.update({ where: { id: workflowId }, data: { status: WorkflowStatus.PAUSED } });
    await audit.executeTool(attempt.id, 'paused', AgentTool.GET_ORDER_INVENTORY, '{}');
    for (const inputTokens of [-1, 1.5, 2147483648]) {
      await expect(prisma.$transaction((tx) => audit.finish(tx, attempt.id, {
        status: AgentExecutionCompletion.COMPLETED, inputTokens,
      }))).rejects.toThrow('token count');
    }
    await prisma.$transaction((tx) => audit.finish(tx, attempt.id, { status: AgentExecutionCompletion.COMPLETED }));
  });

  it('discards late tool results after cancellation and records cancelled execution', async () => {
    const attempt = await start();
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const execute = tools.execute.bind(tools);
    jest.spyOn(tools, 'execute').mockImplementation(async (...args) => {
      entered();
      await gate;
      return execute(...args);
    });
    const pending = audit.executeTool(attempt.id, 'late', AgentTool.GET_ORDER_INVENTORY, '{}');
    await started;
    await prisma.workflow.update({ where: { id: workflowId }, data: { status: WorkflowStatus.CANCELLED } });
    release();
    await expect(pending).rejects.toThrow('no longer active');
    await prisma.$transaction((tx) => audit.finish(tx, attempt.id, { status: AgentExecutionCompletion.CANCELLED }));
    expect(await prisma.toolExecution.findFirstOrThrow({ where: { attemptId: attempt.id } }))
      .toMatchObject({ status: 'CANCELLED', errorCode: null });
    expect(await prisma.agentExecutionAttempt.findUniqueOrThrow({ where: { id: attempt.id } }))
      .toMatchObject({ status: 'CANCELLED' });
  });

  it('keeps a cancelled attempt and its tool cancelled when an in-flight call later returns', async () => {
    const attempt = await start();
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const execute = tools.execute.bind(tools);
    jest.spyOn(tools, 'execute').mockImplementation(async (...args) => {
      entered();
      await gate;
      return execute(...args);
    });
    const pending = audit.executeTool(attempt.id, 'late_finish', AgentTool.GET_ORDER_INVENTORY, '{}');
    await started;
    try {
      await prisma.workflow.update({ where: { id: workflowId }, data: { status: WorkflowStatus.CANCELLED } });
      await prisma.$transaction((tx) => audit.finish(tx, attempt.id, { status: AgentExecutionCompletion.CANCELLED }));
    } finally {
      release();
    }
    await expect(pending).rejects.toThrow('no longer active');
    expect(await prisma.toolExecution.findFirstOrThrow({ where: { attemptId: attempt.id } }))
      .toMatchObject({ status: 'CANCELLED', result: null });
    expect((await prisma.agentExecutionAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).status).toBe('CANCELLED');
  });

  it('executes both agents with audited tools and a persisted, validated inventory handoff', async () => {
    let inventoryRequest = '';
    let inventoryTools = '';
    const complete = jest.spyOn(provider, 'complete')
      .mockImplementationOnce(async (messages, definitions) => {
        inventoryRequest = JSON.stringify(messages);
        inventoryTools = JSON.stringify(definitions);
        return modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY);
      })
      .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
      .mockResolvedValueOnce(modelOutput(inventoryProposal));
    const inventoryAttempt = await start();
    const inventory = await agents.execute(inventoryAttempt.id);
    expect(inventory).toMatchObject({ role: 'INVENTORY', output: inventoryProposal,
      evidence: { primaryCanFulfill: false, items: [{ missingQuantity: 1 }] }, usage: { inputTokens: 30, outputTokens: 15 } });
    expect(inventoryRequest).toContain(inventoryAgent.instruction);
    expect(inventoryRequest).toContain(JSON.stringify(inventoryAgent.schema).replace(/"/g, '\\"'));
    expect(inventoryTools).toContain(AgentTool.GET_ORDER_INVENTORY);
    expect(inventoryTools).not.toContain(AgentTool.GET_TRANSFER_ROUTES);
    expect(await prisma.toolExecution.count({ where: { attemptId: inventoryAttempt.id, status: 'COMPLETED' } })).toBe(2);
    await prisma.$transaction(async (tx) => {
      await audit.finish(tx, inventoryAttempt.id, { status: AgentExecutionCompletion.COMPLETED, ...inventory.usage });
      await tx.workflowStep.update({ where: { id: stepId }, data: { status: StepStatus.COMPLETED, output: inventoryProposal } });
      await tx.workflow.update({ where: { id: workflowId }, data: { currentStep: WorkflowStepKey.LOGISTICS_ANALYSIS } });
    });
    const logisticsStep = await prisma.workflowStep.create({ data: {
      workflowId, stepKey: WorkflowStepKey.LOGISTICS_ANALYSIS, status: StepStatus.RUNNING,
    } });
    const logisticsAttempt = await prisma.$transaction((tx) => audit.start(tx, logisticsStep.id));
    let firstRequest = '';
    complete
      .mockImplementationOnce(async (messages) => {
        firstRequest = JSON.stringify(messages);
        return modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES);
      })
      .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
      .mockResolvedValueOnce(modelOutput({
        version: 1, strategy: { transferRouteIds: ['route-east-central'], shippingOptionId: 'shipping-central-express' },
        explanation: 'Propose the recorded route and shipping option.',
      }));
    const logistics = await agents.execute(logisticsAttempt.id);
    expect(logistics).toMatchObject({
      role: 'LOGISTICS',
      output: { strategy: { transferRouteIds: ['route-east-central'], shippingOptionId: 'shipping-central-express' } },
      usage: { inputTokens: 30, outputTokens: 15 },
    });
    expect(firstRequest).toContain('product-headphones');
    expect(firstRequest).toContain(logisticsAgent.instruction);
    expect(firstRequest).toContain(JSON.stringify(logisticsAgent.schema).replace(/"/g, '\\"'));
    expect(firstRequest).not.toContain('Propose recorded stock.');
    expect(firstRequest).not.toContain('customer');
    expect(await prisma.toolExecution.count({ where: { attemptId: logisticsAttempt.id, status: 'COMPLETED' } })).toBe(2);
  });

  it('rejects invalid proposals and does not accept a final answer before both tools run', async () => {
    const attempt = await start();
    const complete = jest.spyOn(provider, 'complete').mockResolvedValueOnce(modelOutput(inventoryProposal));
    await expect(agents.execute(attempt.id)).rejects.toThrow('INVALID_OUTPUT');
    complete
      .mockResolvedValueOnce(modelTool('invalid_1', AgentTool.GET_ORDER_INVENTORY))
      .mockResolvedValueOnce(modelTool('invalid_2', AgentTool.FIND_ALTERNATIVE_STOCK))
      .mockResolvedValueOnce(modelOutput({
        ...inventoryProposal, allocations: [{ productId: 'unknown', warehouseId: 'warehouse-central', quantity: 1 }],
      }));
    await expect(agents.execute(attempt.id)).rejects.toThrow('INVALID_OUTPUT');
  });

  it('reports absent primary inventory as unknown rather than a zero-stock shortage', async () => {
    const stock = await prisma.warehouseInventory.findUniqueOrThrow({ where: {
      warehouseId_productId: { warehouseId: 'warehouse-central', productId: 'product-headphones' },
    } });
    await prisma.warehouseInventory.delete({ where: { id: stock.id } });
    try {
      const attempt = await start();
      jest.spyOn(provider, 'complete')
        .mockResolvedValueOnce(modelTool('unknown_1', AgentTool.GET_ORDER_INVENTORY))
        .mockResolvedValueOnce(modelTool('unknown_2', AgentTool.FIND_ALTERNATIVE_STOCK))
        .mockResolvedValueOnce(modelOutput({ version: 1, allocations: [], explanation: 'Primary stock is unknown.' }));
      await expect(agents.execute(attempt.id)).resolves.toMatchObject({
        evidence: { primaryCanFulfill: null, items: [{ primaryAvailable: null, missingQuantity: null, unallocatedQuantity: 2 }] },
      });
    } finally {
      await prisma.warehouseInventory.create({ data: stock });
    }
  });

  it('returns sanitized rejected-tool feedback to the model and audits the rejection', async () => {
    const attempt = await start();
    let feedback = '';
    jest.spyOn(provider, 'complete')
      .mockResolvedValueOnce(modelTool('rejected', AgentTool.GET_TRANSFER_ROUTES))
      .mockImplementationOnce(async (messages) => {
        feedback = JSON.stringify(messages);
        return modelTool('valid_1', AgentTool.GET_ORDER_INVENTORY);
      })
      .mockResolvedValueOnce(modelTool('valid_2', AgentTool.FIND_ALTERNATIVE_STOCK))
      .mockResolvedValueOnce(modelOutput(inventoryProposal));
    await expect(agents.execute(attempt.id)).resolves.toMatchObject({ role: 'INVENTORY' });
    expect(feedback).toContain('TOOL_REJECTED');
    expect(await prisma.toolExecution.findUniqueOrThrow({ where: { attemptId_callId: { attemptId: attempt.id, callId: 'rejected' } } }))
      .toMatchObject({ status: 'FAILED', errorCode: 'TOOL_REJECTED' });
  });

  it('limits model turns and cancels a hanging provider call without duplicate execution', async () => {
    const attempt = await start();
    const complete = jest.spyOn(provider, 'complete')
      .mockResolvedValueOnce(modelTool('limit_1', AgentTool.GET_ORDER_INVENTORY))
      .mockResolvedValueOnce(modelTool('limit_2', AgentTool.GET_ORDER_INVENTORY))
      .mockResolvedValueOnce(modelTool('limit_3', AgentTool.GET_ORDER_INVENTORY))
      .mockResolvedValueOnce(modelTool('limit_4', AgentTool.GET_ORDER_INVENTORY));
    await expect(agents.execute(attempt.id)).rejects.toThrow('LIMIT_EXCEEDED');
    let entered!: () => void;
    let release!: (completion: Completion) => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    complete.mockImplementationOnce(() => {
      entered();
      return new Promise<Completion>((resolve) => { release = resolve; });
    });
    const controller = new AbortController();
    const pending = agents.execute(attempt.id, controller.signal);
    await started;
    await expect(agents.execute(attempt.id)).rejects.toThrow('already executing');
    controller.abort();
    await expect(pending).rejects.toThrow('CANCELLED');
    release(modelOutput(inventoryProposal));
  });

  it('does not run logistics without a completed inventory handoff', async () => {
    await prisma.$transaction([
      prisma.workflow.update({ where: { id: workflowId }, data: { currentStep: WorkflowStepKey.LOGISTICS_ANALYSIS } }),
      prisma.workflowStep.update({ where: { id: stepId }, data: { stepKey: WorkflowStepKey.LOGISTICS_ANALYSIS } }),
    ]);
    const attempt = await start();
    const complete = jest.spyOn(provider, 'complete');
    await expect(agents.execute(attempt.id)).rejects.toThrow('INVALID_OUTPUT');
    expect(complete).not.toHaveBeenCalled();
  });

  it('bounds total execution and the configured number of tool calls', async () => {
    const attempt = await start();
    const config = new ConfigService({
      AI_ENABLED: true, AI_EXECUTION_TIMEOUT_MS: 5000, AI_MAX_MODEL_TURNS: 5, AI_MAX_TOOL_CALLS: 2,
    });
    const limited = new OrderAgentsService(config, provider, audit, tools, new OrderAnalysisService(prisma), prisma);
    const complete = jest.spyOn(provider, 'complete')
      .mockResolvedValueOnce(modelTool('budget_1', AgentTool.GET_ORDER_INVENTORY))
      .mockResolvedValueOnce(modelTool('budget_2', AgentTool.GET_ORDER_INVENTORY))
      .mockResolvedValueOnce(modelTool('budget_3', AgentTool.GET_ORDER_INVENTORY));
    await expect(limited.execute(attempt.id)).rejects.toThrow('LIMIT_EXCEEDED');
    expect(await prisma.toolExecution.count({ where: { attemptId: attempt.id } })).toBe(2);
    await expect(audit.executeTool(attempt.id, 'budget_again', AgentTool.GET_ORDER_INVENTORY, '{}', 2))
      .rejects.toThrow('limit');
    const timeoutConfig = new ConfigService({
      AI_ENABLED: true, AI_EXECUTION_TIMEOUT_MS: 50, AI_MAX_MODEL_TURNS: 4, AI_MAX_TOOL_CALLS: 8,
    });
    const timed = new OrderAgentsService(timeoutConfig, provider, audit, tools, new OrderAnalysisService(prisma), prisma);
    complete.mockImplementationOnce(() => new Promise<Completion>(() => {}));
    await expect(timed.execute(attempt.id)).rejects.toThrow('TIMEOUT');
  });
});
