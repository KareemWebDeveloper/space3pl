import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type OpenAI from 'openai';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app';
import { OrderStatus, StepStatus, UserRole, WorkflowStatus } from '../src/common/statuses';
import { PrismaService } from '../src/database/prisma.service';
import { WorkflowStepsService } from '../src/workflows/services/workflow-steps.service';
import { WorkflowStepKey } from '../src/workflows/workflow.constants';
import { OrderAnalysisService } from '../src/business/orders/services/order-analysis.service';
import { AgentRole, AgentTool, AgentToolsService } from '../src/tools/services/agent-tools.service';
import { validateInventoryRecommendation, validateLogisticsRecommendation } from '../src/agents/recommendation-contracts';
import { AiConsentService } from '../src/ai/services/ai-consent.service';
import { OpenAiProviderService } from '../src/ai/services/openai-provider.service';
import { AgentError } from '../src/ai/agent-error';
import { AgentExecutionAuditService } from '../src/agents/services/agent-execution-audit.service';
import { logisticsAgent } from '../src/agents/logistics/logistics.agent';
import { AI_CONSENT_POLICY_VERSION } from '../src/ai/services/ai-consent.service';

type Completion = OpenAI.Chat.Completions.ChatCompletion;
function modelTool(id: string, name: string): Completion {
  return {
    id: 'mock', object: 'chat.completion', created: 1, model: 'mock',
    choices: [{ index: 0, finish_reason: 'tool_calls', logprobs: null, message: {
      role: 'assistant', content: null, refusal: null, tool_calls: [{ id, type: 'function', function: { name, arguments: '{}' } }],
    } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}
function modelOutput(content: object): Completion {
  return {
    id: 'mock', object: 'chat.completion', created: 1, model: 'mock',
    choices: [{ index: 0, finish_reason: 'stop', logprobs: null,
      message: { role: 'assistant', content: JSON.stringify(content), refusal: null } }],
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
const logisticsProposal = {
  version: 1, strategy: { transferRouteIds: ['route-east-central'], shippingOptionId: 'shipping-central-express' },
  explanation: 'Propose recorded route and shipping.',
};

describe('Deterministic workflows', () => {
  let directory: string;
  let databaseUrl: string;
  let app: INestApplication;
  let prisma: PrismaService;
  let steps: WorkflowStepsService;
  let tools: AgentToolsService;
  let analysis: OrderAnalysisService;
  let owner: string;
  let operator: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'space3pl-workflow-test-'));
    const url = `file:${join(directory, 'test.db')}`;
    databaseUrl = url;
    const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url };
    const cli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
    execFileSync(process.execPath, [cli, 'migrate', 'deploy'], { env, stdio: 'pipe' });
    execFileSync(process.execPath, [cli, 'db', 'seed'], { env, stdio: 'pipe' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useFactory({ factory: () => new PrismaService(new ConfigService({ DATABASE_URL: url })) })
      .compile();
    app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    prisma = app.get(PrismaService);
    steps = app.get(WorkflowStepsService);
    tools = app.get(AgentToolsService);
    analysis = app.get(OrderAnalysisService);
    await prisma.user.createMany({ data: [
      { id: 'test-owner', email: 'owner@example.test', passwordHash: 'unused', role: UserRole.OWNER },
      { id: 'test-operator', email: 'operator@example.test', passwordHash: 'unused', role: UserRole.OPERATOR },
    ] });
    const jwt = app.get(JwtService);
    owner = await jwt.signAsync({ sub: 'test-owner' });
    operator = await jwt.signAsync({ sub: 'test-operator' });
  }, 60000);

  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    if (app) await app.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  async function waitForStatus(id: string, status: WorkflowStatus) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const workflow = await prisma.workflow.findUniqueOrThrow({ where: { id }, include: { steps: true } });
      if (workflow.status === status) return workflow;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Workflow ${id} did not reach ${status}`);
  }

  function blockFirstStep() {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const execute = steps.execute.bind(steps);
    const spy = jest.spyOn(steps, 'execute').mockImplementation(async (key, orderId, previous) => {
      if (key === WorkflowStepKey.INVENTORY_ANALYSIS) {
        started();
        await gate;
      }
      return execute(key, orderId, previous);
    });
    return { release, entered, spy };
  }

  it('requires authentication and owner authorization and reports missing records', async () => {
    await request(app.getHttpServer()).get('/api/v1/workflows').expect(401);
    await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(operator, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).post('/api/v1/orders/missing/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(404);
    await request(app.getHttpServer()).post('/api/v1/orders/missing/workflows').auth(owner, { type: 'bearer' }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/workflows/missing').auth(owner, { type: 'bearer' }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/workflows/missing/events').auth(owner, { type: 'bearer' }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/workflows/missing/approval-proposal').auth(owner, { type: 'bearer' }).expect(404);
    await request(app.getHttpServer()).get('/api/v1/workflows').auth(operator, { type: 'bearer' }).expect(200);
  });

  it('lets only owners update versioned agent instructions and records the change', async () => {
    await request(app.getHttpServer()).get('/api/v1/agents').expect(401);
    const list = await request(app.getHttpServer()).get('/api/v1/agents').auth(operator, { type: 'bearer' }).expect(200);
    expect(list.body.canEdit).toBe(false);
    const agent = list.body.agents.find((item: { id: string }) => item.id === 'agent-inventory');
    expect(agent.instruction).toBe(agent.defaultInstruction);
    await request(app.getHttpServer()).put('/api/v1/agents/agent-inventory/instructions')
      .auth(operator, { type: 'bearer' }).send({ instruction: 'Prefer nearby stock', version: agent.version }).expect(403);
    await request(app.getHttpServer()).put('/api/v1/agents/agent-inventory/instructions')
      .auth(owner, { type: 'bearer' }).send({ instruction: '  ', version: agent.version }).expect(400);
    await request(app.getHttpServer()).put('/api/v1/agents/agent-inventory/instructions')
      .auth(owner, { type: 'bearer' }).send({ instruction: 'x'.repeat(4001), version: agent.version }).expect(400);
    const saved = await request(app.getHttpServer()).put('/api/v1/agents/agent-inventory/instructions')
      .auth(owner, { type: 'bearer' }).send({ instruction: 'Prefer nearby stock', version: agent.version }).expect(200);
    expect(saved.body).toMatchObject({ instruction: 'Prefer nearby stock', version: agent.version + 1 });
    await request(app.getHttpServer()).put('/api/v1/agents/agent-inventory/instructions')
      .auth(owner, { type: 'bearer' }).send({ instruction: 'Stale update', version: agent.version }).expect(409);
    expect(await prisma.agentInstructionRevision.findFirstOrThrow({
      where: { agentId: agent.id, version: saved.body.version },
    })).toMatchObject({ changedById: 'test-owner', instruction: 'Prefer nearby stock' });
    await request(app.getHttpServer()).put('/api/v1/agents/agent-inventory/instructions')
      .auth(owner, { type: 'bearer' }).send({ instruction: agent.defaultInstruction, version: saved.body.version }).expect(200);
  });

  it('fails closed by default when AI is disabled and rejects invalid modes', async () => {
    await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' })
      .expect(409).expect((response) => expect(response.body.message).toContain('disabled'));
    for (const executionMode of [null, 'OTHER']) {
      await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' })
        .send({ executionMode }).expect(400);
    }
    await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' })
      .send({ executeApprovedActions: true }).expect(409);
    await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' })
      .send({ requireApproval: true, executeApprovedActions: null }).expect(400);
  });

  it('migrates existing workflows to deterministic mode and preserves indexes', async () => {
    const upgrade = new PrismaService(new ConfigService({ DATABASE_URL: `file:${join(directory, 'upgrade.db')}` }));
    try {
      await upgrade.$executeRawUnsafe('CREATE TABLE workflows (id TEXT PRIMARY KEY, status TEXT NOT NULL)');
      await upgrade.$executeRawUnsafe("CREATE UNIQUE INDEX existing_workflow_index ON workflows(id) WHERE status = 'RUNNING'");
      await upgrade.$executeRawUnsafe("INSERT INTO workflows (id, status) VALUES ('old', 'RUNNING')");
      await upgrade.$executeRawUnsafe('CREATE TABLE tool_executions (id TEXT PRIMARY KEY)');
      await upgrade.$executeRawUnsafe("INSERT INTO tool_executions (id) VALUES ('old-call')");
      const migration = readFileSync(join(process.cwd(), 'prisma', 'migrations', '20261212050000_ai_workflow_execution', 'migration.sql'), 'utf8');
      for (const statement of migration.split(';').map((part) => part.trim()).filter(Boolean)) {
        await upgrade.$executeRawUnsafe(statement);
      }
      const workflows = await upgrade.$queryRaw<{ executionMode: string }[]>`SELECT executionMode FROM workflows WHERE id = 'old'`;
      const tools = await upgrade.$queryRaw<{ result: string | null }[]>`SELECT result FROM tool_executions WHERE id = 'old-call'`;
      const indexes = await upgrade.$queryRaw<{ name: string }[]>`SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'existing_workflow_index'`;
      expect(workflows).toEqual([{ executionMode: 'DETERMINISTIC' }]);
      expect(tools).toEqual([{ result: null }]);
      expect(indexes).toHaveLength(1);
    } finally { await upgrade.$disconnect(); }
  });

  it('requires explicit owner consent for provider calls and records revocation', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      id: 'mock', object: 'chat.completion', created: 1, model: 'test',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{}', refusal: null } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } }));
    const consent = app.get(AiConsentService);
    const provider = new OpenAiProviderService(new ConfigService({
      AI_ENABLED: true, AI_PROVIDER_CALLS_ENABLED: true, OPENAI_MODEL: 'test',
      OPENAI_API_KEY: 'test-key-not-real', AI_REQUEST_TIMEOUT_MS: 1000, AI_PROVIDER_RETRIES: 0,
    }), consent);
    const send = () => provider.complete([], [], new AbortController().signal);
    await prisma.aiProviderConsent.create({ data: {
      provider: 'openai', policyVersion: 1, grantedById: 'test-owner',
    } });
    expect(await consent.status()).toMatchObject({ active: false, policyVersion: AI_CONSENT_POLICY_VERSION });
    await expect(send()).rejects.toThrow('CONSENT_REQUIRED');
    await consent.revoke('test-owner');
    expect(fetch).not.toHaveBeenCalled();
    await request(app.getHttpServer()).post('/api/v1/ai/consent').auth(operator, { type: 'bearer' })
      .send({ confirmed: true, policyVersion: AI_CONSENT_POLICY_VERSION }).expect(403);
    await request(app.getHttpServer()).post('/api/v1/ai/consent').auth(owner, { type: 'bearer' }).send({}).expect(400);
    await request(app.getHttpServer()).post('/api/v1/ai/consent').auth(owner, { type: 'bearer' })
      .send({ confirmed: true, policyVersion: 1 }).expect(400);
    await request(app.getHttpServer()).post('/api/v1/ai/consent').auth(owner, { type: 'bearer' })
      .send({ confirmed: true, policyVersion: AI_CONSENT_POLICY_VERSION }).expect(201);
    await request(app.getHttpServer()).post('/api/v1/ai/consent').auth(owner, { type: 'bearer' })
      .send({ confirmed: true, policyVersion: AI_CONSENT_POLICY_VERSION }).expect(409);
    await request(app.getHttpServer()).get('/api/v1/ai/consent').auth(owner, { type: 'bearer' }).expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({ active: true, provider: 'openai', policyVersion: AI_CONSENT_POLICY_VERSION });
        expect(JSON.stringify(response.body)).not.toContain('test-key-not-real');
      });
    await expect(send()).resolves.toMatchObject({ id: 'mock' });
    expect(fetch).toHaveBeenCalledTimes(1);
    await prisma.user.update({ where: { id: 'test-owner' }, data: { active: false } });
    try {
      await expect(send()).rejects.toThrow('CONSENT_REQUIRED');
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      await prisma.user.update({ where: { id: 'test-owner' }, data: { active: true } });
    }
    let started!: () => void;
    let release!: (response: Response) => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    fetch.mockImplementationOnce(() => {
      started();
      return new Promise<Response>((resolve) => { release = resolve; });
    });
    const pending = expect(send()).rejects.toThrow('CONSENT_REQUIRED');
    await entered;
    await request(app.getHttpServer()).post('/api/v1/ai/consent/revoke').auth(owner, { type: 'bearer' }).expect(201);
    await pending;
    release(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    await expect(send()).rejects.toThrow('CONSENT_REQUIRED');
    expect(fetch).toHaveBeenCalledTimes(2);
    const record = await prisma.aiProviderConsent.findFirstOrThrow();
    expect(record).toMatchObject({ grantedById: 'test-owner', revokedById: 'test-owner' });
    expect(record.revokedAt).toBeInstanceOf(Date);
  });

  it('limits each agent to its registered read-only tools and validates arguments', async () => {
    expect(tools.definitions(AgentRole.INVENTORY).map((tool) => tool.name)).toEqual([
      AgentTool.GET_ORDER_INVENTORY, AgentTool.FIND_ALTERNATIVE_STOCK,
    ]);
    expect(tools.definitions(AgentRole.LOGISTICS).map((tool) => tool.name)).toEqual([
      AgentTool.GET_TRANSFER_ROUTES, AgentTool.GET_SHIPPING_OPTIONS,
    ]);
    expect(tools.definitions(AgentRole.INVENTORY)[0]?.parameters.additionalProperties).toBe(false);
    await expect(tools.execute(AgentRole.INVENTORY, AgentTool.GET_TRANSFER_ROUTES, '{}', 'order-1042')).rejects.toThrow('not permitted');
    await expect(tools.execute(AgentRole.INVENTORY, 'unknown', '{}', 'order-1042')).rejects.toThrow('Unknown agent tool');
    for (const invalid of ['null', '[]', '{"orderId":"order-1043"}', '{', `"${'x'.repeat(257)}"`]) {
      await expect(tools.execute(AgentRole.INVENTORY, AgentTool.GET_ORDER_INVENTORY, invalid, 'order-1042')).rejects.toThrow();
    }
    await expect(tools.execute(AgentRole.INVENTORY, AgentTool.GET_ORDER_INVENTORY, '{}', 'missing')).rejects.toThrow('Order not found');
  });

  it('returns order-scoped inventory and logistics facts without customer details', async () => {
    const inventory = await tools.execute(AgentRole.INVENTORY, AgentTool.GET_ORDER_INVENTORY, '{}', 'order-1042');
    expect(inventory).toEqual({
      primaryWarehouseId: 'warehouse-central',
      items: [{
        productId: 'product-headphones', quantity: 2,
        inventory: { productId: 'product-headphones', warehouseId: 'warehouse-central', quantityOnHand: 1, reservedQuantity: 0, availableQuantity: 1 },
      }],
    });
    const alternatives = await tools.execute(AgentRole.INVENTORY, AgentTool.FIND_ALTERNATIVE_STOCK, '{}', 'order-1042');
    expect(alternatives).toMatchObject({ items: [{ productId: 'product-headphones', alternatives: [
      { warehouseId: 'warehouse-east', availableQuantity: 4 },
      { warehouseId: 'warehouse-west', availableQuantity: 8 },
    ] }] });
    const routes = await tools.execute(AgentRole.LOGISTICS, AgentTool.GET_TRANSFER_ROUTES, '{}', 'order-1043');
    expect(routes).toEqual({ coverage: 'RECORDED_STOCK_ONLY', transferRoutes: [] });
    const shipping = await tools.execute(AgentRole.LOGISTICS, AgentTool.GET_SHIPPING_OPTIONS, '{}', 'order-1042');
    expect(shipping).toMatchObject({
      currency: 'USD',
      shippingOptions: [
        { id: 'shipping-central-express', durationHours: 8, costCents: 1500, currency: 'USD' },
        { id: 'shipping-central-standard', durationHours: 18, costCents: 500, currency: 'USD' },
      ],
    });
    expect(shipping).not.toHaveProperty('destinationZone');
    expect(JSON.stringify([inventory, alternatives, routes, shipping])).not.toContain('customer');
  });

  it('omits destination and service text from the shipping data sent to agents', async () => {
    const order = await analysis.order('order-1042', 200);
    const options = await analysis.shipping(order, 200, true);
    jest.spyOn(analysis, 'order').mockResolvedValue({ ...order, destinationZone: 'private-address-example' });
    jest.spyOn(analysis, 'shipping').mockResolvedValue(options.map((option) => ({
      ...option, destinationZone: 'private-address-example', serviceName: 'private-customer-example',
    })));
    const result = await tools.execute(AgentRole.LOGISTICS, AgentTool.GET_SHIPPING_OPTIONS, '{}', order.id);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('private-address-example');
    expect(serialized).not.toContain('private-customer-example');
    expect(result).toMatchObject({
      shippingOptions: expect.arrayContaining([expect.objectContaining({ id: 'shipping-central-express', costCents: 1500 })]),
    });
  });

  it('validates agent handoff against the scoped order, inventory and logistics facts', async () => {
    const order = await analysis.order('order-1042', 200);
    const inventoryFacts = await analysis.inventory(order, 200);
    const inventory = validateInventoryRecommendation({
      version: 1,
      allocations: [
        { productId: 'product-headphones', warehouseId: 'warehouse-central', quantity: 1 },
        { productId: 'product-headphones', warehouseId: 'warehouse-east', quantity: 1 },
      ],
      explanation: 'Propose the recorded stock.',
    }, inventoryFacts);
    const logisticsFacts = {
      primaryWarehouseId: order.primaryWarehouseId, destinationZone: order.destinationZone, currency: order.currency,
      transferRoutes: await analysis.routes(order, 200, ['warehouse-east']),
      shippingOptions: await analysis.shipping(order, 200, true),
    };
    const proposal = {
      version: 1,
      strategy: { transferRouteIds: ['route-east-central'], shippingOptionId: 'shipping-central-express' },
      explanation: 'Propose the recorded route and shipping option.',
    };
    expect(validateLogisticsRecommendation(proposal, inventory, inventoryFacts, logisticsFacts)).toEqual(proposal);
    expect(() => validateLogisticsRecommendation({
      ...proposal, strategy: { ...proposal.strategy, transferRouteIds: ['route-west-central'] },
    }, inventory, inventoryFacts, logisticsFacts)).toThrow('Invalid agent recommendation');
  });

  it('reports missing stock as unknown and rejects truncated fact sets', async () => {
    await prisma.order.update({ where: { id: 'order-1051' }, data: { primaryWarehouseId: 'warehouse-east' } });
    try {
      const inventory = await tools.execute(AgentRole.INVENTORY, AgentTool.GET_ORDER_INVENTORY, '{}', 'order-1051');
      expect(inventory).toMatchObject({ items: [{ productId: 'product-keyboard', inventory: null }] });
    } finally {
      await prisma.order.update({ where: { id: 'order-1051' }, data: { primaryWarehouseId: 'warehouse-central' } });
    }
    const order = await analysis.order('order-1042');
    await expect(analysis.inventory(order, 1)).rejects.toThrow('result limit');
    await expect(analysis.order('order-1042', 0)).rejects.toThrow('result limit');
  });

  it('accepts 200 inventory rows and refuses to silently truncate the 201st', async () => {
    const warehouses = Array.from({ length: 198 }, (_, i) => ({
      id: `agent-limit-warehouse-${i}`, name: `Test warehouse ${i}`, location: 'test',
    }));
    try {
      await prisma.warehouse.createMany({ data: warehouses });
      await prisma.warehouseInventory.createMany({ data: warehouses.slice(0, 197).map((warehouse) => ({
        warehouseId: warehouse.id, productId: 'product-headphones', quantityOnHand: 1, reservedQuantity: 0,
      })) });
      await expect(tools.execute(AgentRole.INVENTORY, AgentTool.FIND_ALTERNATIVE_STOCK, '{}', 'order-1042')).resolves.toBeDefined();
      const last = warehouses[197];
      if (!last) throw new Error('Missing test warehouse');
      await prisma.warehouseInventory.create({ data: {
        warehouseId: last.id, productId: 'product-headphones', quantityOnHand: 1, reservedQuantity: 0,
      } });
      await expect(tools.execute(AgentRole.INVENTORY, AgentTool.FIND_ALTERNATIVE_STOCK, '{}', 'order-1042')).rejects.toThrow('result limit');
    } finally {
      const ids = warehouses.map((warehouse) => warehouse.id);
      await prisma.warehouseInventory.deleteMany({ where: { warehouseId: { in: ids } } });
      await prisma.warehouse.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it('executes each deterministic step in order and persists outputs without mutating inventory', async () => {
    const spy = jest.spyOn(steps, 'execute');
    const stockBefore = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
    const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
    expect(created.body.order.id).toBe('order-1042');
    expect(created.body.steps.map((step: { stepKey: string }) => step.stepKey)).toEqual(Object.values(WorkflowStepKey));
    const id: string = created.body.id;
    await waitForStatus(id, WorkflowStatus.COMPLETED);
    const detail = await request(app.getHttpServer()).get(`/api/v1/workflows/${id}`).auth(operator, { type: 'bearer' }).expect(200);
    expect(spy.mock.calls.map((call) => call[0])).toEqual(Object.values(WorkflowStepKey));
    expect(detail.body.steps.map((step: { status: string }) => step.status)).toEqual([
      StepStatus.COMPLETED, StepStatus.COMPLETED, StepStatus.COMPLETED,
    ]);
    expect(detail.body.steps[0].output.items[0]).toMatchObject({ productId: 'product-headphones', quantity: 2 });
    expect(detail.body.steps[1].output.transferRoutes.length).toBeGreaterThan(0);
    expect(detail.body.steps[2].input.previousSteps.INVENTORY_ANALYSIS).toEqual(detail.body.steps[0].output);
    expect(detail.body.steps[2].output.logisticsAnalysis).toEqual(detail.body.steps[1].output);
    expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(stockBefore);
    await request(app.getHttpServer()).get(`/api/v1/workflows/${id}/approval-proposal`)
      .auth(owner, { type: 'bearer' }).expect(409);
    const events = await request(app.getHttpServer()).get(`/api/v1/workflows/${id}/events`).auth(owner, { type: 'bearer' }).expect(200);
    expect(events.body.data.map((event: { eventType: string }) => event.eventType)).toEqual(expect.arrayContaining([
      'WORKFLOW_CREATED', 'WORKFLOW_STARTED', 'STEP_STARTED', 'STEP_COMPLETED', 'WORKFLOW_COMPLETED',
    ]));
    await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(409);
    await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/start`).auth(owner, { type: 'bearer' }).expect(409);
  });

  it('pauses an in-flight step and resumes at the next step without duplicating execution', async () => {
    const gate = blockFirstStep();
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1043/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
      const id: string = created.body.id;
      await gate.entered;
      await request(app.getHttpServer()).post('/api/v1/orders/order-1043/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(409);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(operator, { type: 'bearer' }).expect(403);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(owner, { type: 'bearer' }).expect(201);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(owner, { type: 'bearer' }).expect(409);
      gate.release();
      for (let attempt = 0; attempt < 200; attempt++) {
        const workflow = await prisma.workflow.findUniqueOrThrow({ where: { id } });
        if (workflow.currentStep === null) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const paused = await waitForStatus(id, WorkflowStatus.PAUSED);
      expect(paused.steps.filter((step) => step.status === StepStatus.COMPLETED)).toHaveLength(1);
      expect(gate.spy).toHaveBeenCalledTimes(1);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(201);
      await waitForStatus(id, WorkflowStatus.COMPLETED);
      expect(gate.spy.mock.calls.map((call) => call[0])).toEqual(Object.values(WorkflowStepKey));
    } finally { gate.release(); }
  });

  it('cancels without starting another step and rejects repeated controls', async () => {
    const gate = blockFirstStep();
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1044/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
      const id: string = created.body.id;
      await gate.entered;
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/cancel`).auth(owner, { type: 'bearer' }).expect(409);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(409);
      gate.release();
      for (let attempt = 0; attempt < 200; attempt++) {
        const workflow = await prisma.workflow.findUniqueOrThrow({ where: { id } });
        if (workflow.currentStep === null) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const workflow = await waitForStatus(id, WorkflowStatus.CANCELLED);
      expect(workflow.currentStep).toBeNull();
      expect(gate.spy).toHaveBeenCalledTimes(1);
      expect(workflow.steps.filter((step) => step.status === StepStatus.PENDING)).toHaveLength(2);
    } finally { gate.release(); }
  });

  it('records a failed step and workflow without starting later steps', async () => {
    const spy = jest.spyOn(steps, 'execute').mockRejectedValue(new Error('test failure'));
    const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1045/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
    const workflow = await waitForStatus(created.body.id, WorkflowStatus.FAILED);
    expect(workflow.currentStep).toBeNull();
    expect(workflow.steps.filter((step) => step.status === StepStatus.FAILED)).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(1);
    const events = await prisma.activityEvent.findMany({ where: { workflowId: workflow.id } });
    expect(events.map((event) => event.eventType)).toEqual(expect.arrayContaining(['STEP_FAILED', 'WORKFLOW_FAILED']));
    await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/resume`).auth(owner, { type: 'bearer' }).expect(409);
  });

  it('prevents concurrent creation and repeated execution for one active order', async () => {
    const gate = blockFirstStep();
    try {
      const responses = await Promise.all([
        request(app.getHttpServer()).post('/api/v1/orders/order-1046/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }),
        request(app.getHttpServer()).post('/api/v1/orders/order-1046/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }),
      ]);
      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
      const created = responses.find((response) => response.status === 201);
      if (!created) throw new Error('Expected a created workflow');
      const id: string = created.body.id;
      await gate.entered;
      await expect(prisma.workflow.create({ data: {
        name: 'Duplicate', type: 'ORDER_FULFILLMENT', status: WorkflowStatus.PENDING, orderId: 'order-1046',
      } })).rejects.toThrow();
      const attempts = await Promise.all([
        request(app.getHttpServer()).post(`/api/v1/workflows/${id}/start`).auth(owner, { type: 'bearer' }),
        request(app.getHttpServer()).post(`/api/v1/workflows/${id}/start`).auth(owner, { type: 'bearer' }),
      ]);
      expect(attempts.map((response) => response.status)).toEqual([409, 409]);
      gate.release();
      await waitForStatus(id, WorkflowStatus.COMPLETED);
      expect(gate.spy.mock.calls.map((call) => call[0])).toEqual(Object.values(WorkflowStepKey));
      expect(await prisma.workflow.count({ where: { orderId: 'order-1046' } })).toBe(1);
    } finally { gate.release(); }
  });

  it('records a failure that occurs after pausing an in-flight step', async () => {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const entered = new Promise<void>((resolve) => { started = resolve; });
    jest.spyOn(steps, 'execute').mockImplementation(async () => {
      started();
      await gate;
      throw new Error('test in-flight failure');
    });
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1047/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
      const id: string = created.body.id;
      await entered;
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(owner, { type: 'bearer' }).expect(201);
      release();
      const workflow = await waitForStatus(id, WorkflowStatus.FAILED);
      expect(workflow.steps.filter((step) => step.status === StepStatus.FAILED)).toHaveLength(1);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(409);
    } finally { release(); }
  });

  it('handles a resume while the paused step is still in flight', async () => {
    const gate = blockFirstStep();
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1048/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
      const id: string = created.body.id;
      await gate.entered;
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(owner, { type: 'bearer' }).expect(201);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(201);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(409);
      gate.release();
      await waitForStatus(id, WorkflowStatus.COMPLETED);
      expect(gate.spy.mock.calls.map((call) => call[0])).toEqual(Object.values(WorkflowStepKey));
      const events = await prisma.activityEvent.findMany({ where: { workflowId: id } });
      expect(events.filter((event) => event.eventType === 'WORKFLOW_RESUMED')).toHaveLength(1);
    } finally { gate.release(); }
  });

  it('starts a persisted pending workflow but refuses unsupported types', async () => {
    const pending = await prisma.workflow.create({
      data: {
        name: 'Pending fulfillment', type: 'ORDER_FULFILLMENT', status: WorkflowStatus.PENDING, orderId: 'order-1049',
        steps: { create: Object.values(WorkflowStepKey).map((stepKey) => ({ stepKey, status: StepStatus.PENDING })) },
      },
    });
    await request(app.getHttpServer()).post(`/api/v1/workflows/${pending.id}/start`).auth(owner, { type: 'bearer' }).expect(201);
    await waitForStatus(pending.id, WorkflowStatus.COMPLETED);
    const other = await prisma.workflow.create({ data: {
      name: 'Other workflow', type: 'ORDER_RISK', status: WorkflowStatus.PENDING, orderId: 'order-1050',
    } });
    await request(app.getHttpServer()).post(`/api/v1/workflows/${other.id}/start`).auth(owner, { type: 'bearer' }).expect(409);
    expect((await prisma.workflow.findUniqueOrThrow({ where: { id: other.id } })).status).toBe(WorkflowStatus.PENDING);
  });

  it('cancels a paused workflow without running its remaining steps', async () => {
    const gate = blockFirstStep();
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1051/workflows').auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
      const id: string = created.body.id;
      await gate.entered;
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(owner, { type: 'bearer' }).expect(201);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      gate.release();
      for (let attempt = 0; attempt < 200; attempt++) {
        if ((await prisma.workflow.findUniqueOrThrow({ where: { id } })).currentStep === null) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const workflow = await waitForStatus(id, WorkflowStatus.CANCELLED);
      expect(workflow.currentStep).toBeNull();
      expect(gate.spy).toHaveBeenCalledTimes(1);
      expect(workflow.steps.filter((step) => step.status === StepStatus.PENDING)).toHaveLength(2);
      const events = await prisma.activityEvent.findMany({ where: { workflowId: id } });
      expect(events.map((event) => event.eventType)).toEqual(expect.arrayContaining(['WORKFLOW_PAUSED', 'WORKFLOW_CANCELLED']));
    } finally { gate.release(); }
  });

  describe('AI workflows', () => {
    let provider: OpenAiProviderService;
    let config: ConfigService;
    let consent: AiConsentService;

    beforeEach(async () => {
      config = app.get(ConfigService);
      provider = app.get(OpenAiProviderService);
      consent = app.get(AiConsentService);
      config.set('AI_ENABLED', true);
      config.set('AI_PROVIDER_CALLS_ENABLED', true);
      jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network access disabled in tests'));
      jest.spyOn(provider, 'complete').mockRejectedValue(new Error('Unexpected model request'));
      await consent.grant('test-owner');
    });

    afterEach(async () => {
      if ((await consent.status()).active) await consent.revoke('test-owner');
      config.set('AI_ENABLED', false);
      config.set('AI_PROVIDER_CALLS_ENABLED', false);
    });

    function successfulModel() {
      return jest.mocked(provider.complete)
        .mockResolvedValueOnce(modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY))
        .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
        .mockResolvedValueOnce(modelOutput(inventoryProposal))
        .mockResolvedValueOnce(modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES))
        .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
        .mockResolvedValueOnce(modelOutput(logisticsProposal));
    }

    async function createApprovalWorkflow(executeApprovedActions = false) {
      successfulModel();
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
        .auth(owner, { type: 'bearer' }).send({ requireApproval: true, executeApprovedActions }).expect(201);
      const workflow = await waitForStatus(created.body.id, WorkflowStatus.WAITING_FOR_APPROVAL);
      const approval = await prisma.approval.findFirstOrThrow({ where: { workflowId: workflow.id } });
      return { workflow, approval };
    }

    it('snapshots instructions for both agents when a workflow starts', async () => {
      const current = await request(app.getHttpServer()).get('/api/v1/agents').auth(owner, { type: 'bearer' }).expect(200);
      const inventory = current.body.agents.find((agent: { role: string }) => agent.role === 'INVENTORY');
      const logistics = current.body.agents.find((agent: { role: string }) => agent.role === 'LOGISTICS');
      const save = (id: string, instruction: string, version: number) => request(app.getHttpServer())
        .put(`/api/v1/agents/${id}/instructions`).auth(owner, { type: 'bearer' }).send({ instruction, version });
      let inventoryVersion: number = inventory.version;
      let logisticsVersion: number = logistics.version;
      let release!: () => void;
      let started!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const entered = new Promise<void>((resolve) => { started = resolve; });
      try {
        await save(inventory.id, 'Original inventory guidance', inventoryVersion++).expect(200);
        await save(logistics.id, 'Original logistics guidance', logisticsVersion++).expect(200);
        jest.mocked(provider.complete)
          .mockImplementationOnce(async () => { started(); await gate; return modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY); })
          .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
          .mockResolvedValueOnce(modelOutput(inventoryProposal))
          .mockResolvedValueOnce(modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES))
          .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
          .mockResolvedValueOnce(modelOutput(logisticsProposal));
        const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
          .auth(owner, { type: 'bearer' }).send({ executionMode: 'AI', requireApproval: false }).expect(201);
        await entered;
        await save(inventory.id, 'Updated inventory guidance', inventoryVersion++).expect(200);
        await save(logistics.id, 'Updated logistics guidance', logisticsVersion++).expect(200);
        release();
        const first = await waitForStatus(created.body.id, WorkflowStatus.COMPLETED);
        expect(first.agentInstructions).toEqual(expect.arrayContaining([
          expect.objectContaining({ role: 'INVENTORY', instruction: 'Original inventory guidance' }),
          expect.objectContaining({ role: 'LOGISTICS', instruction: 'Original logistics guidance' }),
        ]));
        const firstMessages = jest.mocked(provider.complete).mock.calls;
        expect(JSON.stringify(firstMessages[0]?.[0])).toContain('Original inventory guidance');
        expect(JSON.stringify(firstMessages[3]?.[0])).toContain('Original logistics guidance');
        expect(JSON.stringify(firstMessages[3]?.[0])).not.toContain('Updated logistics guidance');

        successfulModel();
        const next = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
          .auth(owner, { type: 'bearer' }).send({ executionMode: 'AI', requireApproval: false }).expect(201);
        await waitForStatus(next.body.id, WorkflowStatus.COMPLETED);
        expect(JSON.stringify(jest.mocked(provider.complete).mock.calls[6]?.[0])).toContain('Updated inventory guidance');
        expect(JSON.stringify(jest.mocked(provider.complete).mock.calls[9]?.[0])).toContain('Updated logistics guidance');
      } finally {
        release();
        await save(inventory.id, inventory.defaultInstruction, inventoryVersion);
        await save(logistics.id, logistics.defaultInstruction, logisticsVersion);
      }
    });

    it('defaults AI workflows to owner review and completes only after execution', async () => {
      const before = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
      successfulModel();
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
        .auth(owner, { type: 'bearer' }).expect(201);
      const id: string = created.body.id;
      try {
        await waitForStatus(id, WorkflowStatus.WAITING_FOR_APPROVAL);
        const approval = await prisma.approval.findFirstOrThrow({ where: { workflowId: id } });
        expect(approval.status).toBe('PENDING');
        expect(await prisma.workflowAction.count({ where: { workflowId: id } })).toBe(0);
        expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(before);
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }).expect(201);
        expect((await prisma.workflow.findUniqueOrThrow({ where: { id } })).status).toBe(WorkflowStatus.PAUSED);
        expect(await prisma.workflowAction.count({ where: { workflowId: id } })).toBe(0);
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(owner, { type: 'bearer' }).expect(201);
        expect((await prisma.workflow.findUniqueOrThrow({ where: { id } })).status).toBe(WorkflowStatus.COMPLETED);
        expect(await prisma.workflowAction.count({ where: { workflowId: id, status: 'COMPLETED' } })).toBe(2);
        expect((await prisma.order.findUniqueOrThrow({ where: { id: 'order-1042' } })).status).toBe(OrderStatus.INVENTORY_RESERVED);
      } finally {
        await prisma.order.update({ where: { id: 'order-1042' }, data: { status: OrderStatus.PENDING } });
        await prisma.stockReservation.updateMany({ where: { action: { workflowId: id } }, data: { status: 'RELEASED' } });
        for (const stock of before) {
          await prisma.warehouseInventory.update({ where: { id: stock.id },
            data: { quantityOnHand: stock.quantityOnHand, reservedQuantity: stock.reservedQuantity } });
        }
      }
    });

    it('persists an owner-approved proposal without executing or allowing resume', async () => {
      const stock = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
      const { workflow, approval } = await createApprovalWorkflow();
      expect(approval.status).toBe('PENDING');
      expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.PENDING);
      const detail = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}`)
        .auth(operator, { type: 'bearer' }).expect(200);
      expect(detail.body.approvals).toHaveLength(1);
      expect(detail.body.approvals[0]).toMatchObject({
        id: approval.id, status: 'PENDING', proposalHash: approval.proposalHash, proposedActions: approval.proposedActions,
      });
      expect(approval.proposedActions).toMatchObject({
        workflowId: workflow.id, orderId: 'order-1042',
        actions: [{ type: 'TRANSFER_STOCK', quantity: 1 }, { type: 'RESERVE_STOCK', quantity: 2 }],
      });
      const decision = { decision: 'APPROVED', proposalHash: approval.proposalHash };
      await request(app.getHttpServer()).get('/api/v1/approvals').expect(401);
      await request(app.getHttpServer()).get(`/api/v1/approvals/${approval.id}`).auth(operator, { type: 'bearer' }).expect(200);
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(operator, { type: 'bearer' }).send(decision).expect(403);
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' }).send({ ...decision, proposalHash: '0'.repeat(64) }).expect(409);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/resume`)
        .auth(owner, { type: 'bearer' }).expect(409);
      const response = await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' }).send(decision).expect(201);
      expect(response.body).toMatchObject({ status: 'APPROVED', decidedBy: 'test-owner' });
      const afterDecision = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}`)
        .auth(owner, { type: 'bearer' }).expect(200);
      expect(afterDecision.body.approvals[0]).toMatchObject({ id: approval.id, status: 'APPROVED', proposedActions: approval.proposedActions });
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' }).send(decision).expect(409);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/resume`)
        .auth(owner, { type: 'bearer' }).expect(409);
      expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } }))
        .toMatchObject({ status: WorkflowStatus.PAUSED, completedAt: null });
      expect(await prisma.activityEvent.findMany({ where: { workflowId: workflow.id }, select: { eventType: true } }))
        .toEqual(expect.arrayContaining([{ eventType: 'APPROVAL_CREATED' }, { eventType: 'APPROVAL_APPROVED' }]));
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.PENDING);
      expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(stock);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
    });

    it('rejects a proposal and cancels without actions', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      const response = await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' })
        .send({ decision: 'REJECTED', proposalHash: approval.proposalHash, note: 'Do not proceed' }).expect(201);
      expect(response.body).toMatchObject({ status: 'REJECTED', decisionNote: 'Do not proceed', decidedBy: 'test-owner' });
      expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } })).toMatchObject({ status: WorkflowStatus.CANCELLED });
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
        .auth(owner, { type: 'bearer' }).expect(409);
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
    });

    it('records a stale proposal and requires review when stock changes', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      const stock = await prisma.warehouseInventory.findUniqueOrThrow({
        where: { warehouseId_productId: { warehouseId: 'warehouse-east', productId: 'product-headphones' } },
      });
      try {
        await prisma.warehouseInventory.update({ where: { id: stock.id }, data: { reservedQuantity: stock.quantityOnHand } });
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }).expect(409);
        expect(await prisma.approval.findUniqueOrThrow({ where: { id: approval.id } })).toMatchObject({ status: 'STALE' });
        expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } })).toMatchObject({ status: WorkflowStatus.PAUSED });
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
      } finally {
        await prisma.warehouseInventory.update({ where: { id: stock.id }, data: { reservedQuantity: stock.reservedQuantity } });
        await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      }
    });

    it('invalidates a pending approval when the workflow is cancelled', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      expect(await prisma.approval.findUniqueOrThrow({ where: { id: approval.id } })).toMatchObject({ status: 'CANCELLED' });
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }).expect(409);
    });

    it.each([
      ['no allocations', []],
      ['incomplete allocations', [inventoryProposal.allocations[0]]],
    ])('fails without an approval for %s and allows a new investigation', async (_description, allocations) => {
      jest.mocked(provider.complete)
        .mockResolvedValueOnce(modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY))
        .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
        .mockResolvedValueOnce(modelOutput({ ...inventoryProposal, allocations }))
        .mockResolvedValueOnce(modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES))
        .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
        .mockResolvedValueOnce(modelOutput({ version: 1, strategy: null, explanation: 'Allocation is incomplete.' }));
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
        .auth(owner, { type: 'bearer' }).send({ requireApproval: true }).expect(201);
      const workflow = await waitForStatus(created.body.id, WorkflowStatus.FAILED);
      expect(workflow.completedAt).not.toBeNull();
      expect(workflow.currentStep).toBeNull();
      expect(workflow.steps.every((step) => step.status === StepStatus.COMPLETED)).toBe(true);
      expect(await prisma.approval.count({ where: { workflowId: workflow.id } })).toBe(0);
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
      expect(await prisma.activityEvent.findFirstOrThrow({ where: {
        workflowId: workflow.id, eventType: 'APPROVAL_UNAVAILABLE',
      } })).toMatchObject({ metadata: { reason: 'NO_STRATEGY' } });
      expect(await prisma.activityEvent.findFirstOrThrow({ where: {
        workflowId: workflow.id, eventType: 'WORKFLOW_FAILED',
      } })).toMatchObject({ message: 'No fulfillment strategy is available; no approval was created' });
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/resume`).auth(owner, { type: 'bearer' }).expect(409);
      const next = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
        .auth(owner, { type: 'bearer' }).send({ executionMode: 'DETERMINISTIC' }).expect(201);
      await waitForStatus(next.body.id, WorkflowStatus.COMPLETED);
    });

    it('records at most one concurrent decision', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      const send = () => request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash });
      const responses = await Promise.all([send(), send()]);
      expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
      expect(await prisma.activityEvent.count({ where: { workflowId: workflow.id, eventType: 'APPROVAL_APPROVED' } })).toBe(1);
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
    });

    it('does not approve a cancelled workflow when cancellation races a decision', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      const [decision, cancellation] = await Promise.all([
        request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }),
        request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }),
      ]);
      expect(cancellation.status).toBe(201);
      expect([201, 409]).toContain(decision.status);
      const saved = await prisma.approval.findUniqueOrThrow({ where: { id: approval.id } });
      expect(saved.status).toBe(decision.status === 201 ? 'APPROVED' : 'CANCELLED');
      expect((await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } })).status).toBe(WorkflowStatus.CANCELLED);
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
    });

    it.each([
      { createdWithAutoExecute: true, override: undefined },
      { createdWithAutoExecute: false, override: true },
    ])('executes and verifies approved transfers and reservations exactly once ($createdWithAutoExecute, $override)', async ({ createdWithAutoExecute, override }) => {
      const before = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
      const { workflow, approval } = await createApprovalWorkflow(createdWithAutoExecute);
      try {
        const dashboardBefore = await request(app.getHttpServer()).get('/api/v1/dashboard').auth(owner, { type: 'bearer' }).expect(200);
        expect(dashboardBefore.body.atRiskOrders).toEqual(expect.arrayContaining([expect.objectContaining({ id: workflow.orderId })]));
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(operator, { type: 'bearer' }).expect(403);
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(owner, { type: 'bearer' }).expect(409);
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash,
            ...(override !== undefined ? { executeApprovedActions: override } : {}) }).expect(201);
        const actions = await prisma.workflowAction.findMany({
          where: { workflowId: workflow.id }, orderBy: { actionKey: 'asc' }, include: { transfer: true, reservation: true },
        });
        expect(actions).toHaveLength(2);
        expect(actions[0]).toMatchObject({
          approvalId: approval.id, type: 'TRANSFER_STOCK', status: 'COMPLETED',
          transfer: { quantity: 1, originWarehouseId: 'warehouse-east', destinationWarehouseId: 'warehouse-central',
            costCents: 1200, currency: 'USD', status: 'COMPLETED' },
        });
        expect(actions[1]).toMatchObject({
          approvalId: approval.id, type: 'RESERVE_STOCK', status: 'COMPLETED',
          reservation: { quantity: 2, inventoryId: 'inventory-central-headphones', status: 'ACTIVE' },
        });
        expect(await prisma.warehouseInventory.findUniqueOrThrow({ where: { id: 'inventory-central-headphones' } }))
          .toMatchObject({ quantityOnHand: 2, reservedQuantity: 2 });
        const eastBefore = before.find((item) => item.id === 'inventory-east-headphones');
        expect(eastBefore).toBeDefined();
        if (!eastBefore) throw new Error('Missing east inventory');
        expect(await prisma.warehouseInventory.findUniqueOrThrow({ where: { id: 'inventory-east-headphones' } }))
          .toMatchObject({ quantityOnHand: eastBefore.quantityOnHand - 1, reservedQuantity: eastBefore.reservedQuantity });
        expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } }))
          .toMatchObject({ status: WorkflowStatus.COMPLETED, completedAt: expect.any(Date) });
        expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.INVENTORY_RESERVED);
        const dashboardAfter = await request(app.getHttpServer()).get('/api/v1/dashboard').auth(owner, { type: 'bearer' }).expect(200);
        expect(dashboardAfter.body.atRiskOrders).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: workflow.orderId })]));
        expect(await prisma.activityEvent.findFirstOrThrow({ where: { workflowId: workflow.id, eventType: 'ORDER_STATUS_CHANGED' } }))
          .toMatchObject({ metadata: { orderId: workflow.orderId, approvalId: approval.id, actorId: 'test-owner',
            from: OrderStatus.PENDING, to: OrderStatus.INVENTORY_RESERVED } });
        expect(await prisma.activityEvent.count({ where: { workflowId: workflow.id, eventType: 'ACTION_COMPLETED' } })).toBe(2);
        const retry = await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(owner, { type: 'bearer' }).expect(201);
        expect(retry.body).toEqual({ status: 'COMPLETED', approvalId: approval.id, workflowId: workflow.id });
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(2);
        expect(await prisma.activityEvent.count({ where: { workflowId: workflow.id, eventType: 'ORDER_STATUS_CHANGED' } })).toBe(1);
        const detail = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}`).auth(owner, { type: 'bearer' }).expect(200);
        expect(detail.body.actions[0]).toMatchObject({ approvalId: approval.id, parameters: expect.any(Object), result: expect.any(Object) });
      } finally {
        await prisma.order.update({ where: { id: workflow.orderId }, data: { status: OrderStatus.PENDING } });
        await prisma.stockReservation.updateMany({ where: { action: { workflowId: workflow.id } }, data: { status: 'RELEASED' } });
        for (const stock of before) {
          await prisma.warehouseInventory.update({ where: { id: stock.id },
            data: { quantityOnHand: stock.quantityOnHand, reservedQuantity: stock.reservedQuantity } });
        }
      }
    });

    it('allows an owner to approve only even if automatic execution was requested at creation', async () => {
      const { workflow, approval } = await createApprovalWorkflow(true);
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' })
        .send({ decision: 'APPROVED', proposalHash: approval.proposalHash, executeApprovedActions: 'false' }).expect(400);
      await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
        .auth(owner, { type: 'bearer' })
        .send({ decision: 'APPROVED', proposalHash: approval.proposalHash, executeApprovedActions: false }).expect(201);
      expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } }))
        .toMatchObject({ status: WorkflowStatus.PAUSED, context: { executeApprovedActions: false } });
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
      await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
    });

    it('keeps approval but prevents execution when facts change after the decision', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      const stock = await prisma.warehouseInventory.findUniqueOrThrow({ where: { id: 'inventory-east-headphones' } });
      try {
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }).expect(201);
        await prisma.warehouseInventory.update({ where: { id: stock.id }, data: { reservedQuantity: stock.quantityOnHand } });
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(owner, { type: 'bearer' }).expect(409);
        expect(await prisma.approval.findUniqueOrThrow({ where: { id: approval.id } })).toMatchObject({ status: 'APPROVED' });
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
        expect(await prisma.activityEvent.count({ where: { workflowId: workflow.id, eventType: 'EXECUTION_REVIEW_REQUIRED' } })).toBe(1);
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(owner, { type: 'bearer' }).expect(409);
      } finally {
        await prisma.warehouseInventory.update({ where: { id: stock.id }, data: { reservedQuantity: stock.reservedQuantity } });
        await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      }
    });

    it('does not duplicate actions under concurrent execution requests', async () => {
      const before = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
      const { workflow, approval } = await createApprovalWorkflow();
      try {
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }).expect(201);
        const execute = () => request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`).auth(owner, { type: 'bearer' });
        const responses = await Promise.all([execute(), execute()]);
        expect(responses.some((response) => response.status === 201)).toBe(true);
        expect(responses.every((response) => [201, 409].includes(response.status))).toBe(true);
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(2);
        expect(await prisma.stockTransfer.count({ where: { action: { workflowId: workflow.id } } })).toBe(1);
        expect(await prisma.stockReservation.count({ where: { action: { workflowId: workflow.id } } })).toBe(1);
        expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.INVENTORY_RESERVED);
      } finally {
        await prisma.order.update({ where: { id: workflow.orderId }, data: { status: OrderStatus.PENDING } });
        await prisma.stockReservation.updateMany({ where: { action: { workflowId: workflow.id } }, data: { status: 'RELEASED' } });
        for (const stock of before) {
          await prisma.warehouseInventory.update({ where: { id: stock.id },
            data: { quantityOnHand: stock.quantityOnHand, reservedQuantity: stock.reservedQuantity } });
        }
      }
    });

    it('does not reserve an order that already has active reservations', async () => {
      const { workflow, approval } = await createApprovalWorkflow();
      const stock = await prisma.warehouseInventory.findUniqueOrThrow({ where: { id: 'inventory-east-headphones' } });
      let existingWorkflowId: string | undefined;
      try {
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash }).expect(201);
        const existingWorkflow = await prisma.workflow.create({ data: {
          name: 'Existing reservation', type: 'OTHER', status: WorkflowStatus.COMPLETED, orderId: workflow.orderId,
        } });
        existingWorkflowId = existingWorkflow.id;
        const existingAction = await prisma.workflowAction.create({ data: {
          workflowId: existingWorkflow.id, actionKey: 'existing', type: 'RESERVE_STOCK', parameters: {}, status: 'COMPLETED',
        } });
        await prisma.warehouseInventory.update({ where: { id: stock.id }, data: { reservedQuantity: { increment: 1 } } });
        await prisma.stockReservation.create({ data: {
          actionId: existingAction.id, inventoryId: stock.id, quantity: 1, status: 'ACTIVE',
        } });
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`)
          .auth(owner, { type: 'bearer' }).expect(409);
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
        expect(await prisma.activityEvent.count({ where: { workflowId: workflow.id, eventType: 'EXECUTION_FAILED' } })).toBe(1);
      } finally {
        if (existingWorkflowId) {
          await prisma.stockReservation.deleteMany({ where: { action: { workflowId: existingWorkflowId } } });
          await prisma.workflowAction.deleteMany({ where: { workflowId: existingWorkflowId } });
          await prisma.workflow.delete({ where: { id: existingWorkflowId } });
        }
        await prisma.warehouseInventory.update({ where: { id: stock.id }, data: { reservedQuantity: stock.reservedQuantity } });
        await request(app.getHttpServer()).post(`/api/v1/workflows/${workflow.id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      }
    });

    it('rolls back all simulated actions on failure and permits a safe retry', async () => {
      const before = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
      const { workflow, approval } = await createApprovalWorkflow();
      try {
        await prisma.$executeRaw`CREATE TRIGGER "test_reject_reservation" BEFORE INSERT ON "stock_reservations" BEGIN SELECT RAISE(ABORT, 'test failure'); END`;
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/decision`)
          .auth(owner, { type: 'bearer' }).send({ decision: 'APPROVED', proposalHash: approval.proposalHash, executeApprovedActions: true }).expect(500);
        expect(await prisma.approval.findUniqueOrThrow({ where: { id: approval.id } })).toMatchObject({ status: 'APPROVED' });
        expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } })).toMatchObject({ status: WorkflowStatus.PAUSED });
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
        expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(before);
        expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.PENDING);
        expect(await prisma.activityEvent.count({ where: { workflowId: workflow.id, eventType: 'EXECUTION_FAILED' } })).toBe(1);
        await prisma.$executeRaw`DROP TRIGGER "test_reject_reservation"`;
        await prisma.$executeRaw`CREATE TRIGGER "test_reject_order_event" BEFORE INSERT ON "activity_events" WHEN NEW."eventType" = 'ORDER_STATUS_CHANGED' BEGIN SELECT RAISE(ABORT, 'test failure'); END`;
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`).auth(owner, { type: 'bearer' }).expect(500);
        expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.PENDING);
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
        expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(before);
        await prisma.$executeRaw`DROP TRIGGER "test_reject_order_event"`;
        await request(app.getHttpServer()).post(`/api/v1/approvals/${approval.id}/execute`).auth(owner, { type: 'bearer' }).expect(201);
        expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(2);
        expect((await prisma.order.findUniqueOrThrow({ where: { id: workflow.orderId } })).status).toBe(OrderStatus.INVENTORY_RESERVED);
      } finally {
        await prisma.$executeRaw`DROP TRIGGER IF EXISTS "test_reject_reservation"`;
        await prisma.$executeRaw`DROP TRIGGER IF EXISTS "test_reject_order_event"`;
        await prisma.order.update({ where: { id: workflow.orderId }, data: { status: OrderStatus.PENDING } });
        await prisma.stockReservation.updateMany({ where: { action: { workflowId: workflow.id } }, data: { status: 'RELEASED' } });
        for (const stock of before) {
          await prisma.warehouseInventory.update({ where: { id: stock.id },
            data: { quantityOnHand: stock.quantityOnHand, reservedQuantity: stock.reservedQuantity } });
        }
      }
    });

    it('requires consent before creating an AI workflow', async () => {
      await consent.revoke('test-owner');
      await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' })
        .expect(409).expect((response) => expect(response.body.message).toContain('consent'));
      expect(provider.complete).not.toHaveBeenCalled();
    });

    it('runs both agents in explicit analysis-only mode and persists grounded results and their handoff', async () => {
      const complete = successfulModel();
      const stock = await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } });
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' }).send({ requireApproval: false }).expect(201);
      expect(created.body.executionMode).toBe('AI');
      const workflow = await waitForStatus(created.body.id, WorkflowStatus.COMPLETED);
      const detail = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}`).auth(owner, { type: 'bearer' }).expect(200);
      expect(detail.body.steps[0].output).toMatchObject({
        recommendation: inventoryProposal, evidence: { primaryCanFulfill: false, items: [{ missingQuantity: 1 }] },
      });
      expect(detail.body.steps[1].output).toMatchObject({
        recommendation: logisticsProposal, evidence: {
          currency: 'USD', transferRoutes: expect.any(Array), shippingOptions: expect.any(Array),
          selectedTransferRoutes: [{ id: 'route-east-central', costCents: 1200, durationHours: 10 }],
          selectedShippingOption: { id: 'shipping-central-express', costCents: 1500, durationHours: 8 },
        },
      });
      expect(detail.body.steps[2].output).toMatchObject({
        inventoryAnalysis: detail.body.steps[0].output, logisticsAnalysis: detail.body.steps[1].output,
      });
      expect(JSON.stringify(complete.mock.calls[3]?.[0])).toContain('product-headphones');
      const logisticsMessages = complete.mock.calls[3]?.[0];
      expect(logisticsMessages).toContainEqual(expect.objectContaining({
        role: 'user',
        content: JSON.stringify({
          task: 'Recommend logistics for this validated inventory proposal.',
          ownerGuidance: logisticsAgent.instruction,
          order: { primaryWarehouseId: 'warehouse-central', items: [{ productId: 'product-headphones', quantity: 2 }] },
          inventory: { version: inventoryProposal.version, allocations: inventoryProposal.allocations },
        }),
      }));
      const attempts = await prisma.agentExecutionAttempt.findMany({
        where: { step: { workflowId: workflow.id } }, include: { toolCalls: true },
      });
      expect(attempts).toHaveLength(2);
      expect(attempts.every((attempt) => attempt.status === 'COMPLETED' && attempt.toolCalls.length === 2 &&
        attempt.toolCalls.every((call) => call.status === 'COMPLETED' && call.result !== null))).toBe(true);
      expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(stock);
      await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`).expect(401);
      await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`)
        .auth(operator, { type: 'bearer' }).expect(403);
      const preview = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`)
        .auth(owner, { type: 'bearer' }).expect(200);
      expect(preview.body).toMatchObject({
        status: 'PROPOSAL_PREVIEW', proposalHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        proposal: {
          version: 1, workflowId: workflow.id, orderId: 'order-1042',
          order: { primaryWarehouseId: 'warehouse-central', destinationZone: 'ZONE-A', currency: 'USD' },
          actions: [
            { type: 'TRANSFER_STOCK', productId: 'product-headphones', quantity: 1, originWarehouseId: 'warehouse-east',
              destinationWarehouseId: 'warehouse-central', routeId: 'route-east-central' },
            { type: 'RESERVE_STOCK', productId: 'product-headphones', quantity: 2, warehouseId: 'warehouse-central' },
          ],
          transferRoutes: [{ id: 'route-east-central', costCents: 1200, durationHours: 10, currency: 'USD' }],
          shippingSelection: { id: 'shipping-central-express', costCents: 1500, durationHours: 8, currency: 'USD' },
        },
      });
      const repeated = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`)
        .auth(owner, { type: 'bearer' }).expect(200);
      expect(repeated.body).toEqual(preview.body);
      const swagger = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
      expect(swagger.body.paths['/api/v1/workflows/{id}/approval-proposal'].get.responses['200'].content['application/json'].schema.oneOf)
        .toHaveLength(2);
      expect(swagger.body.components.schemas.ProposalDto.properties.actions.items.oneOf).toHaveLength(2);
      expect(await prisma.approval.count({ where: { workflowId: workflow.id } })).toBe(0);
      expect(await prisma.workflowAction.count({ where: { workflowId: workflow.id } })).toBe(0);
      expect(await prisma.warehouseInventory.findMany({ orderBy: { id: 'asc' } })).toEqual(stock);

      const eastStock = await prisma.warehouseInventory.findUniqueOrThrow({
        where: { warehouseId_productId: { warehouseId: 'warehouse-east', productId: 'product-headphones' } },
      });
      try {
        await prisma.warehouseInventory.update({ where: { id: eastStock.id }, data: { reservedQuantity: eastStock.quantityOnHand } });
        const stale = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`)
          .auth(owner, { type: 'bearer' }).expect(200);
        expect(stale.body).toEqual({ status: 'REVIEW_REQUIRED', reason: 'RECOMMENDATION_NO_LONGER_VALID' });
      } finally {
        await prisma.warehouseInventory.update({ where: { id: eastStock.id }, data: { reservedQuantity: eastStock.reservedQuantity } });
      }
      const shipping = await prisma.shippingOption.findUniqueOrThrow({ where: { id: 'shipping-central-express' } });
      try {
        await prisma.shippingOption.update({ where: { id: shipping.id }, data: { costCents: shipping.costCents + 1 } });
        const changed = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`)
          .auth(owner, { type: 'bearer' }).expect(200);
        expect(changed.body.proposalHash).not.toBe(preview.body.proposalHash);
        expect(changed.body.proposal.shippingSelection.costCents).toBe(shipping.costCents + 1);
      } finally {
        await prisma.shippingOption.update({ where: { id: shipping.id }, data: { costCents: shipping.costCents } });
      }
      try {
        await prisma.order.update({ where: { id: workflow.orderId }, data: { status: 'CANCELLED' } });
        const cancelled = await request(app.getHttpServer()).get(`/api/v1/workflows/${workflow.id}/approval-proposal`)
          .auth(owner, { type: 'bearer' }).expect(200);
        expect(cancelled.body).toEqual({ status: 'REVIEW_REQUIRED', reason: 'ORDER_NOT_PENDING' });
      } finally {
        await prisma.order.update({ where: { id: workflow.orderId }, data: { status: 'PENDING' } });
      }
    });

    it('reports review required instead of a proposal when the order is not fully allocated', async () => {
      jest.mocked(provider.complete)
        .mockResolvedValueOnce(modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY))
        .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
        .mockResolvedValueOnce(modelOutput({ ...inventoryProposal, allocations: [inventoryProposal.allocations[0]] }))
        .mockResolvedValueOnce(modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES))
        .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
        .mockResolvedValueOnce(modelOutput({ version: 1, strategy: null, explanation: 'Allocation is incomplete.' }));
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
        .auth(owner, { type: 'bearer' }).send({ requireApproval: false }).expect(201);
      await waitForStatus(created.body.id, WorkflowStatus.COMPLETED);
      const preview = await request(app.getHttpServer()).get(`/api/v1/workflows/${created.body.id}/approval-proposal`)
        .auth(owner, { type: 'bearer' }).expect(200);
      expect(preview.body).toEqual({ status: 'REVIEW_REQUIRED', reason: 'NO_STRATEGY' });
      expect(await prisma.approval.count({ where: { workflowId: created.body.id } })).toBe(0);
    });

    it('fails the workflow rather than persist a false null logistics strategy', async () => {
      jest.mocked(provider.complete)
        .mockResolvedValueOnce(modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY))
        .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
        .mockResolvedValueOnce(modelOutput(inventoryProposal))
        .mockResolvedValueOnce(modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES))
        .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
        .mockResolvedValueOnce(modelOutput({
          version: 1, strategy: null, explanation: 'No route can consolidate the inventory.',
        }));
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows')
        .auth(owner, { type: 'bearer' }).expect(201);
      const workflow = await waitForStatus(created.body.id, WorkflowStatus.FAILED);
      expect(workflow.steps.find((step) => step.stepKey === WorkflowStepKey.LOGISTICS_ANALYSIS))
        .toMatchObject({ status: StepStatus.FAILED, error: 'INVALID_OUTPUT', output: null });
      expect(workflow.steps.find((step) => step.stepKey === WorkflowStepKey.FULFILLMENT_PREPARATION))
        .toMatchObject({ status: StepStatus.PENDING, output: null });
    });

    it('pauses after the active agent and resumes with logistics', async () => {
      const complete = successfulModel();
      let release!: () => void;
      let entered!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const started = new Promise<void>((resolve) => { entered = resolve; });
      complete.mockReset().mockImplementationOnce(async () => { entered(); await gate; return modelTool('inv_1', AgentTool.GET_ORDER_INVENTORY); })
        .mockResolvedValueOnce(modelTool('inv_2', AgentTool.FIND_ALTERNATIVE_STOCK))
        .mockResolvedValueOnce(modelOutput(inventoryProposal))
        .mockResolvedValueOnce(modelTool('log_1', AgentTool.GET_TRANSFER_ROUTES))
        .mockResolvedValueOnce(modelTool('log_2', AgentTool.GET_SHIPPING_OPTIONS))
        .mockResolvedValueOnce(modelOutput(logisticsProposal));
      try {
        const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' }).send({ requireApproval: false }).expect(201);
        const id: string = created.body.id;
        await started;
        await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/pause`).auth(owner, { type: 'bearer' }).expect(201);
        release();
        for (let count = 0; count < 200; count++) {
          if ((await prisma.workflow.findUniqueOrThrow({ where: { id } })).currentStep === null) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        const paused = await waitForStatus(id, WorkflowStatus.PAUSED);
        expect(paused.steps.filter((step) => step.status === StepStatus.COMPLETED)).toHaveLength(1);
        expect(complete).toHaveBeenCalledTimes(3);
        await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/resume`).auth(owner, { type: 'bearer' }).expect(201);
        await waitForStatus(id, WorkflowStatus.COMPLETED);
      } finally { release(); }
    });

    it('cancels the attempt and rejects a late model response', async () => {
      let release!: (completion: Completion) => void;
      let entered!: () => void;
      const started = new Promise<void>((resolve) => { entered = resolve; });
      jest.mocked(provider.complete).mockImplementationOnce(async () => {
        entered();
        return new Promise<Completion>((resolve) => { release = resolve; });
      });
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' }).expect(201);
      const id: string = created.body.id;
      await started;
      await request(app.getHttpServer()).post(`/api/v1/workflows/${id}/cancel`).auth(owner, { type: 'bearer' }).expect(201);
      release(modelOutput(inventoryProposal));
      await new Promise((resolve) => setTimeout(resolve, 20));
      const workflow = await waitForStatus(id, WorkflowStatus.CANCELLED);
      expect(workflow.currentStep).toBeNull();
      expect(workflow.steps.find((step) => step.stepKey === WorkflowStepKey.INVENTORY_ANALYSIS))
        .toMatchObject({ status: StepStatus.CANCELLED, output: null });
      const attempts = await prisma.agentExecutionAttempt.findMany({ where: { step: { workflowId: id } } });
      expect(attempts).toMatchObject([{ status: 'CANCELLED' }]);
    });

    it('persists provider timeouts as workflow and attempt failures', async () => {
      jest.mocked(provider.complete).mockRejectedValueOnce(new AgentError('TIMEOUT'));
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' }).expect(201);
      const workflow = await waitForStatus(created.body.id, WorkflowStatus.FAILED);
      expect(workflow.steps.find((step) => step.stepKey === WorkflowStepKey.INVENTORY_ANALYSIS))
        .toMatchObject({ status: StepStatus.FAILED, error: 'TIMEOUT' });
      expect(await prisma.agentExecutionAttempt.findFirstOrThrow({ where: { step: { workflowId: workflow.id } } }))
        .toMatchObject({ status: 'FAILED', errorCode: 'TIMEOUT' });
    });

    it.each([
      ['INVALID_OUTPUT', 'invalid'],
      ['LIMIT_EXCEEDED', 'limit'],
      ['TOOL_ERROR', 'tool'],
    ])('records %s without starting logistics', async (code, scenario) => {
      if (scenario === 'invalid') {
        jest.mocked(provider.complete).mockResolvedValueOnce(modelOutput(inventoryProposal));
      } else if (scenario === 'limit') {
        let call = 0;
        jest.mocked(provider.complete).mockImplementation(async () => modelTool(`repeated_${++call}`, AgentTool.GET_ORDER_INVENTORY));
      } else {
        jest.mocked(provider.complete).mockResolvedValueOnce(modelTool('failed_tool', AgentTool.GET_ORDER_INVENTORY));
        jest.spyOn(tools, 'execute').mockRejectedValueOnce(new Error('database details must not escape'));
      }
      const created = await request(app.getHttpServer()).post('/api/v1/orders/order-1042/workflows').auth(owner, { type: 'bearer' }).expect(201);
      const workflow = await waitForStatus(created.body.id, WorkflowStatus.FAILED);
      expect(workflow.steps.find((step) => step.stepKey === WorkflowStepKey.INVENTORY_ANALYSIS))
        .toMatchObject({ status: StepStatus.FAILED, error: code });
      expect(workflow.steps.find((step) => step.stepKey === WorkflowStepKey.LOGISTICS_ANALYSIS)?.status).toBe(StepStatus.PENDING);
      expect(await prisma.agentExecutionAttempt.findFirstOrThrow({ where: { step: { workflowId: workflow.id } } }))
        .toMatchObject({ status: 'FAILED', errorCode: code, inputTokens: expect.any(Number), outputTokens: expect.any(Number) });
    });

    it('marks interrupted AI attempts failed during startup even when AI is disabled', async () => {
      const workflow = await prisma.workflow.create({ data: {
        name: 'Interrupted', type: 'ORDER_FULFILLMENT', executionMode: 'AI', status: WorkflowStatus.RUNNING,
        currentStep: WorkflowStepKey.INVENTORY_ANALYSIS, orderId: 'order-1042',
        steps: { create: { stepKey: WorkflowStepKey.INVENTORY_ANALYSIS, status: StepStatus.RUNNING } },
      }, include: { steps: true } });
      const step = workflow.steps[0];
      if (!step) throw new Error('Missing step');
      const audit = app.get(AgentExecutionAuditService);
      const attempt = await prisma.$transaction((tx) => audit.start(tx, step.id));
      await prisma.toolExecution.create({ data: { attemptId: attempt.id, callId: 'interrupted', name: AgentTool.GET_ORDER_INVENTORY, status: 'RUNNING' } });
      config.set('AI_ENABLED', false);
      config.set('AI_PROVIDER_CALLS_ENABLED', false);
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useFactory({ factory: () => new PrismaService(new ConfigService({ DATABASE_URL: databaseUrl })) })
        .compile();
      const restarted = moduleRef.createNestApplication();
      try {
        configureApplication(restarted);
        await restarted.init();
      } finally { await restarted.close(); }
      expect(await prisma.workflow.findUniqueOrThrow({ where: { id: workflow.id } }))
        .toMatchObject({ status: WorkflowStatus.FAILED, currentStep: null });
      expect(await prisma.agentExecutionAttempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { toolCalls: true } }))
        .toMatchObject({ status: 'FAILED', errorCode: 'INTERRUPTED', toolCalls: [{ status: 'CANCELLED' }] });
    });
  });
});
