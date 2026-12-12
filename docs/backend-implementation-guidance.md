# Space3PL backend instructions

## Context and scope

- Read [backend-architecture.md](backend-architecture.md) for the product scenario, API outline, and detailed blueprint. This file translates it into implementation guidance; consult the code and [backend README](../backend/README.md) for what is actually implemented.
- Build a reliable prototype for one end-to-end order-risk workflow, not a general ERP or an autonomous chatbot. Prioritize a working path from investigation through approval, simulated execution, verification, and persisted history.
- The Inventory Agent investigates shortages; the Logistics Agent uses those findings to assess fulfillment. A central orchestrator coordinates them. Customer Support is a later enhancement; an approved notification can be sent by a deterministic business service without a third agent.
- Follow established decisions below. Recommendations and open decisions are not implemented or settled choices; do not silently turn them into requirements or introduce extra infrastructure.

## Planned stack

| Purpose | Planned technology |
| --- | --- |
| Runtime and language | Node.js and TypeScript |
| Application and dependency injection | NestJS |
| Persistence and migrations | Prisma and SQLite for the single-instance prototype |
| AI provider and integration | OpenAI API and the official OpenAI Node SDK, behind a shared service |
| Request validation | class-validator and class-transformer |
| API and documentation | Versioned REST and NestJS Swagger/OpenAPI |
| Live updates | Server-Sent Events (SSE), after the core workflow |
| Configuration | @nestjs/config with startup validation |
| Tests | Jest, including unit and integration tests |

Use compatible, supported dependency versions; consult `package.json` and the lockfile for the installed stack. Add other dependencies only as required by the chosen implementation. Choose and document authentication libraries after deciding the identity mechanism; do not add an agent framework, queue, Redis, or a separate database server merely for the prototype. PostgreSQL is a later option if concurrency or deployment needs justify migration.

## Target structure

Treat this as a logical layout relative to `backend/`, not a mandate to create every file. Keep related implementation and tests together, combine small modules when useful, and add abstractions only when they have real callers.

```text
prisma/
  schema.prisma, migrations/, seed.ts
src/
  main.ts, app.module.ts
  config/                 # validated configuration
  database/               # Prisma service and module
  common/                 # genuinely shared types, errors, and utilities
  auth/                   # identity, guards, and authorization policy
  ai/                     # shared OpenAI adapter, output schemas, prompts
  agents/                 # agent contracts and specialized agents
  tools/                  # validated, permission-controlled tool registry
  workflows/              # API, orchestrator, state and workflow definitions
  approvals/              # approval lifecycle and decisions
  activity/               # persisted activity and history
  events/                 # SSE transport, if implemented
  business/               # resource modules: orders, inventory, warehouses, products,
                          # customers, transfer routes, and shipping options
  health/
test/                     # cross-module integration and end-to-end tests
.env.example, package.json, tsconfig.json, README.md
```

Keep each domain's controllers in `controllers/`, services in `services/`, and
DTOs in `dto/`; leave modules and other domain-specific files at the domain
root. Shared infrastructure such as the database can retain its own layout.
Each business resource has its own NestJS module, controller, service, and DTOs;
common pagination DTOs and decorators are shared. Keep controllers thin:
validate transport input and delegate to application services. The orchestrator
owns workflow lifecycle; agents provide analysis through typed contracts and
cannot directly change workflow state. Tools adapt approved capabilities to
deterministic business services; business services own business invariants and
persistence. Keep Prisma and OpenAI details behind their respective services
rather than spreading vendor calls throughout the domains. Avoid circular
NestJS module dependencies and unnecessary generic base classes.

## Workflow, approvals, and reliability

- Model workflow status and current step separately, define legal transitions centrally, and persist steps, structured results, approval decisions, and activity. Use application-level enums for persisted SQLite string statuses and validate values at boundaries.
- Pass the persisted Inventory Agent result to the Logistics Agent. Treat AI recommendations as untrusted proposals, never as proof that an operation was authorized or executed.
- Persist an approval request and the resumable workflow state before waiting. On approval, atomically validate and record the pending decision and advance the workflow; do not hold a database transaction across model calls, external calls, or human waits. Rejection must not execute the proposed actions.
- The server determines which operations require approval. Bind each decision to the exact proposed actions and parameters; reject stale, changed, or already-decided requests. Additional owner instructions need an explicitly designed revision/reapproval flow before they can change an approved proposal.
- Enforce approval and authorization at the execution boundary, not just in prompts or controllers. Give agents only the tools they need; a write-capable tool must not allow an agent to bypass approval. Prepare notifications separately from sending them.
- Make simulated business mutations idempotent using durable per-action keys and database uniqueness/atomicity. Repeated decisions, retries, or concurrent requests must not create duplicate transfers or notifications. Preserve completed steps, record failures, and make interrupted workflows visible; define a safe manual resume path if automatic recovery is not built.
- For future external integrations, use provider-supported idempotency and reconciliation; do not claim unconditional exactly-once effects across systems. Revalidate relevant business preconditions before executing an approved action and require a new decision if the action materially changes.
- Store important events with state changes before publishing. Database persistence followed by SSE publication alone does not guarantee delivery or replay after a crash. Define reconnect, event ordering, replay, and delivery guarantees before promising them; use persisted history as the source of truth.

## AI and tools

- Use a shared AI service rather than constructing clients in agents. Keep prompts, tool definitions, input schemas, and structured result schemas explicit and versionable.
- Validate model output and tool arguments at runtime; TypeScript types alone do not validate external data. Reject unknown tools and unauthorized calls, and surface malformed output or provider errors rather than fabricating successful results.
- Treat user text, retrieved records, tool outputs, and model output as untrusted. Do not let them override system policies or select arbitrary database queries, network calls, or privileged operations. Never expose secrets in prompts, responses, logs, or events.
- Bound tool-call iterations, timeouts, retries, and total execution duration through validated configuration. Retry only when safe, record relevant failures, and keep model calls outside database transactions. Use mocked model responses in automated tests.

## Security and API design

- Authentication and authorization are required for the initial prototype, not deferred enhancements. Protect agent management, workflow creation and control, approval decisions, business data and mutations, history, and event streams when implemented; check permissions server-side for each resource and action. Approval is a separate business decision, not a substitute for user authorization.
- The business and workflow APIs use locally provisioned users, password hashes, bearer tokens, and a global guard. Owners and operators have read access in a single-business deployment; only owners can create and control workflows. Do not invent credentials or expose a public unauthenticated bypass. Extend the permission model before adding sensitive business mutations, approvals, or multi-tenant access.
- Authenticate and authorize SSE connections as well as REST. Select a credential transport compatible with the intended client; avoid secrets in URLs and logs. Apply least privilege, validate all inputs, use explicit CORS configuration, and keep secrets in environment configuration rather than source control.
- Version endpoints under `/api/v1`; preserve the blueprint's REST resource conventions and document request/response and error shapes with OpenAPI. Use DTO validation, clear error responses, and appropriate not-found, conflict, authentication, and authorization errors.
- Never return sensitive credentials, raw secrets, or unnecessary customer data in API responses, logs, agent context, or persisted activity. Log useful workflow, step, and action identifiers without exposing sensitive payloads.

## Data, configuration, and testing

- Use Prisma migrations and reproducible seed data for the shortage scenario. SQLite is the local prototype database; keep transactions short and avoid database-specific JSON query assumptions. Prisma CLI configuration is in `prisma.config.ts`; `DATABASE_URL="file:./dev.db"` refers to the project-root database when commands run from the project root.
- AI and deterministic fulfillment workflows and their in-process recovery limitations are documented in the [backend README](../backend/README.md). Their active-workflow partial unique index and the agent-attempt running index are not represented in Prisma schema; preserve them in future table-rebuild migrations.
- AI fulfillment workflows default to persisting approval proposals and decisions; an explicit API option retains analysis-only behavior. Explicitly enabled automatic execution, or a separate owner execution request, runs approved simulated transfers and reservations atomically after revalidation and marks the order `INVENTORY_RESERVED`, not shipped. Failed or stale execution remains visible and normal workflow resume cannot bypass approval. Preserve the partial unique pending-approval index in future migrations that rebuild approvals.
- New fulfillment workflows default to AI; explicit deterministic mode remains available. Provider calls are disabled by default and require owner consent. The orchestrator couples attempt and step changes, propagates cancellation, records bounded tool results, and marks interrupted AI runs failed at startup. This recovery assumes a single application instance. Confirm provider data-sharing and retention requirements before real calls.
- Version 1 inventory and logistics recommendation schemas and fact-checking validators are used by the internal agent paths. They constrain allocations to recorded stock and order quantities, and a non-null logistics strategy to complete allocations and matching routes, shipping, and currency. A null strategy is rejected if a nonempty order is fully allocated and matching routes and shipping are recorded. Explanations are not fact-checked. These checks do not establish optimality or deadline feasibility, reserve stock, authorize action, or replace revalidation of fresh data.
- Validate required configuration at startup; document settings in `.env.example` with no real secrets. Configure the OpenAI model rather than hard-coding it. Do not commit the local database, generated secrets, or credentials.
- Use strict, clear TypeScript, dependency injection, typed interfaces, and runtime validation at trust boundaries. Follow existing project conventions once code exists; avoid `any`, silent catches, broad success-shaped fallbacks, and speculative abstractions.
- Test state transitions, permissions, tool validation, structured outputs, and deterministic business logic. Cover the full workflow with mocked AI: shortage, handoff, persisted approval, authorized approval, execution, verification, and final history.
- Include rejection, unauthorized access, duplicate and concurrent approval/action requests, failure and retry, and restart/resumption cases. Assert business records and audit history, not just HTTP status codes. Keep tests independent of real API keys and external services.

## Open design decisions

Confirm permissions for sensitive actions and any tenant isolation; exact handling of additional owner instructions and reapproval; cancellation and stale approvals during execution; recovery triggers and concurrent execution ownership; and SSE reconnect/replay guarantees. Prefer the smallest design that preserves the safety invariants above. Do not represent these recommendations as implemented features.
