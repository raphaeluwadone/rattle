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

- Email + password (scrypt), magic links (15 minutes, single use), Google and Atlassian sign-in.
- In development the Google and Atlassian buttons always show. The first click on one asks for its OAuth client ID and secret and keeps them in the API's memory until it restarts. Setting `GOOGLE_*` / `ATLASSIAN_*` in `api/.env` skips the prompt. Production never shows the prompt. Redirect URLs to register:
  - Google: `http://localhost:5173/api/auth/oauth/google/callback`
  - Atlassian: `http://localhost:5173/api/auth/oauth/atlassian/callback` (Atlassian allows one per app; Jira import reuses it)
- Proving an email (magic link, Google, Atlassian) on an account that was never verified drops that account's password and sessions, so nobody can pre-register someone else's address.
- Sessions are opaque tokens in an HttpOnly, SameSite=Lax cookie; the database stores only their SHA-256.
- Auth endpoints are rate limited per IP and per email, in memory for now.
