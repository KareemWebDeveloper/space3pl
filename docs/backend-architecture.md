# Space3PL — Backend Architecture & Engineering Blueprint

## 1. Project Overview

### Product Context

Space3PL is an AI-powered workforce management platform for e-commerce businesses.

Instead of relying exclusively on traditional software tools and manual operations, businesses can employ specialized AI agents to perform operational tasks, investigate problems, collaborate with other agents, and recommend or execute business actions.

The business owner interacts with these agents through a centralized management platform where they can:

- Monitor AI employees and their activities.
- Initiate and monitor business workflows.
- Understand agent decisions and recommendations.
- Approve or reject actions requiring human intervention.
- Track workflow execution and business outcomes.

### Challenge Objective

Build a functional backend prototype demonstrating an AI workforce capable of collaborating to solve a real business problem.

The prototype must demonstrate:

1. At least two specialized AI agents.
2. Collaboration between agents through a centralized workflow.
3. Interaction with simulated external business systems.
4. Human-in-the-loop approval before sensitive operations.
5. Persistent workflow state and execution history.
6. Actual execution of approved business operations.

The focus is on delivering one complete, functional business workflow rather than building a comprehensive ERP or e-commerce platform.

---

# 2. Core Business Scenario

## Order Risk Management Workflow

The primary workflow addresses an e-commerce order that cannot be fulfilled normally because of insufficient inventory and potential delivery delays.

### Scenario

An order requires two units of a product, but the primary warehouse has only one unit available.

The system initiates an investigation involving multiple AI agents.

### Workflow Execution

**Step 1 — Workflow Initiation**

The business owner starts an order risk investigation for an existing order.

The orchestrator retrieves order details and initializes the workflow.

**Step 2 — Inventory Investigation**

The Inventory Agent:

- Retrieves the order items.
- Checks stock availability.
- Investigates alternative warehouses.
- Identifies inventory shortages.
- Evaluates possible stock transfer options.
- Produces structured findings and recommendations.

**Step 3 — Logistics Investigation**

The orchestrator passes the Inventory Agent's findings to the Logistics Agent.

The Logistics Agent:

- Evaluates warehouse transfer options.
- Checks shipping costs and delivery estimates.
- Identifies potential delivery risks.
- Recommends the most suitable fulfillment strategy.

**Step 4 — Decision & Human Approval**

The orchestrator evaluates the agents' findings.

If the recommended operation requires human approval, the workflow transitions to `AWAITING_APPROVAL`. The owner must also be authenticated and authorized to make the decision.

The business owner receives an approval request containing:

- The identified problem.
- Agents' findings.
- Proposed solution.
- Expected financial impact.
- Estimated delivery impact.
- Actions that will be executed.

**Step 5 — Human Decision**

The owner can:

- Approve the proposed solution.
- Reject the proposed solution.
- Provide additional instructions (the revision and reapproval flow remains to be designed).

**Step 6 — Execution**

If approved, the orchestrator resumes execution and invokes the appropriate business tools.

For example:

- Reserve stock from an alternative warehouse.
- Create a stock transfer.
- Update fulfillment information.
- Notify the customer.

**Step 7 — Completion**

The workflow verifies the simulated business operations, records the execution results, and marks the workflow as completed.

The owner can inspect the complete execution history.

---

# 3. Technology Stack

| Layer | Technology | Responsibility |
|---|---|---|
| Runtime | Node.js | Application runtime |
| Language | TypeScript | Strongly typed development |
| Framework | NestJS | Modular backend architecture |
| ORM | Prisma | Database access and migrations |
| Database | SQLite | Lightweight local persistence for the prototype |
| AI Provider | OpenAI API | LLM reasoning and tool calling |
| AI Integration | OpenAI Node SDK | Model communication |
| Validation | class-validator / class-transformer | API request validation |
| API | REST | Frontend communication |
| Real-time Updates | Server-Sent Events (SSE) | Workflow activity updates |
| Configuration | @nestjs/config | Environment configuration |
| Testing | Jest | Unit and integration tests |
| API Documentation | Swagger | OpenAPI documentation |

### Architectural Decisions

**Why NestJS?**

NestJS provides a modular, maintainable architecture with dependency injection, providers, guards, interceptors, and structured request handling.

It also allows the application to separate AI orchestration from traditional business logic.

**Why SQLite?**

The application needs to persist:

- Workflow execution states.
- Agent activities.
- Approval requests.
- Business records.
- Agent execution results.

SQLite is a good fit for this time-constrained prototype: it requires no separate database server, keeps setup simple, and provides transactions and durable local persistence for workflow state, approvals, and simulated business records. Prisma can support moving to PostgreSQL later if the product needs higher write concurrency or multiple application instances.

**Why Prisma?**

Prisma provides a type-safe database access layer and migration management.

It also simplifies relationships between agents, workflows, tasks, events, and approvals.

### SQLite Implementation Notes

- Prisma CLI configuration is in `prisma.config.ts`; when commands run from the project root, `DATABASE_URL="file:./dev.db"` places the database file there.
- Use `String` fields for persisted statuses and priorities, then validate allowed values with TypeScript enums and DTO validation. Keep the existing `.enum.ts` files as application-level enums; do not declare Prisma `enum` types for the SQLite schema.
- Prisma `Json` fields can hold structured workflow context and agent payloads; treat them as JSON data and avoid relying on database-specific JSON query operators.
- Keep transactions short. Never hold a database transaction open while waiting for an LLM response or human approval.
- SQLite is ideal for this single-instance prototype, but it has more limited concurrent-write throughput than PostgreSQL. If the system later needs multiple application instances or heavier concurrent writes, migrate to PostgreSQL.
- Create and apply schema changes with Prisma migrations, for example `npx prisma migrate dev --name init`.

**Why OpenAI API?**

The application uses LLMs for interpreting business context, analyzing findings, generating recommendations, and deciding which available tools are appropriate.

Business operations themselves are executed through controlled backend functions, not directly by the LLM.

**Why a Custom Orchestrator?**

A centralized custom orchestrator provides explicit control over workflow states, agent execution order, approval checkpoints, error handling, and business operations.

For this prototype, introducing a separate agent orchestration framework would add unnecessary complexity.

---

# 4. Backend Architecture

The backend follows a modular, domain-oriented architecture.

The main architectural principle is to separate:

- Agent intelligence.
- Workflow orchestration.
- Business operations.
- Persistence.
- API communication.

## High-Level Architecture

```text
                    FRONTEND
                       |
                       |
                  REST API / SSE
                       |
                       v
              NESTJS APPLICATION
                       |
       +---------------+----------------+
       |               |                |
       v               v                v
   AGENTS MODULE   WORKFLOWS MODULE   APPROVALS MODULE
       |               |                |
       |               v                |
       |          ORCHESTRATOR          |
       |               |                |
       +---------------+----------------+
                       |
                       v
                BUSINESS TOOLS
                       |
          +------------+------------+
          |            |            |
          v            v            v
       INVENTORY    LOGISTICS    CUSTOMER
        SYSTEM       SYSTEM      NOTIFICATIONS
          |            |            |
          +------------+------------+
                       |
                       v
                  PRISMA ORM
                       |
                       v
                    SQLITE
```

## Core Architectural Components

### 4.1 Agent Layer

Responsible for defining specialized AI employees.

Each agent has:

- A unique identity.
- A defined role.
- System instructions.
- A collection of authorized tools.
- An execution interface.
- Structured input and output.
- Execution metadata.

Agents should not directly manipulate database records or perform uncontrolled external operations.

They interact with business systems through registered tools.

### 4.2 Workflow Orchestrator

The orchestrator coordinates the execution of agents and manages workflow state transitions.

Responsibilities:

- Initialize workflows.
- Execute workflow steps.
- Pass context between agents.
- Track agent execution.
- Evaluate workflow decisions.
- Create approval requests.
- Pause execution when approval is required.
- Resume execution after approval.
- Handle failures and retries.
- Record execution history.

The orchestrator owns workflow state. Individual agents should not independently change the workflow lifecycle.

### 4.3 Business Tools Layer

Business tools expose controlled operations to agents.

Examples:

Inventory:
- `get_product_stock`
- `get_warehouse_inventory`
- `find_alternative_warehouses`
- `calculate_stock_shortage`

Logistics:
- `calculate_transfer_cost`
- `estimate_delivery_time`
- `get_shipping_options`
- `create_stock_transfer`

Customer Support:
- `get_customer_details`
- `get_customer_order`
- `prepare_customer_notification`
- `send_customer_notification`

All external systems are simulated through local services and database records.

### 4.4 Approval Layer

Responsible for managing sensitive business operations.

Examples:

- Stock transfers.
- Refunds.
- Customer notifications.
- Purchase orders.

Approval requests must be persisted before the workflow pauses.

Approval decisions must be validated and recorded before execution resumes.

### 4.5 Authentication and Authorization

Authentication and authorization are required for the initial prototype. Protect agent management, workflow operations, approval decisions, business data, activity history, and event streams when implemented. An authenticated user must have permission for the specific resource and action; human approval does not replace authorization.

The current single-business prototype uses locally provisioned users and bearer
tokens. Active owners and operators can read business and workflow records;
owners can create and control fulfillment workflows. See the
[backend README](../backend/README.md) for their current behavior and
limitations. Tenant isolation and permissions for future business mutations
and approvals require explicit design. Human approval remains separate from
authorization.

---

# 5. Recommended Folder Structure

This is a target layout, not an inventory of implemented features. Group domain
controllers, services, and DTOs in `controllers/`, `services/`, and `dto/`
respectively, while keeping modules and other domain files at the domain root.

```text
backend/
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
│
├── src/
│   │
│   ├── main.ts
│   ├── app.module.ts
│   │
│   ├── common/
│   │   ├── decorators/
│   │   ├── enums/
│   │   │   ├── agent-status.enum.ts
│   │   │   ├── workflow-status.enum.ts
│   │   │   └── approval-status.enum.ts
│   │   ├── exceptions/
│   │   ├── filters/
│   │   ├── interceptors/
│   │   ├── interfaces/
│   │   └── utils/
│   │
│   ├── config/
│   │   ├── configuration.ts
│   │   └── validation.schema.ts
│   │
│   ├── database/
│   │   ├── database.module.ts
│   │   └── prisma.service.ts
│   │
│   ├── auth/
│   │   └── ...                  # authentication and authorization
│   │
│   ├── ai/
│   │   ├── ai.module.ts
│   │   ├── services/
│   │   │   └── ai.service.ts
│   │   ├── ai.types.ts
│   │   ├── prompts/
│   │   │   ├── inventory-agent.prompt.ts
│   │   │   ├── logistics-agent.prompt.ts
│   │   │   └── customer-support-agent.prompt.ts
│   │   └── schemas/
│   │       ├── agent-result.schema.ts
│   │       └── tool-call.schema.ts
│   │
│   ├── agents/
│   │   ├── agents.module.ts
│   │   ├── controllers/
│   │   │   └── agents.controller.ts
│   │   ├── services/
│   │   │   └── agents.service.ts
│   │   │
│   │   ├── base/
│   │   │   ├── base-agent.ts
│   │   │   ├── agent.interface.ts
│   │   │   ├── agent-context.interface.ts
│   │   │   └── agent-result.interface.ts
│   │   │
│   │   ├── inventory/
│   │   │   ├── inventory-agent.ts
│   │   │   └── services/inventory-agent.service.ts
│   │   │
│   │   ├── logistics/
│   │   │   ├── logistics-agent.ts
│   │   │   └── services/logistics-agent.service.ts
│   │   │
│   │   └── customer-support/
│   │       ├── customer-support-agent.ts
│   │       └── services/customer-support-agent.service.ts
│   │
│   ├── tools/
│   │   ├── tools.module.ts
│   │   ├── services/
│   │   │   └── tool-registry.service.ts
│   │   ├── tool.interface.ts
│   │   │
│   │   ├── inventory/
│   │   │   └── inventory.tools.ts
│   │   │
│   │   ├── logistics/
│   │   │   └── logistics.tools.ts
│   │   │
│   │   └── notifications/
│   │       └── notification.tools.ts
│   │
│   ├── workflows/
│   │   ├── workflows.module.ts
│   │   ├── controllers/
│   │   │   └── workflows.controller.ts
│   │   ├── services/
│   │   │   ├── workflows.service.ts
│   │   │   ├── workflow-orchestrator.service.ts
│   │   │   └── workflow-executor.service.ts
│   │   │
│   │   ├── orchestrator/
│   │   │   └── workflow-state-machine.ts
│   │   │
│   │   ├── definitions/
│   │   │   ├── workflow-definition.interface.ts
│   │   │   └── order-risk.workflow.ts
│   │   │
│   │   └── dto/
│   │       ├── start-workflow.dto.ts
│   │       └── workflow-query.dto.ts
│   │
│   ├── approvals/
│   │   ├── approvals.module.ts
│   │   ├── controllers/
│   │   │   └── approvals.controller.ts
│   │   ├── services/
│   │   │   └── approvals.service.ts
│   │   └── dto/
│   │       └── approval-decision.dto.ts
│   │
│   ├── activity/
│   │   ├── activity.module.ts
│   │   ├── controllers/activity.controller.ts
│   │   └── services/activity.service.ts
│   │
│   ├── business/
│   │   ├── business.module.ts
│   │   │
│   │   ├── orders/
│   │   │   ├── controllers/orders.controller.ts
│   │   │   └── services/orders.service.ts
│   │   │
│   │   ├── inventory/
│   │   │   └── services/inventory.service.ts
│   │   │
│   │   ├── warehouses/
│   │   │   └── services/warehouses.service.ts
│   │   │
│   │   └── logistics/
│   │       └── services/logistics.service.ts
│   │
│   ├── events/
│   │   ├── events.module.ts
│   │   ├── services/workflow-events.service.ts
│   │   └── controllers/workflow-events.controller.ts
│   │
│   └── health/
│       ├── health.module.ts
│       └── controllers/health.controller.ts
│
├── test/
│   ├── agents/
│   ├── workflows/
│   ├── approvals/
│   └── integration/
│
├── .env.example
├── .gitignore
├── nest-cli.json
├── package.json
├── tsconfig.json
└── README.md
```

Note: This is the target logical structure. For the eight-hour implementation, some files and modules can be combined when that avoids unnecessary boilerplate.

---

# 6. Agent Architecture

## Agent Contract

All agents should implement a shared execution interface.

```typescript
export interface AgentContext {
  workflowId: string;
  taskId: string;
  orderId: string;
  previousResults: Record<string, unknown>;
  instructions?: string;
}

export interface AgentResult {
  status: 'success' | 'failed';
  summary: string;
  findings: string[];
  recommendations: Recommendation[];
  data: Record<string, unknown>;
}

export interface Agent {
  readonly id: string;
  readonly name: string;
  readonly role: string;

  execute(context: AgentContext): Promise<AgentResult>;
}
```

The shared contract makes agents interchangeable from the orchestrator's perspective.

## Inventory Agent

### Responsibilities

- Investigate product availability.
- Retrieve stock levels.
- Detect shortages.
- Check alternative warehouse availability.
- Calculate replenishment requirements.
- Recommend stock transfer options.

### Available Tools

```text
get_product_stock
get_warehouse_inventory
find_alternative_warehouses
calculate_stock_shortage
```

### Expected Output

```json
{
  "status": "success",
  "summary": "A stock shortage was identified.",
  "findings": [
    "Order requires 2 units.",
    "Primary warehouse has 1 available unit.",
    "Alternative warehouse has 5 available units."
  ],
  "recommendations": [
    {
      "type": "stock_transfer",
      "description": "Transfer 1 unit from warehouse B.",
      "requiresApproval": true
    }
  ],
  "data": {
    "requiredQuantity": 2,
    "availableQuantity": 1,
    "shortage": 1,
    "alternativeWarehouseId": "warehouse-b"
  }
}
```

## Logistics Agent

### Responsibilities

- Analyze shipping alternatives.
- Estimate delivery times.
- Calculate transfer costs.
- Evaluate delivery risks.
- Recommend fulfillment strategies.

### Available Tools

```text
calculate_transfer_cost
estimate_delivery_time
get_shipping_options
create_stock_transfer
```

The Logistics Agent receives the Inventory Agent's findings as part of its context.

It should not independently assume inventory availability.

## Customer Support Agent

### Responsibilities

- Retrieve customer and order details.
- Prepare customer communications.
- Explain delivery changes.
- Recommend customer-facing resolutions.

### Available Tools

```text
get_customer_details
get_customer_order
prepare_customer_notification
send_customer_notification
```

Customer communication should only be sent when the workflow has obtained the required approval.

---

# 7. AI Integration & Tool Calling

The AI service abstracts communication with the OpenAI API.

Agents should not instantiate OpenAI clients independently.

Instead, they should depend on a shared AI service.

Example:

```typescript
@Injectable()
export class AiService {
  async generateStructuredResponse<T>(
    systemPrompt: string,
    context: unknown,
    schema: unknown,
  ): Promise<T> {
    // Call OpenAI API.
    // Validate structured output.
    // Return typed result.
  }
}
```

### Tool Calling Flow

```text
Agent receives task
       |
       v
Build system prompt + context
       |
       v
Send request to OpenAI
       |
       v
Model requests a tool
       |
       v
Validate tool name and arguments
       |
       v
Check tool authorization
       |
       v
Execute registered business tool
       |
       v
Return tool result to model
       |
       v
Model generates final structured response
       |
       v
Validate AgentResult
```

### Important Security Rule

The LLM must never directly execute arbitrary database queries or privileged business operations.

Tool calls must pass through a controlled registry with validated arguments and authorization rules.

The backend, not the LLM, determines whether an operation requires human approval.

Approval applies to the specific proposed action and its parameters. Enforce approval and user authorization at the backend execution boundary; an agent's access to a tool must not bypass either requirement.

---

# 8. Workflow Orchestration

The orchestrator is the central component of the application.

It manages the lifecycle of a business workflow.

## Workflow States

```typescript
enum WorkflowStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  AWAITING_APPROVAL = 'AWAITING_APPROVAL',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}
```

## Workflow Execution States

```text
PENDING
   |
   v
RUNNING
   |
   v
INVENTORY_ANALYSIS
   |
   v
LOGISTICS_ANALYSIS
   |
   v
DECISION_EVALUATION
   |
   +---- Approval required
   |          |
   |          v
   |    AWAITING_APPROVAL
   |          |
   |     +----+----+
   |     |         |
   |  APPROVED   REJECTED
   |     |         |
   |     v         v
   |  EXECUTING  CANCELLED
   |     |
   |     v
   |  VERIFICATION
   |     |
   |     v
   |  COMPLETED
   |
   +---- No approval required
              |
              v
           EXECUTING
```

## Workflow Execution Example

```typescript
async executeOrderRiskWorkflow(workflowId: string) {
  const workflow = await this.loadWorkflow(workflowId);

  try {
    await this.runInventoryAgent(workflow);

    await this.runLogisticsAgent(workflow);

    const decision = await this.evaluateDecision(workflow);

    if (decision.requiresApproval) {
      await this.createApprovalRequest(workflow, decision);

      await this.pauseWorkflow(workflowId);

      return;
    }

    await this.executeApprovedActions(workflow, decision);

    await this.verifyExecution(workflow);

    await this.completeWorkflow(workflowId);
  } catch (error) {
    await this.failWorkflow(workflowId, error);

    throw error;
  }
}
```

The example illustrates the flow, not the final implementation.

### Human Approval and Workflow Resumption

A workflow waiting for approval must persist its current state.

Do not rely on an in-memory Promise or a paused function to preserve execution.

When an owner approves:

1. Validate the approval request.
2. Ensure the request is still pending.
3. Persist the approval decision.
4. Transition the workflow to an executable state.
5. Resume from the next uncompleted workflow step.
6. Execute authorized operations.
7. Verify the outcome.
8. Persist completion.

The execution engine must be idempotent.

An approval request must not execute the same business operation twice if the user clicks multiple times or the server retries execution.

Additional owner instructions require a defined revision and, where the proposed action changes, reapproval flow; that behavior remains a design decision. Revalidate execution preconditions and reject stale decisions.

---

# 9. Database Design

The database should support agents, workflow execution, approvals, and simulated business systems.

## Core Tables

### agents

Stores AI workforce definitions and runtime status.

| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| name | VARCHAR | Agent name |
| role | VARCHAR | Agent responsibility |
| description | TEXT | Agent description |
| status | TEXT | IDLE, WORKING, PAUSED, ERROR (validated by the application) |
| configuration | JSON (stored as text) | Agent configuration |
| created_at | TIMESTAMP | Creation date |
| updated_at | TIMESTAMP | Last update |

### workflows

Stores workflow instances.

| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| name | VARCHAR | Workflow name |
| type | VARCHAR | ORDER_RISK |
| status | TEXT | Workflow status (validated by the application) |
| order_id | UUID | Related order |
| current_step | VARCHAR | Current execution step |
| context | JSON (stored as text) | Shared workflow context |
| started_at | TIMESTAMP | Start time |
| completed_at | TIMESTAMP | Completion time |
| created_at | TIMESTAMP | Creation date |

### workflow_steps

Tracks individual execution steps.

| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| workflow_id | UUID | Related workflow |
| agent_id | UUID | Executing agent |
| step_key | VARCHAR | Unique workflow step identifier |
| status | TEXT | PENDING, RUNNING, COMPLETED, FAILED (validated by the application) |
| input | JSON (stored as text) | Step input |
| output | JSON (stored as text) | Step output |
| started_at | TIMESTAMP | Start time |
| completed_at | TIMESTAMP | Completion time |

### tasks

Stores agent-level tasks.

| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| workflow_id | UUID | Related workflow |
| agent_id | UUID | Assigned agent |
| title | VARCHAR | Task title |
| description | TEXT | Task description |
| status | TEXT | Task status (validated by the application) |
| priority | TEXT | Task priority (validated by the application) |
| result | JSON (stored as text) | Task result |
| created_at | TIMESTAMP | Creation date |
| completed_at | TIMESTAMP | Completion date |

### agent_events

Stores chronological agent activity.

| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| workflow_id | UUID | Related workflow |
| agent_id | UUID | Related agent |
| task_id | UUID | Related task |
| event_type | VARCHAR | Event category |
| message | TEXT | Human-readable description |
| metadata | JSON (stored as text) | Additional event information |
| created_at | TIMESTAMP | Event timestamp |

### approvals

Stores human approval requests.

| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| workflow_id | UUID | Related workflow |
| action_type | VARCHAR | Proposed operation |
| status | TEXT | PENDING, APPROVED, REJECTED (validated by the application) |
| title | VARCHAR | Approval title |
| description | TEXT | Reason for approval |
| proposed_action | JSON (stored as text) | Action payload |
| decision_note | TEXT | Owner's comments |
| decided_by | VARCHAR | Authenticated user who made the decision |
| decided_at | TIMESTAMP | Decision timestamp |
| created_at | TIMESTAMP | Creation date |

### Simulated Business Tables

- `orders`
- `order_items`
- `products`
- `warehouses`
- `warehouse_inventory`
- `stock_transfers`
- `customers`
- `customer_notifications`

These records represent external e-commerce and logistics systems for the prototype.

---

# 10. API Design

All endpoints should be versioned under `/api/v1`.

Authenticate and authorize access to agent management, workflow operations, approvals, business data, activity, and event streams when implemented. The authentication mechanism and permission model are pending design; approval decisions must record the authenticated actor.

## Agents

| Method | Endpoint | Description |
|---|---|---|
| GET | /agents | List all agents |
| GET | /agents/:id | Get agent details |
| GET | /agents/:id/tasks | List agent tasks |
| PATCH | /agents/:id/status | Pause or resume agent |

## Workflows

| Method | Endpoint | Description |
|---|---|---|
| POST | /workflows | Start a workflow |
| GET | /workflows | List workflows |
| GET | /workflows/:id | Get workflow details |
| GET | /workflows/:id/steps | Get workflow execution steps |
| GET | /workflows/:id/events | Get workflow activity |
| POST | /workflows/:id/cancel | Cancel workflow |

Example workflow creation:

```http
POST /api/v1/workflows
```

Request:

```json
{
  "type": "ORDER_RISK",
  "orderId": "order-1042"
}
```

Response:

```json
{
  "id": "workflow-123",
  "status": "RUNNING",
  "type": "ORDER_RISK"
}
```

## Approvals

| Method | Endpoint | Description |
|---|---|---|
| GET | /approvals | List approval requests |
| GET | /approvals/:id | Get approval details |
| POST | /approvals/:id/decision | Approve or reject |

Example approval decision:

```http
POST /api/v1/approvals/approval-123/decision
```

Request:

```json
{
  "decision": "APPROVED",
  "note": "Proceed with the warehouse transfer."
}
```

## Activity

| Method | Endpoint | Description |
|---|---|---|
| GET | /activity | Get recent activity |
| GET | /activity/workflows/:id | Get workflow activity |

## Business Data

| Method | Endpoint | Description |
|---|---|---|
| GET | /orders | List orders |
| GET | /orders/:id | Get order details |
| GET | /inventory | Get inventory |
| GET | /warehouses | List warehouses |

## Real-time Events

```http
GET /api/v1/events/workflows/:id/stream
```

Use Server-Sent Events to stream events such as:

- `workflow.started`
- `agent.started`
- `agent.tool_called`
- `agent.completed`
- `approval.required`
- `approval.decided`
- `workflow.resumed`
- `workflow.completed`
- `workflow.failed`

Persist events in the database first, then publish them to connected clients.
This ordering alone does not guarantee delivery or replay after a crash. Event ordering, reconnect behavior, replay, and delivery guarantees remain design decisions; persisted history is the source of truth.

---

# 11. Workflow Execution & Reliability Rules

These rules are important even for the prototype.

### 11.1 Persist Before Publishing

Important workflow state changes must be saved before broadcasting events.

### 11.2 Idempotency

Business operations must not execute twice due to repeated approval requests or retries.

Use a unique execution identifier or idempotency key for each sensitive operation.
Enforce uniqueness and atomicity for simulated business mutations. For future external integrations, rely on provider-supported idempotency and reconciliation rather than assuming unconditional exactly-once effects across systems.

### 11.3 Approval Enforcement

Agents cannot bypass the approval system.

Sensitive operations must be checked by the backend before execution.

### 11.4 Error Handling

If an agent fails:

- Record the failure.
- Update the agent task status.
- Record an activity event.
- Mark the workflow as failed or retryable.
- Preserve completed steps.

### 11.5 SQLite Transaction Boundaries

Use transactions only for short, atomic database changes, such as recording an approval decision and transitioning the workflow state. Do not keep transactions open during agent execution, external calls, or approval waits; these operations can take seconds or hours and would unnecessarily lock SQLite writes.

### 11.6 Workflow Recovery

Workflow progress must be persisted.

After restarting the server, incomplete workflows must remain visible.

For the prototype, support manual resumption of interrupted workflows if automatic recovery is outside the implementation scope.

### 11.7 Agent Execution Limits

Define:

- Maximum LLM tool-call iterations.
- Request timeout.
- Retry limit.
- Maximum execution duration.
- Allowed tool list per agent.

---

# 12. Environment Configuration

Example `.env.example`:

```env
NODE_ENV=development
PORT=3000

DATABASE_URL="file:./dev.db"

OPENAI_API_KEY=
OPENAI_MODEL=

FRONTEND_URL=http://localhost:5173

WORKFLOW_MAX_RETRIES=2
AGENT_MAX_TOOL_ITERATIONS=5
AGENT_TIMEOUT_MS=60000
```

Never commit real API keys or secrets.

---

# 13. Testing Strategy

Testing should focus on the complete business workflow.

## Unit Tests

- Inventory Agent identifies insufficient stock.
- Logistics Agent calculates alternative delivery options.
- Agent tool permissions are enforced.
- Workflow state transitions are valid.
- Approval decisions are validated.
- Authentication and resource/action authorization are enforced.

## Integration Tests

- Workflow creation persists the initial state.
- Inventory Agent output reaches the Logistics Agent.
- Approval requests pause execution.
- Approval resumes the workflow.
- Rejection prevents sensitive operations.
- Completed actions update simulated business records.
- Unauthorized decisions and operations are rejected.
- Duplicate or concurrent approval requests do not duplicate business operations.
- Interrupted workflows remain visible and can be safely resumed according to the implemented recovery policy.

## End-to-End Test

Test the complete scenario:

```text
Create order-risk workflow
        |
        v
Inventory Agent detects shortage
        |
        v
Logistics Agent evaluates alternatives
        |
        v
Approval request created
        |
        v
Workflow pauses
        |
        v
Owner approves
        |
        v
Stock transfer executed
        |
        v
Customer notification sent
        |
        v
Business records verified
        |
        v
Workflow completed
```

Also test the rejection path and duplicate approval requests.

---

# 14. Implementation Priorities

The prototype must prioritize functionality over feature count.

## P0 — Required

- NestJS application setup.
- Prisma database integration.
- Seeded business data.
- Inventory Agent.
- Logistics Agent.
- OpenAI integration.
- Central workflow orchestrator.
- Workflow persistence.
- Approval requests.
- Approval and rejection handling.
- Authentication and authorization for agent management, workflow operations, approvals, business data, activity, and event streams when implemented.
- Actual simulated business operations.
- Activity tracking.
- Retrievable workflow execution history.
- Failure handling and bounded agent execution.
- API documentation.

## P1 — Important

- Customer Support Agent.
- SSE workflow updates.
- Agent status management.
- Automatic workflow recovery and advanced retry policies.

## P2 — Optional

- Advanced agent configuration.
- Dynamic tool registration.
- Parallel agent execution.
- Background job queues.
- Multi-tenant support.
- Advanced role and permission management beyond the initial authorization model.
- Advanced analytics.

Do not sacrifice the complete P0 workflow to implement P1 or P2 features.

---

# 15. Engineering Principles

1. Agents are specialized business workers, not independent chatbots.
2. The orchestrator owns workflow execution and state transitions.
3. Agents interact with business systems only through controlled tools.
4. Agent outputs should be structured and validated.
5. Sensitive actions require backend-enforced human approval.
6. Workflow state and activity history must be persistent.
7. Business operations must be idempotent.
8. AI-generated recommendations must be distinguishable from executed operations.
9. External business systems are simulated through deterministic services.
10. The architecture should allow future replacement of simulated integrations with real business APIs.
11. Authenticate users and enforce resource/action permissions independently of human approval.

---

# 16. Definition of Done

The backend is considered complete when the following scenario works:

- A business owner starts an order-risk investigation.
- The Inventory Agent independently investigates stock availability.
- The Logistics Agent uses the inventory findings to evaluate fulfillment alternatives.
- Both agents return structured results.
- The orchestrator combines the findings and identifies the required action.
- The workflow pauses for human approval.
- Only an authenticated, authorized owner can make the approval decision.
- The owner can approve or reject the recommendation.
- An approval resumes the workflow.
- The backend executes the approved simulated operation without duplication, including on retries.
- Simulated business records are updated.
- All activities and decisions are persisted.
- The workflow reaches a final state.
- The frontend can retrieve the complete workflow history.

**The objective is to demonstrate a reliable, observable and controllable AI workforce, not simply an application that sends prompts to an LLM.**