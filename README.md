# Brújula dashboard

The signed-in app of [Agent Brújula](https://agentbrujula.com), served at
**https://app.agentbrujula.com**: the agent catalogue, the PM, hiring an agent with a protected payment, the
payments list, verification, debate, deploy and knowledge screens, and the **code review** section (Lyzard's
repositories, pull requests and project reports).

It is one of four repositories:

| Repository | What it is |
| --- | --- |
| `brujulalatam/landing` | The marketing site, agentbrujula.com (Astro, static) |
| `brujulalatam/dashboard` | This app (Astro SSR + React islands) |
| `brujulalatam/backend` | The APIs: the orchestrator (api.agentbrujula.com) and mcp-meta (mcp.agentbrujula.com), NestJS |
| `brujulalatam/bot` | The code review worker (GitHub App), no web; it talks to the backend only |

The dashboard holds no data of its own. Marketplace screens call the orchestrator API and mcp-meta from the
browser, exactly as before (Contract A in the backend's `docs/ARCHITECTURE.md`). The code review screens are
rendered on this server and call the code review API from here only (Contract B).

## Stack

- [Astro](https://astro.build) 7 with `output: "server"` and the Node adapter (standalone), port 3002
- React 19 islands for the marketplace screens, one island per page
- Tailwind CSS 4 plus the design system in `src/styles/globals.css`
- TypeScript strict, `@/` alias for `src/` (no relative imports, enforced by ESLint)
- Vitest + jsdom + Testing Library; Astro's container API for pages and endpoints

## Getting started

```sh
nvm use            # Node 22 (see .nvmrc)
npm install
cp .env.example .env
npm run dev        # http://localhost:3002
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload on :3002 |
| `npm run build` | Production build into `dist/` |
| `npm run preview` / `npm start` | Run the built server (`node ./dist/server/entry.mjs`) |
| `npm run typecheck` | `astro check` |
| `npm run lint` | ESLint (TypeScript, Astro, React hooks, no relative imports) |
| `npm run test` | Vitest |
| `npm run check` | typecheck, lint, test and build, in that order |

## Configuration

`PUBLIC_*` variables are written into the browser bundle at build time; the rest are read by the server at
runtime. Defaults are production's (see `src/lib/env.ts`); `.env.example` lists local values.

| Variable | Where | Meaning |
| --- | --- | --- |
| `PUBLIC_MARKETPLACE_URL` | build | Orchestrator API: `/api/*`, profile, PM, code review. Default `https://api.agentbrujula.com` |
| `PUBLIC_MCP_META_URL` | build | mcp-meta: agent card, A2A, `/v1/execute`, `/v1/tasks`. Default `https://mcp.agentbrujula.com` |
| `PUBLIC_LANDING_URL` | build | The landing. `/preguntas`, `/ofrecer`, `/empezar` redirect there. Default `https://agentbrujula.com` |
| `PUBLIC_APP_URL` | build | This app's address (canonical links, origin check). Default `https://app.agentbrujula.com` |
| `PUBLIC_STELLAR_NETWORK` | build | `TESTNET` (default) or `PUBLIC` |
| `PUBLIC_HORIZON_URL` | build | Optional Horizon URL |
| `PUBLIC_COSMOS_APP_ID`, `PUBLIC_COSMOS_API`, `PUBLIC_COSMOS_ENV` | build | Social sign-in through Cosmos Pay (optional) |
| `API_INTERNAL_URL` | runtime | Where the server calls the orchestrator (profile, PM, code review). Default `PUBLIC_MARKETPLACE_URL` |
| `SESSION_TOKEN_SECRET` | runtime | The API's session secret (≥ 32 chars); verifies the wallet session cookie |
| `CODE_REVIEW_SESSION_SECRET` | runtime | Key for code review CSRF tokens (≥ 32 chars); derived from `SESSION_TOKEN_SECRET` when unset |
| `HOST`, `PORT` | runtime | Server address, `0.0.0.0` / `3002` in the image |

Renamed from the Next app: `NEXT_PUBLIC_API_URL` (mcp-meta) is `PUBLIC_MCP_META_URL`,
`NEXT_PUBLIC_MARKETPLACE_URL` is `PUBLIC_MARKETPLACE_URL`, and every other `NEXT_PUBLIC_*` is `PUBLIC_*`.

## How it fits together

- **Wallet session.** The API issues the session token; `POST /api/session` verifies it with
  `SESSION_TOKEN_SECRET` and keeps it in the httpOnly `brujula_session` cookie. `src/middleware.ts` sends
  visitors without it from the paid screens (`/pm`, `/hire`, `/escrows`, …) to `/login?volver=…`; each page
  then checks the token and the profile (`src/lib/app-session.ts`). `/agentes` and `/code-review` are public.
- **Same-origin proxies.** `/api/profile` and `/api/pm` forward to the API with the cookie's token as
  `Authorization: Bearer`, because the browser cannot read its own httpOnly cookie.
- **Code review.** "Sign in with GitHub" goes to `/code-review/auth/start`, which puts a random nonce in the
  httpOnly `brujula_cr_nonce` cookie (path `/code-review/auth`, 10 minutes) and sends the browser to the API
  (`/v1/code-review/auth/github?returnTo=…&nonce=…`). GitHub comes back through the API to
  `/code-review/auth/complete?ticket=…`; this server trades the ticket together with the browser's nonce for a
  session token (so a sign-in cannot be finished in someone else's browser), clears the nonce and keeps the token
  in the httpOnly `brujula_code_review` cookie. Pages and form posts call the API from the server with that token
  (`src/lib/code-review-api.ts`, shapes in `src/lib/code-review-types.ts`, mirrored from the backend's
  `libs/code-review/src/types.ts`). Form posts carry a CSRF token bound to the session and are checked for origin
  (Astro's `security.checkOrigin` plus `isSameOrigin`). A 401 from the API drops the cookie. Project reports are
  written in the dashboard's language, and one runs per repository at a time.
- **From the landing.** The landing links to `/agentes?prompt=…&chip=…`; the catalogue shows the request,
  opens the chip's group, keeps it in `sessionStorage` (`brujula:pedido`) and takes it out of the URL; the hire
  form or the PM starts with it written. The language is the `lang` cookie, shared with the landing on
  `agentbrujula.com`.

## Deploying

The Docker image builds the standalone server and runs it as a non-root user on port 3002:

```sh
docker build -t brujula-dashboard \
  --build-arg PUBLIC_STELLAR_NETWORK=TESTNET \
  --build-arg PUBLIC_COSMOS_APP_ID=... .
docker run -p 127.0.0.1:3002:3002 \
  -e API_INTERNAL_URL=http://api:5050 \
  -e SESSION_TOKEN_SECRET=... \
  -e CODE_REVIEW_SESSION_SECRET=... \
  brujula-dashboard
```

On the VPS, nginx proxies `app.agentbrujula.com` to :3002 behind Cloudflare. It must pass
`X-Forwarded-Host` and `X-Forwarded-Proto` (Astro trusts them only for `PUBLIC_APP_URL`'s host), or the origin
check on form posts fails. The Cosmos Pay app used for social sign-in must allow `https://app.agentbrujula.com`.

## License

Apache 2.0, see [LICENSE](LICENSE).
