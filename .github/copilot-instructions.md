# Space3PL repository instructions

Space3PL is an AI-powered operations platform for e-commerce businesses. Its
prototype focuses on an order at risk from an inventory shortage: Inventory and
Logistics agents investigate, a human reviews sensitive actions, and the system
executes approved simulated operations and records their history.

## Repository

- `backend/`: NestJS and TypeScript API, Prisma with SQLite, Jest, and an
  intended OpenAI integration. See [backend README](../backend/README.md).
- `frontend/`: Vue 3, TypeScript, Vite, Vue Router, Pinia, Axios, Tailwind,
  Vitest, and Playwright. See [frontend README](../frontend/README.md).
- `docs/`: detailed architecture and implementation guidance. Read
  [backend architecture](../docs/backend-architecture.md) and
  [backend implementation guidance](../docs/backend-implementation-guidance.md)
  for backend work, or [frontend architecture](../docs/frontend-architecture.md)
  and [frontend implementation guidance](../docs/frontend-implementation-guidance.md)
  for frontend work.
- `.github/agents/`: selectable development workflow agents. These are Copilot
  profiles, distinct from the product's planned AI agents.

Architecture documents describe the target, not proof of implementation.
Inspect the code and app READMEs before relying on a feature, API, or status.
The backend has local authentication and read-only business endpoints, plus
configuration, health, Swagger, and an initial database schema; workflows,
AI execution, and business mutations are not implemented. The frontend is a
workspace foundation, not a completed operational dashboard.

## Engineering principles

- Make focused changes, follow existing patterns, and avoid speculative layers
  or dependencies. Update relevant documentation when behavior changes.
- Keep TypeScript strict and validate external input and AI output at runtime.
  Surface errors rather than silently reporting success.
- Preserve the backend's authorization, approval, audit, and idempotency
  requirements. Treat AI output as untrusted advice; sensitive business actions
  require server-side authorization and approval enforcement.
- Keep frontend API calls in services, match the real backend contract, and
  handle loading, empty, and error states. The backend is the security boundary.
- Never commit secrets, local databases, or generated credentials.
- Add focused tests for changed behavior and run the smallest relevant checks.

## Commands

Run commands in the relevant app directory, not the repository root.

| Area | Build | Tests |
| --- | --- | --- |
| Backend | `npm run build` | `npm test` |
| Frontend | `npm run build` | `npm test`; `npm run test:e2e` for browser journeys |

Use the app READMEs for setup, environment requirements, database commands, and
any prerequisites. Do not run migrations or seeds against shared or production
databases.
