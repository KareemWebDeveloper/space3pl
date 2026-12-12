# Space3PL Frontend Instructions

Read [frontend-architecture.md](frontend-architecture.md) before making frontend changes. It describes the target product architecture, conventions, and implementation priorities; consult the code and [frontend README](../frontend/README.md) for what is implemented.

## Required practices

- Use Vue 3 Composition API with `<script setup lang="ts">` and strict TypeScript.
- Keep page modules under `src/app/pages/` and reusable UI components under `src/common/components/`; create folders only when needed.
- Name list pages `<Feature>List.vue` and detail pages `<Feature>View.vue`.
- Keep components focused. Use local Vue state by default and Pinia only for genuinely shared state.
- Keep HTTP requests in feature services using the shared Axios client in `src/services/api.ts`; never call APIs directly from components.
- Define and use API types. Align endpoint paths, response shapes, and authentication behavior with the actual backend contract; do not invent or simulate them.
- Handle loading, empty, and error states. Treat backend authorization and approval decisions as authoritative.
- Build accessible, responsive B2B UI using shared design tokens and components; avoid unnecessary abstractions and dependencies.
- Lazy-load route-level views and add focused tests for behavior introduced or changed.
- Never expose secrets in frontend environment variables or render untrusted HTML.
- Follow the phases and Definition of Done in the architecture document.
