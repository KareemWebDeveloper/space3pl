# AI-Assisted Development Workflow

I developed Space3PL in phases with the help of AI coding assistants and
repository-specific agent profiles. I defined the product requirements,
reviewed recommendations and trade-offs, made decisions, and iterated on the
results. The assistants helped investigate the codebase, propose plans,
implement changes, review risks, and run tests.

These are **development agents**, separate from the Inventory and Logistics
agents that operate inside the Space3PL product.

## Development workflow

1. **Define the objective:** describe the feature, expected user flow, and
   constraints.
2. **Inspect and plan:** use planning and architectural assistance to compare
   the request with the existing code, identify dependencies and open
   decisions, and break the work into testable phases.
3. **Make decisions:** review the proposed approach, clarify ambiguous behavior,
   and adjust the plan before implementation.
4. **Implement incrementally:** use development assistance for the relevant
   backend, frontend, or cross-cutting changes, keeping API contracts and
   business rules aligned.
5. **Review and verify:** inspect outcomes, run focused tests and builds, and
   follow up on failures or unexpected behavior. See
   [testing and known limitations](testing-and-known-limitations.md).
6. **Iterate:** refine the implementation based on observed behavior, including
   approval handling, agent instructions, and workflow monitoring.

Repository-wide context and engineering rules are captured in
[Copilot instructions](.github/copilot-instructions.md); detailed guidance is
under [docs](docs/). These instructions and plans are context, not proof that
every documented feature is implemented.

## Why these development agents

I created specialized profiles to keep responsibilities clear and provide
task-specific context. The profiles are selectable tools, not an automatic
pipeline: their participation depends on the task.

| Profile | Purpose and reason for using it |
| --- | --- |
| [Planner](.github/agents/planner.agent.md) | Turns requirements into ordered, testable work after inspecting the current implementation; keeps planning separate from editing. |
| [Architect](.github/agents/architect.agent.md) | Evaluates boundaries, data flow, and trade-offs before major changes, without implementing them. |
| [Database Engineer](.github/agents/dbEngineer.agent.md) | Reviews schemas, migrations, constraints, and transaction risks without modifying the database. |
| [Backend Developer](.github/agents/backendDeveloper.agent.md) | Focuses on APIs, business rules, authorization, persistence, and agent orchestration. |
| [Frontend Developer](.github/agents/frontendDeveloper.agent.md) | Focuses on UI, API integration, responsive behavior, and application state. |
| [Developer](.github/agents/developer.agent.md) | Handles focused implementation tasks with appropriate tests and documentation. |
| [Tester](.github/agents/tester.agent.md) | Adds focused regression coverage and reports test outcomes and gaps. |
| [Reviewer](.github/agents/reviewer.agent.md) | Looks for actionable bugs, regressions, and missing tests without editing files. |

This separation is intended to make decisions, implementation, and validation
easier to inspect; AI-generated output still requires verification.

## Examples of phase plans

The following are concise summaries of actual AI-assisted planning responses,
not verbatim transcripts. They describe the decisions and scope **at the time
of each phase**; later phases changed some behavior. They illustrate the
planning and architecture work supported by the profiles above, but are not
attributed to a specific profile where the retained history does not establish
which one produced the response.

### Phase example 1: Frontend foundation

**Planning context:** The frontend was a workspace foundation, and the backend
then exposed authenticated, read-only business APIs. Workflow execution and
approval endpoints were not yet available.

**Plan summary:**

1. Build login and session handling around the existing authentication API.
2. Add a responsive workspace shell and shared UI states.
3. Implement paginated orders, order details, and inventory against real APIs.
4. Show unavailable dashboard metrics honestly rather than inventing data.
5. Validate authentication, loading and error states, pagination, and browser
   journeys; add richer workflow features when the APIs exist.

**Outcome:** The application later gained workflow and approval APIs and a
richer dashboard. The current [frontend README](frontend/README.md) describes
the implemented behavior; the plan's early limitations are historical.

### Phase example 2: AI agent architecture

**Planning context:** The workflow engine could execute deterministic steps,
but the Inventory and Logistics agents were not yet connected to it.

**Architecture response, summarized:**

1. Keep workflow orchestration in the backend and run Inventory before
   Logistics, passing validated, persisted inventory findings between them.
2. Give each agent a small allowlist of read-only, order-scoped tools.
3. Validate model recommendations against backend facts; never allow the model
   to write directly to the database.
4. Record attempts and tool calls, bound provider execution, and handle
   cancellation and failures explicitly.
5. Introduce the integration incrementally, with mocked tests and a clear
   provider data-sharing decision.

The initial proposal retained deterministic mode by default and deferred
approvals. These were planning decisions for that stage, not a description of
the current product. See the [product architecture overview](space3pl-product-architecture.md)
and [backend README](backend/README.md) for the current design.

### Phase example 3: Connecting AI workflows

**Planning context:** The provider, tools, and parts of the agent loop existed,
but workflow-level AI execution was still incomplete. After reviewing the
initial plan, I chose AI as the default for new workflows, with deterministic
mode available explicitly.

**Implementation plan, summarized:**

1. Persist the workflow execution mode and retain deterministic mode for
   existing workflows and explicit requests.
2. Store bounded, sanitized tool results and derive evidence from backend data.
3. Connect Inventory and Logistics in sequence and persist their handoff.
4. Handle pause, cancellation, provider failures, and interrupted runs.
5. Test the workflow using mocked model responses and document configuration,
   consent, migration, and compatibility requirements.

**Outcome and later change:** The phase produced read-only recommendations;
approval and simulated execution were added later. Current behavior and
verification are described in the [backend README](backend/README.md) and
[workflow integration tests](backend/test/workflows.e2e-spec.ts).

## Verification and limitations

AI assistance accelerated planning and implementation, but it does not replace
engineering judgment or testing. I used follow-up requests to correct
unexpected behavior, including workflows completing before approval. Test
results and remaining gaps are recorded separately in
[testing and known limitations](testing-and-known-limitations.md).
