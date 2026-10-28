# Rattle

Voice-first todo app. Talk or type to the assistant and it adds, edits, completes and deletes tasks.

## Layout

- `web/`: React + Vite + TypeScript frontend
- `api/`: Hono + Postgres backend (pass 2, not started)

## Develop

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # Vitest unit tests (NLU, grouping)
npm run lint
npm run build
```

Voice input uses the Web Speech API (Chrome, Edge, Safari). Other browsers fall back to typing.

Tasks persist to `localStorage` through `web/src/data/taskRepository.ts`; pass 2 swaps that for an API client.
