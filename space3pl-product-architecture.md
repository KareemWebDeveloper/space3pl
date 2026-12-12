# Space3PL - Product & Architecture Overview

## 1. Product Overview

**Space3PL is an AI-powered fulfillment operations platform for
e-commerce businesses.** It helps business owners make better inventory
and logistics decisions when fulfilling customer orders.

For example, when a warehouse does not have enough stock to fulfill an
order, Space3PL investigates inventory across other warehouses,
evaluates transfer and shipping options, and produces a fulfillment
recommendation.

The current workflow is:

1.  An owner starts a fulfillment workflow for an order.
2.  The **Inventory Agent** checks stock availability and identifies
    alternative warehouses.
3.  The **Logistics Agent** evaluates transfer routes and shipping
    options using the inventory findings.
4.  The backend validates the findings against business data and
    prepares a proposal using recorded costs and durations.
5.  The business owner reviews the proposal and approves or rejects it.
6.  If approved, simulated actions can be executed after backend
    revalidation.

The prototype supports simulated transfers and inventory reservations
after approval; it does not create real shipments. Recorded costs and
durations are estimates, not quotes or guaranteed delivery times. If no
fulfillment strategy is available, no approval proposal is created.

## 2. Technology Stack

| Layer | Technology |
| --- | --- |
| Backend | NestJS, TypeScript |
| Frontend | Vue 3, TypeScript, Vite |
| Database and ORM | SQLite, Prisma |
| Frontend state | Pinia |
| Styling | Tailwind CSS |
| HTTP client | Axios |
| AI integration | OpenAI Node SDK |
| Agent orchestration | Custom implementation within NestJS |

## 3. Multi-Agent Architecture

Space3PL uses specialized agents rather than one general-purpose agent.
Each agent has a focused responsibility and a limited set of backend
tools.

### Inventory Agent

Responsible for understanding inventory availability. Its tools include:

-   `get_order_inventory`
-   `find_alternative_stock`

It identifies shortages and finds warehouses that may be able to fulfill
the missing quantities.

### Logistics Agent

Responsible for evaluating how inventory can reach the customer. Its
tools include:

-   `get_transfer_routes`
-   `get_shipping_options`

It evaluates inter-warehouse transfers and customer delivery options
based on the validated inventory findings.

This separation keeps responsibilities clear, limits each agent's tool
access, and makes the agents easier to test and evolve independently.

## 4. Orchestration: Separating Reasoning from Workflow Control

A key architectural decision is separating **agent reasoning** from
**workflow orchestration**.

Agents are responsible for investigating a specific problem and
returning structured findings. The orchestrator controls the business
process: which agent runs, when it runs, what context it receives, and
how the workflow progresses.

The execution sequence is:

1.  Create and persist a workflow instance.
2.  Execute the Inventory Agent with its permitted tools.
3.  Validate and persist its findings.
4.  Pass the validated inventory findings to the Logistics Agent.
5.  Validate and persist logistics findings.
6.  Apply backend fulfillment rules and prepare a proposal when a
    fulfillment strategy is available.
7.  Persist the proposal, pause for owner approval, and record the
    decision and any subsequent simulated execution.

The workflow engine is persistent and independent of an individual LLM
request. It tracks workflow status, current step, execution results,
failures, cancellation, and approval state.

An approval-enabled workflow persists its state while waiting for the
owner; it does not need to keep an HTTP request alive. Agent execution
runs in the backend process: AI runs interrupted by a server restart are
marked failed rather than automatically resumed.

## 5. Why I Chose Direct Agent Implementation Instead of an Agent Framework

I deliberately implemented the agents and orchestration directly using
the OpenAI SDK and NestJS services rather than introducing an agent
framework.

This decision was based on the needs of the current product:

### A predictable, domain-specific workflow

Space3PL has a clearly defined process: inventory analysis must happen
before logistics evaluation, and backend validation follows both. The
system does not currently need agents to autonomously create tasks,
delegate to other agents, or dynamically design their own workflows.

A controlled orchestrator is a better fit for this predictable business
process.

### Explicit execution control

A custom implementation gives the application direct control over:

-   Agent execution order and permitted tools.
-   Context passed between agents.
-   Tool-call limits and argument validation.
-   Retries, failures, and cancellation.
-   Workflow persistence and state transitions.

This level of control matters in a business system where recommendations
must be explainable, traceable, and validated.

### Less unnecessary abstraction

Agent frameworks can provide useful abstractions for memory, planning,
delegation, agent communication, and complex autonomous execution.
However, those capabilities would add complexity without providing
enough value for the current two-agent workflow.

Using the provider SDK directly keeps the implementation smaller and
easier to understand, debug, and test.

### Native integration with NestJS

Agent tools are implemented as regular backend services and use NestJS
dependency injection and the existing business logic. The orchestrator
can therefore work with the application's services, validation,
persistence, logging, and configuration without introducing another
execution layer.

### Flexibility without framework lock-in

The orchestration layer owns the workflow, while the provider
integration handles communication with the LLM. Keeping these
responsibilities separate makes it easier to change the underlying AI
provider without redesigning the business process.

**The decision is not that agent frameworks are inherently unsuitable.**
If Space3PL evolves to require dynamic agent delegation, complex
parallel collaboration, or more autonomous planning, a framework may
become valuable. For the current requirements, direct implementation
provides a better balance of control, simplicity, and maintainability.

## 6. Backend Authority and Tool Calling

The LLM does not access Prisma or the database directly. It requests
tool execution, and the backend validates and executes the request
through controlled business services.

For example, when the Inventory Agent calls `get_order_inventory`, the
backend retrieves the relevant records and calculates available stock
using:

`available quantity = quantity on hand - reserved quantity`

The backend remains authoritative for inventory quantities, recorded
transfer and shipping costs and durations, and fulfillment rules. The LLM
can interpret and explain the returned information, but it cannot
establish business facts or perform unauthorized mutations. Model
explanations are not independently fact-checked.

The responsibility split is:

-   **AI agents:** reasoning, investigation, and explanations.
-   **Backend services:** business rules, calculations, validation, and
    data access.
-   **Database:** persistent source of truth.
-   **Orchestrator:** execution sequence, workflow state, and lifecycle.

## 7. Reliability, Safety, and Human Control

The architecture includes several safeguards:

-   **Explicit execution modes:** AI is the default mode; deterministic
    execution is an explicit alternative. The selected mode is
    persisted, and AI failures do not silently trigger deterministic
    fallback.
-   **Provider kill switch:** AI workflow availability and external
    provider calls can be controlled independently.
-   **Consent gate:** valid owner consent is required before sending
    business data to the AI provider. The prototype uses a
    single-business model, not tenant isolation.
-   **Data minimization:** only information needed for the task is
    shared through business tools; unnecessary customer personal
    information is excluded. Owner-entered agent instructions are not
    automatically redacted and must not contain secrets or personal data.
-   **Persistent workflow state:** execution progress, results, and
    failures are recorded for monitoring; interrupted AI runs are not
    automatically resumed.
-   **Human approval:** recommendations are not authorization to perform
    sensitive business operations. An owner must approve a proposal
    before simulated reservations and transfers can be executed.
-   **Configurable guidance:** owners can update additional agent
    instructions. New AI workflows snapshot the current instructions;
    built-in rules and validation remain in force.

## 8. Current Scope and Future Direction

**Current scope**

- Inventory and Logistics agents with controlled tool calling and backend
  validation.
- Sequential orchestration, workflow history, and agent execution audit.
- AI-generated recommendations and owner approval or rejection.
- Approved simulated transfers and reservations that update local
  business data.

**Future direction**

- Real-world shipment and external fulfillment integrations.
- Tenant isolation and a production-ready deployment and identity model.
- More resilient execution and recovery for interrupted workflows.

## Architectural Principle

> Space3PL is not a system where AI controls the business workflow. It
> is a controlled business workflow that uses AI as a reasoning
> component.

This keeps AI useful while ensuring that execution, business rules, data
integrity, and operational decisions remain under the application's
control.
