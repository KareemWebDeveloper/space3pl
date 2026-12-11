# Space3PL Frontend

Vue 3, TypeScript, and Vite frontend for the Space3PL operations platform.

## Getting started

Install dependencies with `npm install`, optionally copy `.env.example` to `.env.local`, then start the app with:

```sh
npm run dev
```

Set `VITE_API_BASE_URL` in `.env.local` when the backend API is available. Leave it empty to use same-origin requests.

## Checks

```sh
npm run build
npm test
```

See [frontend architecture](../docs/frontend-architecture.md) for the architecture and product requirements. Repository-level Copilot guidance is in [copilot-instructions.md](../.github/copilot-instructions.md).
