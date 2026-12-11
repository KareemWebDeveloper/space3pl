# Space3PL backend

A NestJS/TypeScript foundation for the order-risk prototype described in
[backend architecture](../docs/backend-architecture.md).

## Current status

- The application has validated configuration, explicit CORS, request validation,
  Swagger documentation, a public process-liveness endpoint, and authenticated
  read-only business endpoints.
- Prisma provides an initial SQLite schema and migration for business, agent,
  workflow, approval, action, and activity records. The Prisma service connects
  lazily; liveness does not check the database.
- The OpenAI SDK is installed, but no AI calls, agents, tools, business operations,
  workflow execution, approval handling, or event streams are implemented.
- Local users authenticate with email and password and receive a one-hour bearer
  token. Active owners and operators can read all business data in this
  single-business prototype. Workflow and approval endpoints are not implemented;
  approval does not replace authorization.
- The public health endpoint and Swagger documentation are not suitable as a
  production security boundary. Restrict documentation and other endpoints as
  appropriate once the deployment and identity model are selected.

Folders with `.gitkeep` reserve the domain boundaries in the blueprint; they
contain no functional modules yet.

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
`OPENAI_API_KEY` and `OPENAI_MODEL` are placeholders and are not used or
validated until the AI integration is implemented.

## Users and business API

After applying migrations to a **dedicated development database**, create an
owner locally. No default credentials or user are seeded. The password must be
12–128 characters; it is stored as a salted scrypt hash. The command fails if
the email already exists and does not reset existing users.

```powershell
$env:USER_EMAIL = "owner@example.com"
$env:USER_ROLE = "OWNER"
$env:USER_PASSWORD = [System.Net.NetworkCredential]::new("", (Read-Host "Password" -AsSecureString)).Password
try { npm run user:create } finally { Remove-Item Env:\USER_PASSWORD }
```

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

Lists return `{ data, page, limit, total }`, ordered by ID; `page` defaults to 1
and `limit` to 20 (maximum 100). A missing detail returns 404. Order responses
include items; inventory IDs refer to warehouse inventory records and responses
include `availableQuantity`. See Swagger for field shapes.

Tokens expire after one hour. Disabling a user or changing their role takes
effect on the next request; there is no refresh, logout, password reset, or user
management API yet. Login is limited to five attempts per IP per minute using
in-memory state; this is not a distributed or persistent rate limit. Protect
public deployments with appropriate TLS, proxy and rate-limiting controls.
The prototype has no tenant isolation: do not use it to serve multiple
businesses or grant access to users who should not see all business data.
Swagger and health remain public and should be restricted as appropriate.

## Commands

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
