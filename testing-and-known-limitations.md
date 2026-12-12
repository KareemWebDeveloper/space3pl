# Testing Evidence and Known Limitations

This document records the checks run on the prototype and links to the
corresponding tests. Setup instructions are in the [README](README.md).

## Test results

Results below were obtained on December 12, 2026, using the existing local
dependencies and Chromium. They are a snapshot, not a guarantee of future runs.

| Check | Result | Command and directory |
| --- | --- | --- |
| Backend automated tests | 159 passed, 8 suites | `npm test` in `backend`, with AI flags disabled as shown below |
| Frontend unit and component tests | 66 passed, 14 files | `npm test` in `frontend` |
| Backend build | Passed | `npm run build` in `backend` |
| Frontend type-check and build | Passed | `npm run build` in `frontend` |
| Playwright browser tests | 4 passed, 1 failed | `npm run test:e2e` in `frontend` |


## What the tests cover

- **Authentication and business data:** invalid credentials, token and role
  checks, inventory calculations, and dashboard risks in
  [business.e2e-spec.ts](backend/test/business.e2e-spec.ts).
- **Workflows and approvals:** agent instruction snapshots, owner review,
  approval and rejection, stale proposals, concurrent requests, and rollback
  of simulated actions in
  [workflows.e2e-spec.ts](backend/test/workflows.e2e-spec.ts).
- **Agent safeguards:** tool permissions, validation, auditing, cancellation,
  and execution limits in
  [agent-execution-audit.e2e-spec.ts](backend/test/agent-execution-audit.e2e-spec.ts)
  and [recommendation-contracts.spec.ts](backend/src/agents/test/recommendation-contracts.spec.ts).
- **Frontend behavior:** conditional polling and error states in
  [WorkforceView.spec.ts](frontend/src/app/pages/workflows/views/test/WorkforceView.spec.ts),
  proposal review and execution in
  [WorkflowView.spec.ts](frontend/src/app/pages/workflows/views/test/WorkflowView.spec.ts),
  and instruction editing in
  [AgentConfiguration.spec.ts](frontend/src/app/pages/workflows/components/test/AgentConfiguration.spec.ts).
- **Browser journeys:** responsive workforce, dashboard, login, and navigation
  scenarios in [workspace.spec.ts](frontend/test/e2e/workspace.spec.ts).

Automated AI responses and browser API interactions are mocked. These results
do not establish that a live provider call, real logistics integration, or
production deployment has been tested.

## Known limitations

- **Prototype scope:** transfers and stock reservations update local data as
  simulated operations; the system does not create real shipments.
- **AI configuration:** provider calls require an API key, compatible model,
  enabled backend flags, and owner consent. They may incur charges; model
  explanations are not independently fact-checked.
- **Business estimates:** costs and durations come from recorded options and
  are not guaranteed quotes or delivery dates.
- **Recovery and deployment:** AI execution runs in the backend process;
  interrupted AI runs are marked failed on restart rather than automatically
  resumed. The prototype is single-business and does not provide tenant
  isolation or a production-ready deployment model.
- **Data sharing:** business tool data is minimized, but owner-entered agent
  instructions are not automatically redacted and must not include secrets or
  personal data. Review the
  [AI configuration guide](backend/README.md#ai-configuration) before use.
- **Frontend refresh:** the workforce page polls every 20 seconds only while
  a workflow in its visible summary or current history page is running. Use
  Refresh to check for other new activity.
