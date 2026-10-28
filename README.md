# Rattle

Voice-first todo app. Talk or type to the assistant and it adds, edits, completes and deletes tasks.

## Layout

- `web/`: React + Vite + TypeScript frontend
- `api/`: Hono + Postgres backend (accounts, sessions, tasks)

## Develop

```bash
npm install
cp api/.env.example api/.env
npm run db:up       # Postgres 17 on 127.0.0.1:5434 (Docker)
npm run dev:api     # http://127.0.0.1:8788, runs migrations on start
npm run dev         # http://localhost:5173, proxies /api to the API
```

Magic links are printed in the API terminal in development; there is no email provider yet.

```bash
npm test            # web unit tests + API integration tests (needs db:up)
npm run lint
npm run build
```

Voice input uses the Web Speech API (Chrome, Edge, Safari). Other browsers fall back to typing.

## Auth

- Email + password (scrypt) and magic links (15 minutes, single use).
- Sessions are opaque tokens in an HttpOnly, SameSite=Lax cookie; the database stores only their SHA-256.
- Auth endpoints are rate limited per IP and per email, in memory for now.
