# Space3PL

Space3PL is an operations prototype for investigating orders at risk from
inventory shortages. Inventory and Logistics agents propose actions for an
owner to review; approved actions are simulated.

- [Backend documentation](backend/README.md)
- [Frontend documentation](frontend/README.md)

## Requirements

- Node.js `^22.18.0` or `^24.11.0`, and npm.
- A local SQLite database. Prisma creates it when migrations are applied.
- An OpenAI API key and a compatible model only if you want to run AI workflows.

The commands below use PowerShell. Run database migrations and seeds only
against a dedicated development database, never a shared or production database.

## Run locally

Open a terminal in the repository root. Start the backend and frontend in
separate terminals and leave both running while using the app.

### 1. Set up the backend

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

In `backend/.env`, set `AUTH_JWT_SECRET` to a unique random value of at least
32 bytes. For example, generate one locally with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

To create the two demo owner accounts, also set unique value for
`SEED_OWNER_PASSWORD` in `.env`, between 12
and 128 characters. Then run:

```powershell
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
npm run prisma:seed:users
npm run start:dev
```

Sign in as `owner@space3pl.com` with the corresponding
password you configured. The user seed does not change existing accounts or
their passwords. The business seed does not reset existing data.

The API runs at `http://localhost:3000`, with health at
`http://localhost:3000/api/v1/health` and Swagger at
`http://localhost:3000/api/docs`.

### 2. Start the frontend


```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:5173` and sign in with a provisioned backend user.
Keep the frontend origin consistent with the backend's `FRONTEND_URL`. To stop
either development server, press `Ctrl+C` in its terminal.

### 3. Try the AI workflow

The dashboard and seeded data work without an OpenAI key, but AI workflows
started from the app require provider configuration and consent. To try them:

1. In `backend/.env`, set `AI_ENABLED=true`,
   `AI_PROVIDER_CALLS_ENABLED=true`, and provide your own `OPENAI_API_KEY` and
   compatible `OPENAI_MODEL`. Restart the backend after changing the file.
2. Sign in as an owner. In AI Workforce, open **AI configuration**, review the
   provider data-sharing information, and grant consent.
3. On the dashboard, choose an at-risk order and select **Run AI analysis**.
   Review its results and any proposed actions under pending approvals.
4. Approve or reject the proposal. Approving alone leaves it awaiting
   execution; approving and executing applies simulated actions, not a shipment.

Provider calls may incur charges. If AI is disabled, you can still browse the
application and seeded data; the API also supports deterministic workflows.

## Environment variables

Copy the example files only on initial setup; preserve any existing local
configuration. Never commit or share real secrets, passwords, or databases.

### Backend (`backend/.env`)

| Key | Example/default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | Environment: `development`, `test`, or `production`. |
| `PORT` | `3000` | API listening port. |
| `FRONTEND_URL` | `http://localhost:5173` | Allowed frontend origin for CORS; no path or trailing slash. |
| `DATABASE_URL` | `file:./dev.db` | SQLite file URL; the example resolves to `backend/dev.db`. |
| `AUTH_JWT_SECRET` | No default | Private random signing secret, at least 32 bytes. |
| `SEED_OWNER_PASSWORD` | No default | Password for the first demo owner; required by the user seed. |
| `SEED_OWNER2_PASSWORD` | No default | Password for the second demo owner; required by the user seed. |
| `AI_ENABLED` | `false` | Enables AI configuration; requires `OPENAI_API_KEY` and `OPENAI_MODEL` when `true`. |
| `AI_PROVIDER` | `openai` | AI provider; `openai` is currently the only supported value. |
| `AI_PROVIDER_CALLS_ENABLED` | `false` | Independently permits provider calls when `true`. |
| `OPENAI_API_KEY` | No default | Private OpenAI API key, required when AI is enabled. |
| `OPENAI_MODEL` | No default | Compatible model identifier, required when AI is enabled. |
| `AI_REQUEST_TIMEOUT_MS` | `15000` | Timeout per provider request. |
| `AI_EXECUTION_TIMEOUT_MS` | `60000` | Total AI execution timeout; must not be less than the request timeout. |
| `AI_MAX_MODEL_TURNS` | `4` | Maximum model turns per agent execution. |
| `AI_MAX_TOOL_CALLS` | `8` | Maximum tool calls per agent execution. |
| `AI_PROVIDER_RETRIES` | `1` | Maximum retries per provider request. |

For AI workflows, set both AI flags to `true`, configure the key and a model
supporting Chat Completions, function tools, JSON-object output, and
`max_completion_tokens`. An owner must also review and grant provider-sharing
consent in the app. Instructions and business data are sent to the provider;
do not include secrets or personal data in agent instructions. See the
[AI configuration guide](backend/README.md#ai-configuration) for limits,
data-sharing details, and consent requirements. AI workflows initiated in the
app need this configuration; deterministic workflows can be requested via
the API without provider calls.

Alternatively, `npm run user:create` provisions one user using `USER_EMAIL`,
`USER_PASSWORD` (12–128 characters), and optional `USER_ROLE` (`OWNER` or
`OPERATOR`, default `OWNER`). See the
[backend user instructions](backend/README.md#users-and-business-api).

### Frontend (`frontend/.env.local`)

Create `frontend/.env.local` with this variable:

```env
VITE_API_BASE_URL=http://localhost:3000
```

Leave it empty only when the frontend origin forwards `/api/v1` to the backend.
