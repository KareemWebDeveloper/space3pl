# Space3PL backend

A NestJS/TypeScript foundation for the order-risk prototype described in
[backend architecture](../docs/backend-architecture.md).

## Current status

- The application has validated configuration, explicit CORS, request validation,
  Swagger documentation, a public process-liveness endpoint, and authenticated
  read-only business endpoints, and AI and deterministic fulfillment workflows.
- Prisma provides an initial SQLite schema and migration for business, agent,
  workflow, approval, action, and activity records. Startup checks the database
  for interrupted AI workflows, so the database must be available and migrated.
  The liveness endpoint itself does not check the database.
- An internal OpenAI adapter, Inventory and Logistics agent paths, read-only
  tools, recommendation validators, and execution auditing are implemented.
  New workflows use the agents by default, but provider calls remain disabled
  until configured and consented to. Opt-in approvals can execute simulated
  transfers and reservations; shipment and event streams are not implemented.
- Local users authenticate with email and password and receive a one-hour bearer
  token. Active owners and operators can read all business data in this
  single-business prototype. Owners alone can create and control workflows;
  owners alone decide approvals. Approval does not replace authorization.
- The public health endpoint and Swagger documentation are not suitable as a
  production security boundary. Restrict documentation and other endpoints as
  appropriate once the deployment and identity model are selected.

Some folders contain `.gitkeep` placeholders for planned domain boundaries;
see `src/` for the modules currently implemented.

Domain controllers, services, and DTOs live in their respective `controllers/`,
`services/`, and `dto/` folders. Modules and other domain-specific files remain
at the domain root; shared infrastructure such as the database is separate.

## Requirements and setup

- Node.js 22.18+ or 24.11+ (see `package.json` for supported ranges).
- npm.

```powershell
npm ci
Copy-Item .env.example .env
# Set AUTH_JWT_SECRET in .env to a unique, random secret before starting the API.
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run start:dev
```

The default server listens on port 3000:

- Health: `GET http://localhost:3000/api/v1/health`
- Swagger: `http://localhost:3000/api/docs`
- OpenAPI JSON: `http://localhost:3000/api/docs-json`

`NODE_ENV` defaults to `development` and `PORT` defaults to `3000`.
`FRONTEND_URL` must be a single HTTP(S) origin without a path or credentials;
it controls CORS. `DATABASE_URL` must be a SQLite `file:` URL. Configuration is
validated at startup. The example database path resolves to `dev.db` at the
project root. Keep `.env`, databases, and secrets out of version control.
`AUTH_JWT_SECRET` must be at least 32 bytes and should be generated from a
cryptographically secure random source, for example
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
Store it privately in `.env`; do not share or commit it. Changing it invalidates
existing tokens.
### AI configuration

Business tool data excludes customer names, email addresses, phone numbers, addresses,
and unnecessary personal information. Owner-entered agent instructions are not
automatically redacted. Tool results include order quantities,
warehouse stock, routes, shipping costs and durations, and business IDs. The
backend uses destination zones to filter shipping options but does not send
the zone or shipping service text to the model. Confirm provider retention
and data-processing terms before connecting or using the agents. `store: false` is
sent to OpenAI, but it does not by itself establish the provider's retention
or data-processing policy.

Owners can configure the Inventory and Logistics agents' additional instructions
using `GET /api/v1/agents` and `PUT /api/v1/agents/:id/instructions`.
Operators can read but cannot change them. Each update requires the current
`version` and records the editor, version, text, and time; stale updates return
409. Existing code-defined instructions are the initial defaults. New AI
workflows snapshot both instructions and versions when created; existing
workflows keep their original snapshot. The text is sent to the AI provider,
stored in the database and retained in instruction revisions and workflow
snapshots; do not enter secrets or personal data. Built-in agent policies,
tool restrictions, output validation, authorization and approvals still apply.
Applying the agent-instructions migration is required before using this feature.

`AI_ENABLED` and the independent `AI_PROVIDER_CALLS_ENABLED` both default to
`false`. Both must be true before a provider request can be sent. Setting
`AI_ENABLED` to `true` requires a private
`OPENAI_API_KEY` and `OPENAI_MODEL`; use a model supporting Chat Completions,
function tools, JSON-object output, and `max_completion_tokens`. Keep the key
in ignored environment configuration. The adapter uses JSON mode and the
backend validates output against its schemas and fresh facts; it does not rely
on the model to enforce the schema.

`AI_PROVIDER` defaults to `openai`, the only currently supported provider.
Before provider calls, an active owner must review `GET /api/v1/ai/consent`
and explicitly grant the listed policy version using
`POST /api/v1/ai/consent` with `{"confirmed":true,"policyVersion":2}`.
Existing version 1 grants must be revoked and consent granted again after
reviewing the expanded data-sharing policy.
An owner may revoke it with `POST /api/v1/ai/consent/revoke`. These endpoints
require an owner bearer token and affect the single-business prototype.
Each grant and revocation records its owner and time; an inactive or demoted
granting owner no longer provides valid consent. The provider checks consent
before every request and retry. Revocation aborts in-flight calls best-effort;
it cannot recall data already sent to the provider. This coordination is
in-process and requires the documented single-instance deployment. The consent
table and its partial unique index require the new migration; apply it only to
an authorized database, and preserve the index in future table rebuilds.

| Setting | Default | Allowed |
| --- | ---: | ---: |
| `AI_REQUEST_TIMEOUT_MS` | 15000 | 100–30000 |
| `AI_EXECUTION_TIMEOUT_MS` | 60000 | 1000–120000 |
| `AI_MAX_MODEL_TURNS` | 4 | 3–8 |
| `AI_MAX_TOOL_CALLS` | 8 | 2–8 |
| `AI_PROVIDER_RETRIES` | 1 | 0–1 per request |

The request timeout cannot exceed the total execution timeout. SDK retries are
disabled; the adapter retries transient connection, timeout, rate-limit, and
server errors within those limits. A timed-out or retried provider request may
still incur charges. Both agents must successfully use their two permitted
tools before returning a validated proposal. Errors are surfaced rather than
falling back to deterministic results. Automated tests use mocked responses.

The internal version 1 agent recommendation contracts accept inventory
allocations only for recorded stock and at most the order quantity. A logistics
strategy must cover a fully allocated order with routes from the selected
alternative warehouses and a matching primary-warehouse shipping option, all
in the order currency. A `null` strategy is rejected when a nonempty order is
fully allocated and matching routes and shipping are recorded; otherwise it is
allowed. Model explanations are not fact-checked. These checks do not prove an
option is optimal, meets a deadline, or remains available. They do not reserve
stock or authorize actions. Model text remains
untrusted. The persisted inventory recommendation is validated against fresh
facts before being handed to logistics. Any future approved action must
revalidate current business conditions.

The audit service derives agent role and order scope from the claimed step,
permits up to eight tool calls per attempt, and stores bounded tool results
without arguments. Results contain business data and remain in the database
until removed by an operator; no automatic retention policy is implemented.
Protect database access and backups accordingly. Attempts record a definition
hash, timestamps, optional token counts, and sanitized failures. Attempt and
tool outcomes add activity events. Attempt and step lifecycle changes are
committed together.
The definition hash detects changes to the code-owned identity, prompts, tool
names and descriptions, and output schema when an attempt's context is checked. It is not
a snapshot of the provider model, runtime limits, tool implementation, or
owner guidance; workflow snapshots separately preserve the guidance and its
version. Older
attempts have no hash.
An in-flight tool read is discarded if cancellation is observed at finalization.
Provider calls are aborted best-effort and late agent results cannot complete a
cancelled workflow. Migrations are not automatically applied to existing
databases; apply them only to an authorized database using the setup command.

## Users and business API

After applying migrations to a **dedicated development database**, create an
owner locally. No default credentials or user are seeded by the business seed. The password must be
12–128 characters; it is stored as a salted scrypt hash. The command fails if
the email already exists and does not reset existing users.

```powershell
$env:USER_EMAIL = "owner@example.com"
$env:USER_ROLE = "OWNER"
$env:USER_PASSWORD = [System.Net.NetworkCredential]::new("", (Read-Host "Password" -AsSecureString)).Password
try { npm run user:create } finally { Remove-Item Env:\USER_PASSWORD }
```

For the two demo owners (`owner@space3pl.com` and `owner2@space3pl.com`),
set `SEED_OWNER_PASSWORD` and `SEED_OWNER2_PASSWORD` to unique 12–128-character
passwords in your ignored local `.env`, then run `npm run prisma:seed:users`.
This separate seeder refuses production and creates only missing users; it
never changes existing users or their passwords. If an account already exists,
its configured seed password will not replace its current password. Do not
commit `.env` or use the demo accounts in shared or production databases.

`USER_ROLE` may also be `OPERATOR`. Environment variables are visible to the
local process and may be accessible to privileged users; use a trusted machine.
Both roles have the same read permissions for now. Never use these instructions
to provision accounts on a shared or production database without an authorized
operational procedure.

Authenticate with `POST /api/v1/auth/login` and JSON
`{"email":"owner@example.com","password":"..."}`. Supply the returned
`accessToken` as `Authorization: Bearer <token>` on:

- `GET /api/v1/orders` and `/api/v1/orders/:id`
- `GET /api/v1/inventory` and `/api/v1/inventory/:id`
- `GET /api/v1/warehouses` and `/api/v1/warehouses/:id`
- `GET /api/v1/products` and `/api/v1/products/:id`
- `GET /api/v1/transfer-routes`
- `GET /api/v1/shipping-options`
- `GET /api/v1/customers` and `/api/v1/customers/:id`
- `GET /api/v1/dashboard` (dashboard summary)

Lists return `{ data, page, limit, total }`, ordered by ID; `page` defaults to 1
and `limit` to 20 (maximum 100). A missing detail returns 404. Order lists
include items; order details also include customer and primary warehouse names,
product details, inventory at the primary warehouse, and workflow summaries.
An item's inventory is `null` when no record exists for that product at the
primary warehouse; it is not assumed to be zero. Inventory IDs refer to
warehouse inventory records, and available quantity is on-hand minus reserved.
See Swagger for field shapes.

The dashboard endpoint returns up to 10 pending approvals, active fulfillment
workflows, and recent orders, plus up to 10 pending orders with detected risks.
Risk reasons currently include insufficient available stock, a missing
primary-warehouse inventory record, and pending orders past their promised
delivery date. Missing inventory is reported as unverified, not zero stock.
The endpoint is a read-only summary; owners can start an analysis with
`POST /api/v1/orders/:orderId/workflows`.

## Fulfillment workflows

All endpoints require a bearer token. Owners may create and control workflows;
owners and operators may read them. This is a single-business permission model,
not tenant isolation.

- `POST /api/v1/orders/:orderId/workflows` creates and starts a fulfillment
  workflow, returning its detail (201). It defaults to AI, so it returns 409 if
  AI or provider calls are disabled or provider consent is absent. Send
  `{"executionMode":"DETERMINISTIC"}` for deterministic analysis. Missing
  orders return 404; an existing active workflow for the order returns 409.
  Existing clients sending no body now request AI. Existing workflows remain
  deterministic after migration. AI workflows default to approval preparation;
  send `{"requireApproval":false}` only for analysis without approval or
  execution. Add `"executeApprovedActions":true` to execute approved actions
  automatically; execution otherwise requires a separate owner request.
  Deterministic mode defaults to analysis only and cannot opt into approval.
- `GET /api/v1/workflows` returns a paginated list.
- `GET /api/v1/workflows/:id` returns the order summary, ordered steps, associated
  agents if present, up to 25 recent events, action summaries, and the most
  recent persisted approval snapshot if one exists.
- `GET /api/v1/workflows/:id/events` returns paginated events, newest first,
  ordered by creation time and ID. Both list endpoints use the business API's
  `page` and `limit` conventions.
- `GET /api/v1/workflows/:id/approval-proposal` is an owner-only, read-only
  preview for a completed AI fulfillment analysis. It returns a versioned
  `PROPOSAL_PREVIEW` with suggested transfers, primary-warehouse reservations,
  route and shipping estimates, and a SHA-256 preview hash. It returns
  `REVIEW_REQUIRED` with a reason when the order is no longer pending, the
  recommendations no longer match current facts, or there is no strategy.
  Other workflow modes and unfinished workflows return 409; a missing workflow
  returns 404. See Swagger for the response fields.
- `POST /api/v1/workflows/:id/start`, `/pause`, `/resume`, and `/cancel` return
  the workflow detail (201); invalid or repeated transitions return 409.
  `start` is also available for a persisted `PENDING` workflow that was not
  started after creation.

Creation commits the workflow, three pending steps, and its creation event
together; the server then starts in-process execution. The stable step keys,
in order, are `INVENTORY_ANALYSIS`, `LOGISTICS_ANALYSIS`, and
`FULFILLMENT_PREPARATION`. Their inputs and outputs are persisted. AI mode
executes the Inventory Agent followed by the Logistics Agent; the latter
receives the validated inventory recommendation. Each agent step output has
`recommendation` and backend-derived `evidence` fields. Evidence includes
stock and shortages or recorded route and shipping costs and durations.
Preparation combines the outputs. Deterministic mode reads the same business
facts without invoking agents. Analysis-only workflows do not change stock.
The proposal preview uses a consistent current-data snapshot and does not create
or persist an approval or review request. Its hash is not an authorization and
the preview may become stale immediately; revalidation will be required before
any future approval or execution. Shipping is a selection, not a shipment.

Analysis-only transitions are `PENDING -> RUNNING -> COMPLETED` or `FAILED`,
`RUNNING -> PAUSED -> RUNNING`, and `RUNNING` or `PAUSED -> CANCELLED`.
Approval-enabled workflows create a persisted proposal and enter `WAITING_FOR_APPROVAL`,
or enter `FAILED` with an `APPROVAL_UNAVAILABLE` event when no fulfillment
strategy is available. No approval or actions are created, and a new investigation
can be started. If the order or recommendations change during proposal validation,
the workflow instead enters `PAUSED` with an `APPROVAL_REVIEW_REQUIRED` event.
An in-flight step that fails after a pause changes `PAUSED -> FAILED`.
Each transition and step start/completion/failure is recorded with its state
change. A partial unique SQLite index prevents two active fulfillment workflows
of this type for the same order, including paused and approval-waiting workflows.

Pause allows the current step to finish but prevents the next step from
starting. Resume preserves completed steps. AI cancellation marks the current
step and attempt cancelled, aborts the provider request best-effort, and
rejects late results. Deterministic cancellation allows an in-flight step to
settle but prevents subsequent steps. Repeated controls do not repeat work.

### Approval decisions

Owners and operators can read `GET /api/v1/approvals` (paginated) and
`GET /api/v1/approvals/:id`. Only owners can submit
`POST /api/v1/approvals/:id/decision` with, for example,
`{"decision":"APPROVED","proposalHash":"<hash from approval>"}` and an optional
`note`. The approval's `proposedActions` contains the complete immutable
proposal snapshot, including estimates. Decisions bind to its hash and current
business facts. Changed facts mark the approval `STALE`, pause the workflow,
and return 409. Rejection cancels the workflow. Cancelling a waiting workflow
cancels its pending approval. Duplicate or mismatched decisions return 409.

An approved workflow executes automatically when the creator requested
`executeApprovedActions`, unless the owner overrides that choice by sending
`"executeApprovedActions":true` or `false` with the approval decision. Approval
is committed before execution; if execution fails or the response is lost,
check the approval and workflow before retrying. An owner may
execute or retry an approved proposal with `POST /api/v1/approvals/:id/execute`.
The server revalidates the exact proposal, stock, order, routes, and shipping,
then atomically transfers and reserves stock, writes actions and events, and
verifies their effects before completing the workflow. A stale proposal enters
review and requires a new investigation. Rejection never executes. If execution
fails after approval, the decision remains recorded; inspect history and retry
through the execution endpoint if appropriate. Repeated execution of a completed
proposal does not repeat its actions.

These are simulated inventory mutations. Successful execution changes the order
from `PENDING` to `INVENTORY_RESERVED` in the same transaction as the actions
and workflow completion. The dashboard's pending-order risk list no longer
includes it. This status does not mean the order shipped: no shipment is created,
and no notification is sent. Existing executions are not changed retroactively.
Route cost is recorded once per
selected route even if multiple products use it. Active reservations from a
previous workflow prevent a second reservation for the same order. Only one
application instance may use the database. Normal workflow resume cannot bypass
approval or start execution. An owner can cancel an approved paused workflow
before execution. Changes to approved facts require a new investigation.
The migration adds a partial unique index on pending approvals; duplicate
existing pending approvals must be resolved before deploying it. Preserve this
index during future table rebuilds.

Execution is **in-process**, not a durable queue. On startup, interrupted AI
workflows are marked failed, including their running attempts and tool calls;
provider calls are not automatically repeated. Inspect the history and create
a new workflow when appropriate. Paused workflows between steps remain paused.
Interrupted deterministic workflows still require manual investigation. A
`PENDING` workflow can be started using the endpoint above. Run **only one
application instance** against the database: startup recovery assumes no other
instance is executing workflows. These APIs are not tenant-isolated.

### Agent integration

The internal agent code is organized as follows:

- `src/agents/inventory/` and `src/agents/logistics/`: each agent's identity,
  role, built-in instructions, permitted tools, and output schema are in its `.agent.ts`
  file; its read-only tool implementations are in its `.functions.ts` file.
- `src/agents/order-agent-registry.ts` registers these definitions by role.
  `src/agents/services/order-agents.service.ts` runs the model/tool loop and validates the inventory
  handoff; `recommendation-contracts.ts` validates outputs against fresh facts.
- `src/tools/services/agent-tools.service.ts` enforces the role allowlist and tool
  arguments before dispatching to those functions. The audit service derives
  agent identity and order scope from the workflow step. Prompt instructions
  and schemas do not replace these server-side checks.

When adding a tool, register its name in `src/tools/agent-tool.types.ts`, add
its definition to the agent, and connect its function in the tool service.
Adding a new agent also requires registering its role and mapping its workflow
step in the audit service; do not bypass the authorization or audit checks.
The demo seed uses the identities in the agent definitions, but does not update
existing agent records.

The internal registry defines inventory and logistics tools scoped to an order
ID supplied by trusted backend code, not by model arguments. Each agent role
has a separate allowlist; tools reject unexpected arguments and explicitly
reject fact sets over 200 rows rather than silently truncating them. They
read order inventory, alternative stock, relevant transfer routes, and shipping
options from the primary warehouse. They do not perform business mutations.
Missing primary inventory remains unknown (`null`); alternative stock and
route results cover recorded stock only, not proof that unlisted stock is zero.

The orchestrator uses the audit wrapper, execution limits, and consent checks
when running the agents. Agents propose actions only; the backend executes
approved simulated inventory actions.

The workflow migration adds a SQLite partial unique index. It does not modify
seeded business data. If existing data already contains duplicate active
`ORDER_FULFILLMENT` workflows for the same order, resolve those records before
deploying the migration. Prisma's schema cannot express this partial index;
preserve it when reviewing future migrations that rebuild the workflow table.

Tokens expire after one hour. Disabling a user or changing their role takes
effect on the next request; there is no refresh, logout, password reset, or user
management API yet. Login is limited to five attempts per IP per minute using
in-memory state; this is not a distributed or persistent rate limit. Protect
public deployments with appropriate TLS, proxy and rate-limiting controls.
The prototype has no tenant isolation: do not use it to serve multiple
businesses or grant access to users who should not see all business data.
Swagger and health remain public and should be restricted as appropriate.

## Commands

Unit tests live in a `test/` folder beside the code they cover; cross-module
and end-to-end tests are in the backend's top-level `test/` folder.

```powershell
npm run build
npm start
npm test
npm run prisma:validate
npm run prisma:migrate
npm run prisma:seed
```

The build uses TypeScript compilation because NestJS uses legacy decorators and
emitted decorator metadata. Prisma 7 uses `prisma.config.ts` for CLI configuration
and the SQLite driver adapter at runtime. The `effect` override addresses a
transitive Prisma CLI advisory; revisit it when updating Prisma.

## Database and demo data

The migration creates products, customers, orders and items, warehouses and
inventory, transfer routes, and shipping options. Amounts are integer cents
with explicit currency; durations are hours. Available stock is
`quantityOnHand - reservedQuantity`. Agents, workflows, steps, tasks, activity,
approvals, actions, reservations, transfers, and notifications have separate
records. The SQLite schema stores statuses as strings; application-level enums
are in `src/common/statuses.ts` and future services must validate all inputs.

Run `npm run prisma:migrate` and `npm run prisma:seed` against a **dedicated
development database**. The seed uses fictional customer details and stable IDs:

| Order | Scenario |
| --- | --- |
| `order-1042` | Requires two headphones; Central has one. East and West have stock. East plus express shipping fits the 24-hour window at seed time; standard or West transfer arrives later. |
| `order-1043` | Speaker unavailable at all three warehouses. |
| `order-1044` | Cable is in stock at Central (a no-shortage control). |
| `order-1045`–`order-1051` | Additional charger, keyboard, headphones, cable, and speaker orders with in-stock and shortage cases. |

Ten orders and their items are seeded along with customers, products, inventory,
routes, and shipping options. Two agent definitions are seeded, but no workflow, approval, or execution records
are fabricated. New orders are timestamped when first seeded with a 24-hour
delivery window; as time passes the options may become late. Costs and durations
are simulated and do not account for business calendars or processing time.
Reseeding creates missing records but **does not reset or overwrite** existing
records, including inventory or order timestamps. Use a fresh, separate database
for a clean scenario. Seeding refuses `NODE_ENV=production`; that guard is not a
substitute for isolating development credentials and databases.

Unique per-workflow action keys and unique action references on business records
support idempotent execution; composite foreign keys bind approvals and task
activity to the same workflow. These constraints do not implement authorization,
approval validation, state transitions, or atomic inventory updates. Future
services must enforce those invariants, bind decisions to exact action parameters,
and verify that action, order, inventory and notification records agree. In
particular, `reservedQuantity` must be maintained atomically alongside reservation
records; the schema does not automatically reconcile them. Important activity
must be persisted with state changes before publication. SSE replay and delivery
guarantees remain undefined.

The initial migration includes SQLite `CHECK` constraints for quantities,
durations, costs, and distinct transfer endpoints. Prisma does not represent
these checks in the schema: review future generated SQLite table-rebuild
migrations to preserve them. Do not edit an applied migration; create a new one.

Jest runs with Node's experimental VM modules option because Prisma uses dynamic
imports. `npm audit --omit=dev` reports no production dependency vulnerabilities
at initialization; the full audit reports moderate advisories in development
dependencies, which should be revisited as their upstream dependencies are updated.
