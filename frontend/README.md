# Space3PL Frontend

Vue 3, TypeScript, and Vite frontend for the Space3PL operations platform.

## Getting started

Install dependencies with `npm install`, optionally copy `.env.example` to `.env.local`, then start the app with:

```sh
npm run dev
```

Set `VITE_API_BASE_URL=http://localhost:3000` in `.env.local` for the default
local backend. Leave it empty only when the frontend origin forwards `/api/v1`
to the backend. The backend's `FRONTEND_URL` must match the browser's frontend
origin for CORS.

Sign in with a locally provisioned backend user. The access token is stored in
the tab's session storage so it survives refreshes; signing out or an expired
session clears it. Browser session restoration can retain tab storage. The token
is accessible to JavaScript on the frontend origin, so protect against XSS and
use a trusted device. The backend currently has no logout endpoint, so signing
out does not revoke an already issued token.

The dashboard, orders, order details, inventory, warehouses, products, and
customers use the backend API. Table filters apply to the current page; lookup
names may fall back to IDs. The dashboard summarizes pending approvals, active
workflows, recent orders, and detected stock or overdue-delivery risks.
The AI workforce page describes the Inventory and Logistics agent roles, shows
the dashboard's up-to-10 active workflows and pending approvals, and provides
paginated workflow history. Owners can edit each agent's predefined instructions;
operators can read them. Saved instructions apply only to new workflows and do
not override built-in safety rules or approval requirements. They are sent to
the AI provider when the agent runs, so do not include secrets or personal data.
Agent cards describe capabilities, not live status.
The expanded provider-sharing policy requires existing version 1 consent to be
revoked and the new policy reviewed and granted before further AI calls.
While a workflow in the dashboard summary or current history page is running,
the workforce page refreshes both collections every 20 seconds. Otherwise,
use Refresh to check for new activity.
AI runs initiated from the dashboard or an order request an approval proposal. Owners can
review the persisted proposal and approve or reject it; decisions are bound to
the server-provided proposal hash and revalidated by the backend. Owners may
approve only or approve and immediately execute simulated actions. Completed AI
workflows also offer a read-only proposal preview. Previewing alone does not
create an approval. Execution requires an explicit owner choice, and the backend
revalidates the proposal before applying simulated actions. If approval or
execution returns an error, refresh the workflow before retrying.
After successful execution, the order is marked `INVENTORY_RESERVED` and
leaves the pending orders-at-risk list; it has not necessarily shipped.
Approved proposals awaiting execution appear as dashboard notices linking to
their full details and execution action on the workflow page.

On the dashboard, owners can select multiple eligible at-risk orders and start
their investigations in the background. Each order is checked for active and
previous workflows; previous runs require confirmation and launch errors are
reported individually during the current app session. Check workflow history before retrying an uncertain
launch. Submissions continue if navigating within the app, but closing or
reloading the tab before all submissions finish can interrupt the batch.
Signing out or changing sessions also stops further submissions.
Execution itself runs in the backend process; interrupted AI runs are marked
failed on server restart rather than automatically resumed. The workflow detail
page displays the latest saved approval snapshot and allows owners to decide
and request execution. Proposal costs and durations are
sums of recorded options, not a quote or a guaranteed arrival time.

Starting an AI workflow checks prior runs and active provider consent; prior
runs require confirmation and missing consent opens a review dialog. Consent
can be revoked from AI configuration. The workflow detail view polls while
execution is active. Operators can read workflow details, but the backend
restricts workflow creation and approval decisions to owners.

AI requires backend configuration and active provider consent; see the
[backend README](../backend/README.md#ai-configuration). Recommendations are
proposals, not stock reservations or executed actions; recorded costs and
durations do not guarantee a delivery date.

Page modules live under `src/app/pages/`; shared UI components live under
`src/common/components/`. List pages use `<Feature>List.vue`, and detail pages
use `<Feature>View.vue`.

## Checks

Unit and component tests live in `test/` folders beside the code they cover;
Playwright tests live in `test/e2e/`.

```sh
npm run build
npm test
npm run test:e2e
```

See [frontend architecture](../docs/frontend-architecture.md) for the architecture and product requirements. Repository-level Copilot guidance is in [copilot-instructions.md](../.github/copilot-instructions.md).
