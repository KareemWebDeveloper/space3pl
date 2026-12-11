# Space3PL — Frontend Architecture & Project Context

## 1. Project Overview

Space3PL is an AI-powered workforce management platform that helps e-commerce business owners monitor operations and automate business workflows using specialized AI agents.

The frontend allows users to:

- Monitor business operations through a dashboard.
- Manage orders and inventory.
- Monitor AI agents and their executions.
- Track automated workflows.
- Review AI-generated recommendations.
- Approve or reject sensitive operations.
- Monitor workflow history and activity logs.

The goal is to build a clean, maintainable SaaS frontend without unnecessary architectural complexity.

---

## 2. Technology Stack

| Technology | Responsibility |
|---|---|
| Vue 3 | UI framework |
| TypeScript | Static typing |
| Composition API | Component logic |
| Vite | Development and build tooling |
| Vue Router | Application routing |
| Pinia | Shared application state |
| Tailwind CSS | Styling |
| Axios | API communication |
| Lucide Icons | Icons |
| Vitest | Unit testing |
| Vue Test Utils | Component testing |
| Playwright | E2E testing |

### General Rules

- Use Vue 3 Composition API with `<script setup lang="ts">`.
- Enable TypeScript strict mode.
- Use feature-based folder organization.
- Keep components focused and reusable.
- Keep API requests inside service files.
- Use Pinia only when state needs to be shared.
- Use local component state for simple UI interactions.
- Avoid unnecessary abstractions and dependencies.
- Prefer straightforward solutions over complex patterns.

---

## 3. Architecture Approach

Use a simple feature-based architecture.

Organize the application around its main business modules instead of putting all components, services, and types into global folders.

The architecture consists of:

1. `app`: Application initialization, routing, and layouts.
2. `features`: Business modules and their functionality.
3. `components`: Shared reusable UI components.
4. `services`: Shared infrastructure such as API configuration.
5. `stores`: Global application state.
6. `types`: Common TypeScript types.

### Main Principles

- Each feature owns its components, services, and types.
- Shared components must not depend on specific business features.
- Components should not make direct API requests.
- Services should handle backend communication.
- Pinia stores should only contain genuinely shared state.
- Avoid unnecessary layers between components and services.
- Avoid circular dependencies between features.

---

## 4. Recommended Project Structure

```text
src/
│
├── app/
│   ├── App.vue
│   ├── main.ts
│   │
│   ├── router/
│   │   ├── index.ts
│   │   └── guards.ts
│   │
│   └── layouts/
│       ├── AppLayout.vue
│       ├── AuthLayout.vue
│       └── components/
│           ├── AppSidebar.vue
│           ├── AppHeader.vue
│           └── AppNavigation.vue
│
├── assets/
│   ├── images/
│   └── styles/
│       ├── main.css
│       └── tokens.css
│
├── components/
│   ├── ui/
│   │   ├── AppButton.vue
│   │   ├── AppInput.vue
│   │   ├── AppModal.vue
│   │   ├── AppSelect.vue
│   │   ├── AppBadge.vue
│   │   ├── AppDropdown.vue
│   │   ├── AppTable.vue
│   │   ├── AppPagination.vue
│   │   ├── AppSkeleton.vue
│   │   ├── AppEmptyState.vue
│   │   └── AppErrorState.vue
│   │
│   └── shared/
│       ├── MetricCard.vue
│       ├── StatusBadge.vue
│       ├── Timeline.vue
│       └── ConfirmDialog.vue
│
├── features/
│   │
│   ├── auth/
│   │   ├── components/
│   │   ├── views/
│   │   │   └── LoginView.vue
│   │   ├── auth.service.ts
│   │   └── auth.types.ts
│   │
│   ├── dashboard/
│   │   ├── components/
│   │   │   ├── DashboardMetrics.vue
│   │   │   ├── RecentActivity.vue
│   │   │   ├── AgentStatusOverview.vue
│   │   │   └── PendingApprovalsWidget.vue
│   │   └── DashboardView.vue
│   │
│   ├── orders/
│   │   ├── components/
│   │   │   ├── OrdersTable.vue
│   │   │   ├── OrderFilters.vue
│   │   │   ├── OrderStatusBadge.vue
│   │   │   └── OrderDetailsPanel.vue
│   │   ├── views/
│   │   │   ├── OrdersView.vue
│   │   │   └── OrderDetailsView.vue
│   │   ├── orders.service.ts
│   │   └── order.types.ts
│   │
│   ├── inventory/
│   │   ├── components/
│   │   │   ├── InventoryTable.vue
│   │   │   ├── WarehouseCard.vue
│   │   │   └── StockLevelIndicator.vue
│   │   ├── views/
│   │   │   ├── InventoryView.vue
│   │   │   └── WarehousesView.vue
│   │   ├── inventory.service.ts
│   │   └── inventory.types.ts
│   │
│   ├── agents/
│   │   ├── components/
│   │   │   ├── AgentCard.vue
│   │   │   ├── AgentStatusIndicator.vue
│   │   │   ├── AgentCapabilities.vue
│   │   │   └── AgentExecutionHistory.vue
│   │   ├── views/
│   │   │   ├── AgentsView.vue
│   │   │   └── AgentDetailsView.vue
│   │   ├── agents.service.ts
│   │   └── agent.types.ts
│   │
│   ├── workflows/
│   │   ├── components/
│   │   │   ├── WorkflowCard.vue
│   │   │   ├── WorkflowTimeline.vue
│   │   │   ├── WorkflowStep.vue
│   │   │   ├── WorkflowExecutionPanel.vue
│   │   │   └── WorkflowResultSummary.vue
│   │   ├── views/
│   │   │   ├── WorkflowsView.vue
│   │   │   └── WorkflowDetailsView.vue
│   │   ├── workflows.service.ts
│   │   └── workflow.types.ts
│   │
│   ├── approvals/
│   │   ├── components/
│   │   │   ├── ApprovalCard.vue
│   │   │   ├── ApprovalDetails.vue
│   │   │   └── ApprovalActions.vue
│   │   ├── views/
│   │   │   └── ApprovalsView.vue
│   │   ├── approvals.service.ts
│   │   └── approval.types.ts
│   │
│   └── activity/
│       ├── components/
│       │   ├── ActivityFeed.vue
│       │   └── ActivityFilters.vue
│       ├── views/
│       │   └── ActivityView.vue
│       ├── activity.service.ts
│       └── activity.types.ts
│
├── services/
│   └── api.ts
│
├── stores/
│   ├── auth.store.ts
│   └── app.store.ts
│
├── types/
│   ├── api.types.ts
│   └── common.types.ts
│
└── utils/
    ├── date.ts
    ├── currency.ts
    └── formatters.ts
```

Create folders and files only when they are needed. This is the target organization, not a requirement to generate empty directories for every feature.

---

## 5. Component Responsibilities

Use four simple component categories.

### 5.1 Page Components

Location: `features/{feature}/views/`

These represent application pages and route-level screens.

Responsibilities:

- Compose feature components.
- Load page data through feature services.
- Handle route parameters.
- Manage page-level loading and error states.
- Handle page-level interactions.

Example: `OrdersView.vue`

### 5.2 Feature Components

Location: `features/{feature}/components/`

These are components that belong to a specific business module.

Examples:

- `OrdersTable.vue`
- `WarehouseCard.vue`
- `AgentCard.vue`
- `WorkflowTimeline.vue`
- `ApprovalActions.vue`

Responsibilities:

- Display feature-specific data.
- Handle user interactions.
- Receive data through props.
- Emit events when an action is required.

Avoid putting large amounts of unrelated logic inside these components.

### 5.3 Shared UI Components

Location: `components/ui/`

These are generic building blocks used throughout the application.

Examples:

- Button
- Input
- Modal
- Select
- Dropdown
- Badge
- Table
- Pagination
- Skeleton
- Empty State

They should not know anything about orders, inventory, agents, or workflows.

### 5.4 Shared Components

Location: `components/shared/`

These are reusable presentation components that are more specialized than basic UI elements.

Examples:

- MetricCard
- StatusBadge
- Timeline
- ConfirmDialog

They can be used by multiple features but should not depend on a specific feature's service or store.

---

## 6. Data Flow and API Integration

Keep the data flow straightforward:

```text
       Page Component
              |
              v
        Feature Service
              |
              v
          API Client
              |
              v
        NestJS Backend
```

### Shared API Client

Location: `src/services/api.ts`

Responsibilities:

- Configure Axios.
- Define the backend base URL.
- Handle authentication headers or cookies according to the backend contract.
- Configure common request and response interceptors.
- Handle common HTTP errors.

### Feature Services

Each feature should have its own service file.

Examples:

- `orders.service.ts`
- `inventory.service.ts`
- `agents.service.ts`
- `workflows.service.ts`
- `approvals.service.ts`

Example:

```ts
import { api } from '@/services/api'
import type { Workflow } from './workflow.types'

export const workflowsService = {
  async getAll(): Promise<Workflow[]> {
    const { data } = await api.get('/workflows')
    return data
  },

  async getById(id: string): Promise<Workflow> {
    const { data } = await api.get(`/workflows/${id}`)
    return data
  },

  async execute(id: string) {
    const { data } = await api.post(`/workflows/${id}/execute`)
    return data
  },
}
```

Adapt endpoint paths and response types to the actual backend API.

### Important Rules

- Never make Axios requests directly inside components.
- Keep API communication inside service files.
- Keep services independent of Vue components.
- Keep API response types defined.
- Handle errors consistently.
- Do not put UI notifications inside API services.

---

## 7. State Management

Use a simple approach.

### Local Component State

Use `ref` and `reactive` for component-specific state.

Examples:

- Modal visibility.
- Dropdown visibility.
- Form inputs.
- Expanded rows.
- Temporary filters.

### Pinia

Use Pinia for state that needs to be shared across multiple parts of the application.

Examples:

- Authenticated user.
- Authentication session.
- Global application preferences.
- Global notifications, if needed.

Do not create a Pinia store for every feature automatically.

For most feature pages, fetching data through the feature service and keeping it in the page's local state is sufficient.

Use `computed` for derived values instead of maintaining duplicate state.

---

## 8. AI Workforce and Workflow UI

These are important parts of Space3PL and should receive special attention.

### Agents Module

Display:

- Agent name and role.
- Agent description.
- Current status.
- Capabilities.
- Recent executions.
- Last activity.

Suggested statuses:

- IDLE
- RUNNING
- WAITING
- COMPLETED
- FAILED

Always use the status returned by the backend.

### Workflows Module

Display:

- Workflow name.
- Current status.
- Execution progress.
- Participating agents.
- Agent decisions.
- Tool execution results.
- Approval requirements.
- Final execution outcome.

Suggested workflow statuses:

- PENDING
- RUNNING
- WAITING_FOR_APPROVAL
- COMPLETED
- FAILED
- REJECTED

Use the exact status values defined by the backend.

### Workflow Timeline

The timeline should display persisted workflow events:

1. Workflow started.
2. Inventory Agent started.
3. Inventory analysis completed.
4. Logistics Agent started.
5. Logistics recommendation generated.
6. Approval requested.
7. Approval granted or rejected.
8. Business operation executed.
9. Workflow completed or failed.

### Approval Center

Display:

- Pending approval requests.
- Proposed business operation.
- AI recommendation.
- Supporting evidence.
- Estimated cost and ETA, when relevant.
- Approve and reject actions.
- Previous approval decisions.

Approval must be confirmed by the backend. Never update a local workflow status and treat that as a successful business operation.

---

## 9. TypeScript Standards

- Use strict TypeScript.
- Avoid `any`.
- Define interfaces for API responses.
- Use union types for finite statuses.
- Keep feature-specific types inside their feature.
- Keep common types in `src/types/`.
- Avoid duplicating interfaces across modules.

Example:

```ts
export type WorkflowStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'WAITING_FOR_APPROVAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'REJECTED'

export interface Workflow {
  id: string
  name: string
  status: WorkflowStatus
  createdAt: string
  updatedAt: string
}
```

Keep frontend types aligned with the actual backend API contract.

---

## 10. Naming Conventions

### Vue Components

Use PascalCase:

- `WorkflowCard.vue`
- `AgentDetailsPanel.vue`
- `ApprovalActions.vue`

### Services

Use camelCase with `.service.ts`:

- `orders.service.ts`
- `workflows.service.ts`

### Types

Use descriptive names with `.types.ts`:

- `workflow.types.ts`
- `agent.types.ts`

### Stores

Use `.store.ts`:

- `auth.store.ts`
- `app.store.ts`

Use descriptive component and variable names. Avoid generic names such as `DataComponent`, `MainBox`, or `CustomCard2`.

---

## 11. UI and Design Standards

The application should look like a professional B2B SaaS operations platform.

Prioritize:

- Consistent typography.
- Consistent spacing.
- Clear visual hierarchy.
- Reusable colors and design tokens.
- Consistent buttons and inputs.
- Accessible contrast.
- Responsive layouts.
- Clear status indicators.
- Readable tables and timelines.
- Useful loading, error, and empty states.

### Design Tokens

Define shared tokens for:

- Colors.
- Typography.
- Spacing.
- Border radius.
- Shadows.
- Transitions.

Avoid scattering arbitrary styling values throughout the application.

### UI Component Guidelines

- Use badges for statuses.
- Use tables for structured operational data.
- Use timelines for workflow execution.
- Use cards for related information.
- Use drawers for contextual details.
- Use confirmation dialogs for sensitive actions.
- Avoid unnecessary animations and decorative effects.

---

## 12. Performance and Error Handling

- Lazy-load route-level views.
- Use pagination for large datasets.
- Debounce search inputs when appropriate.
- Use stable keys in `v-for`.
- Avoid unnecessary watchers.
- Clean up event listeners and subscriptions.
- Handle loading, error, and empty states.
- Prevent duplicate submissions for sensitive actions.
- Show meaningful feedback after user actions.

For workflow updates, use backend-supported polling or Server-Sent Events if available. Do not introduce unnecessary real-time infrastructure.

---

## 13. Security Standards

- Protect private routes using Vue Router guards.
- Treat backend authorization as the actual security boundary.
- Never expose secrets in frontend environment variables.
- Do not trust frontend validation alone.
- Do not render untrusted HTML.
- Handle expired authentication sessions.
- Prevent accidental duplicate sensitive actions.
- Never bypass backend approval requirements.

---

## 14. Testing Strategy

### Unit Tests

Test:

- Utility functions.
- Data formatting.
- Validation logic.
- Important frontend business calculations.

### Component Tests

Test:

- User interactions.
- Loading and error states.
- Conditional rendering.
- Approval actions.
- Form validation.

### E2E Tests

Use Playwright for critical journeys:

1. User logs in.
2. User views the dashboard.
3. User opens an order with an inventory shortage.
4. User views its workflow.
5. User reviews AI recommendations.
6. User opens the approval request.
7. User approves the proposed operation.
8. User verifies the workflow result.

Also test rejection and failure scenarios.

---

## 15. Instructions for GitHub Copilot Agents

All frontend agents must follow this document.

### Planner Agent

Before implementation, identify:

- Affected features.
- Required views and components.
- Existing components that can be reused.
- Required service methods.
- Required types.
- State management requirements.
- API dependencies.
- Acceptance criteria.

Must not implement code.

### Architect Agent

Review:

- Folder organization.
- Component responsibilities.
- Data flow.
- API integration.
- State management.
- Reusability.
- Security and performance considerations.

Avoid unnecessary abstractions.

Must not implement code.

### Developer Agent

Must:

- Follow the feature-based folder structure.
- Reuse existing shared components.
- Keep views focused on page composition.
- Put API calls in feature services.
- Use Pinia only when necessary.
- Use TypeScript correctly.
- Handle loading, errors, and empty states.
- Avoid unnecessary composables, abstractions, and dependencies.

### QA Agent

Must test:

- Component behavior.
- User interactions.
- API integration.
- Loading and error states.
- Responsive behavior.
- Critical user workflows.
- Regression risks.

### Code Reviewer Agent

Must review:

- Actual Git diff.
- Component responsibilities.
- Type safety.
- API integration.
- State management.
- Code duplication.
- Security assumptions.
- Performance.
- Consistency with this architecture.

Must not modify source code.

---

## 16. Implementation Priorities

Build the frontend incrementally.

### Phase 1 — Foundation

- Initialize Vue 3 + TypeScript + Vite.
- Configure Tailwind CSS.
- Configure Vue Router.
- Configure Pinia.
- Configure Axios API client.
- Create application layout.
- Create initial shared UI components.
- Implement login and protected routes.

### Phase 2 — Dashboard

- Dashboard layout.
- Metric cards.
- Recent activity.
- Agent status.
- Pending approvals.

### Phase 3 — AI Workforce

- Agent listing.
- Agent cards.
- Agent details.
- Agent execution history.

### Phase 4 — Workflows

- Workflow listing.
- Workflow details.
- Execution timeline.
- Agent decisions.
- Workflow results.

### Phase 5 — Approval Center

- Pending approvals.
- Approval details.
- Recommendation presentation.
- Approve and reject actions.
- Approval history.

### Phase 6 — Final Polish

- Loading and empty states.
- Error handling.
- Responsive behavior.
- E2E testing.
- Visual consistency.

---

## 17. Definition of Done

A frontend feature is complete when:

- It follows the feature-based folder structure.
- Components have clear responsibilities.
- API requests are handled through services.
- TypeScript types are defined.
- Loading, error, and empty states are handled.
- Critical user interactions work.
- Responsive behavior is acceptable.
- Relevant tests pass.
- No unnecessary abstractions or duplicated code are introduced.
- The feature passes independent code review.

**Final principle:** Keep the architecture simple, the responsibilities clear, and the code easy to understand. Introduce additional abstractions only when actual complexity justifies them.