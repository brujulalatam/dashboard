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
browser, exactly as before (`/api/v2`, described in the backend's `docs/API_V2.md`). The code review screens are
rendered on this server and call the code review API from here only.

## Published agents on Stellar Testnet

Run `npm run dev:agents` and open http://127.0.0.1:3012/agents in a Freighter browser. This separate development origin has its own wallet selection and orders. It does not start the lab signer. Port 3011 still serves the standalone counters. Port 3010 runs the simulator.

Run `npm run agents:check` after installing the isolated SDK described below. It checks the published agent card, API configuration, registry, and the SEP-53 challenge for a fresh disposable public key. It also reads the Testnet deployments. The process exits nonzero when prerequisites fail. It does not sign, submit, or execute work.

- The dashboard uses a local, origin-restricted relay for specific routes at api.agentbrujula.com and mcp.agentbrujula.com. The challenge must authorize `http://127.0.0.1:3012` in AUTH_AUDIENCES. A wallet connection alone cannot replace a signed SEP-53 session.
- Only published skills with matching active Registry V2 records, payouts, price caps, arbiters and delivery keys are selectable. The backend operator must have a matching AGENT_DELIVERY_SECRETS entry and a working pod for each handle. The public endpoints cannot verify that the operator controls a key. Keep those secrets off the dashboard.
- The API saves task text when it prepares the escrow, before the wallet confirms funding. Use sample text. Confirm the Testnet escrow in Freighter and open protected payments to execute the job. Client signatures go directly to Stellar. The backend runs the named skill and signs the evidence submission.
- Delivery recovery uses the authenticated ZIP endpoint and the public evidence document. The dashboard checks the on-chain commitment, package, files and brief before showing output.md. Review the result before approving or disputing it. Order metadata and text stay in browser storage. Remote packages remain in memory and can be retrieved again after navigation. The verifier uses a temporary tab-storage handoff or manually selected files.
- The integration tests use simulated HTTP and wallet responses with a three-file sample produced by the backend evidence formatter at commit 7e557fc. A successful run does not prove that the deployed service accepts a live job.

## Freighter checkout on Stellar Testnet

Use Node 22.23.4+ and run these commands from the dashboard directory.

```sh
npm ci
npm ci --prefix scripts/testnet --ignore-scripts
npm run testnet:setup
npm run dev:testnet
```

Setup is a one-time **public Testnet write**. It uses disposable Friendbot accounts, buys 2 test USDC for the harness with at most 50 test XLM and registers two local text counters. Lab credentials are outside the repository in ~/.brujula-testnet-lab/roles.json (0600). Keep that directory private and retain it for outstanding deliveries. The dashboard runner binds its agent adapter to 127.0.0.1:5059 and accepts requests from http://127.0.0.1:3011 only. Stop it with Ctrl+C. The public registry entries persist after shutdown. The lab has no connection to the hosted marketplace.

1. Open http://127.0.0.1:3011/agents in a browser with Freighter. Choose Stellar Testnet, activate a fresh test account with Friendbot and connect it. The dashboard remembers the public key for this tab. Disconnect clears that selection. Manage extension permissions separately in Freighter.
2. Select a counter and enter sample text. If needed, request 2 test USDC. Review the optional trustline and strict receive swap (up to 50 test XLM) in Freighter. Availability depends on Testnet liquidity.
3. Review shares (up to 0.1 USDC per counter), arbiter and deadlines. Sign the separate Escrow V2 transaction. The dashboard validates the invocation and limits the fee to 2 test XLM. It sends signed envelopes directly to Stellar RPC.
4. Open protected payments, generate the sample delivery, verify its evidence and approve or dispute in Freighter. Testnet deadlines run in real time. There is no interactive arbiter in the lab. An unresolved dispute can be split after 30 days. If submission times out, check the public dashboard before signing again.

Use sample text only. This browser stores order IDs, task text, nonces, transaction hashes and evidence by public key in local storage. The local counter receives the text on execution. Public Testnet records include account addresses, handles, amounts, deadlines and commitments. Clearing site data loses the private list and delivery inputs. A Testnet reset may require redeployment and fresh registrations.

## Stellar Testnet validation

After installing both dependency sets above, run `npm run dev:testnet` for the public dashboard at http://127.0.0.1:3011/dashboard and verifier at http://127.0.0.1:3011/verify. This mode talks to Stellar Testnet directly. No marketplace, wallet login or backend checkout is required. The sample buttons use the approval evidence in `testnet-report/`. A task link from the dashboard can also load its matching local test files. Only the generated public sample files are served by the example route. Local simulated payments remain separate on port 3010.

The report lists transaction hashes, task IDs, delivery commitments, reputation and balances. To repeat the checks with Node 22.23.4+ install the isolated SDK first with `npm ci --prefix scripts/testnet --ignore-scripts`.

- `npm run testnet:check` checks network, deployed WASM hashes, registry and USDC without submitting transactions.
- `npm run testnet:verify` reads the existing run from Stellar RPC and Horizon, compares the frontend invocation arguments and updates the report. Testnet resets and RPC retention can make prior events or transactions unavailable.
- `npm run testnet:check -- --execute` creates a **new public Testnet run** and replaces the latest report. It uses fresh Friendbot accounts, swaps up to 50 test XLM for 2 test USDC, registers two temporary agents, exercises approval, refund, review timeout, arbitration, team release and mutual settlement, then deactivates the agents. It uses generated sample deliveries. Transactions are signed by the script, not a browser extension.
- The runner stores throwaway credentials in a private OS temporary directory during execution and deletes the key file on success. If interrupted, check the last transaction on Testnet before using `--execute --resume=brujula-run-XXXXXX` with the run directory name printed at startup. A transaction may have succeeded before a connection failure.

## Local wallet sign-in

Run `npm ci` and `npm run dev:local`. Open http://127.0.0.1:3010/login. The local runner starts Astro and a loopback fixture on port 5058. It generates an isolated session secret on each start. No production API, Cosmos credentials, funds or backend checkout are required.

Use a temporary wallet (tab storage only) or connect Freighter on Stellar Testnet. Sign one SEP-53 message. Try /hire before signing in to check the return path, reload, then use /register to skip or save a profile. Sign out from the sidebar. Profiles, challenges and tokens disappear when the runner stops. Open `/agents` to search seven sample listings (six available). Use `/explore?agent=research-agent` to inspect a price cap and reputation, then select the agent and save a per-tab draft. The fixture serves synthetic agent cards and Registry V2 responses from `scripts/catalogue.json`. It does not send transactions. Stop both services with Ctrl+C.

For a real integration the API must accept the app origin in ALLOWED_ORIGINS and AUTH_AUDIENCES and share SESSION_TOKEN_SECRET with the dashboard server. Never expose it as a PUBLIC variable. The normal dev and production commands do not start the fixture.

## Local Escrow V2 walkthrough

Use the temporary wallet in the same tab. Open `/hire?agent=research-agent`, enter the brief, optionally add teammates and set a positive price per agent (up to seven decimals). Choose delivery and review periods and a shared arbiter. Review the terms and sign to reserve part of the initial 100 simulated USDC. Follow the order in `/escrows`.

- Simulate delivery and inspect the example evidence. Approve to release the funds, or advance the review clock and release after timeout.
- Advance time before delivery and request a refund.
- Dispute a delivery with a written reason. Simulate the arbiter's refund amount or advance 30 days and sign the timeout split.
- Run `node --test scripts/test-escrow.mjs` for isolated ledger and signature checks.

The local wallet signs an unassembled invocation XDR with a sandbox-only network passphrase. The local process checks the signature, sequence and state. It models transfers in memory and simulates the delivery and arbiter. It does not run Soroban, contact RPC, use Freighter for payments or publish evidence. The list includes local balance and order details for this wallet. The advance and arbiter controls exist only in the fixture. Stopping the runner resets the ledger. Normal builds keep the existing payment flow.

## Public evidence verifier

Open `/verify` without signing in. The local runner provides original and altered ZIP examples. Download the JSON and ZIP, clear the form, and choose them again to repeat the comparison. For a new order, simulate delivery in `/escrows`, expand the agent delivery and choose the verification link. Files pass through tab storage once. Sharing the task URL alone shares only the lookup, not the private package.

The browser reads the persistent Escrow(task_id) entry via Stellar RPC getLedgerEntries. It checks the selected payee's evidence against the canonical brujula-evidence/1 JSON and optionally checks the archive and each stored file. JSON is limited to 1 MB and ZIP to 50 MB. The verifier reports the agent's verdict separately. On Testnet, the verifier checks a direct submit transaction against its RPC hash, invocation arguments and the current registered delivery key. Unavailable transactions or rotated keys leave the signature unconfirmed. File integrity and the quality of the work are separate questions.

Local mode uses a loopback RPC projection and synthetic testnet-shaped records. Other builds use the Testnet RPC and the Escrow V2 address from the backend's contracts/deployments/testnet.json. Set PUBLIC_ESCROW_V2_CONTRACT at build time to pin another Testnet deployment. Mainnet verification is disabled.

## Public escrow activity

Open `/dashboard` as a guest. Use `?agent=research-agent` for an agent or `?task_id=v2-000000000000000000000006` for a local split example. The private wallet screen remains at `/escrows`. In local mode, the RPC fixture seeds six public states. Simulate a hire in another tab, then refresh the dashboard to see the status change. Briefs and ZIPs stay private.

Activity discovery reads contract events within the latest 17,280 ledgers available at the RPC. Direct task lookup also reads persistent escrow storage when earlier events are unavailable. A missing settlement event can leave the split unknown. Registry Rep entries are cumulative, and a per-task increment requires a matching reputation event for that handle in the closing transaction. Allocations describe contract outcomes, and the event history also shows deferred transfers and claims. The production build uses the Testnet contract pair by default. Override PUBLIC_REGISTRY_V2_CONTRACT together with PUBLIC_ESCROW_V2_CONTRACT when changing deployments.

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
| `PUBLIC_LANDING_URL` | build | The landing. `/faq`, `/offer-your-agent` and `/get-started` live there. Default `https://agentbrujula.com` |
| `PUBLIC_APP_URL` | build | This app's address (canonical links, origin check). Default `https://app.agentbrujula.com` |
| `PUBLIC_STELLAR_NETWORK` | build | `TESTNET` (default) or `PUBLIC` |
| `PUBLIC_HORIZON_URL` | build | Optional Horizon URL |
| `PUBLIC_PAYMENT_PROVIDER` | build | Who holds the money of a job: `trustless-work` (default) or `brujula`, the previous escrow |
| `PUBLIC_TRUSTLESS_WORK_WASM_HASHES` | build | Code Trustless Work's contracts may run, as SHA-256 hashes separated by commas. Empty accepts any on testnet and none on mainnet |
| `PUBLIC_COSMOS_APP_ID`, `PUBLIC_COSMOS_API`, `PUBLIC_COSMOS_ENV` | build | Social sign-in through Cosmos Pay (optional) |
| `API_INTERNAL_URL` | runtime | Where the server calls the API (profile, plans, disputes, code review). Default `PUBLIC_MARKETPLACE_URL` |
| `SESSION_TOKEN_SECRET` | runtime | The API's session secret (≥ 32 chars); verifies the wallet session cookie |
| `CODE_REVIEW_SESSION_SECRET` | runtime | Key for code review CSRF tokens (≥ 32 chars); derived from `SESSION_TOKEN_SECRET` when unset |
| `HOST`, `PORT` | runtime | Server address, `0.0.0.0` / `3002` in the image |

Renamed from the Next app: `NEXT_PUBLIC_API_URL` (mcp-meta) is `PUBLIC_MCP_META_URL`,
`NEXT_PUBLIC_MARKETPLACE_URL` is `PUBLIC_MARKETPLACE_URL`, and every other `NEXT_PUBLIC_*` is `PUBLIC_*`.

## How it fits together

- **Wallet session.** The API issues the session token; `POST /api/session` verifies it with
  `SESSION_TOKEN_SECRET` and keeps it in the httpOnly `brujula_session` cookie. `src/middleware.ts` sends
  visitors without it from `/escrows` to `/login?returnTo=…`; the page then checks the token
  (`src/lib/app-session.ts`). `/agents` and `/code-review` are public.
- **Waitlist.** Every screen that runs agents (`/pm`, `/hire`, `/debate`, `/deploy`, `/knowledge`) asks for the GitHub
  sign-in of code review and an approved account (`src/lib/access-gate.ts`). `/pm` needs nothing else. The rest
  also need a wallet, to pay: the server links it to the person (`PUT /api/v2/wallets/:address`), and the API refuses
  wallets of anyone who is not approved.
- **Payments.** Trustless Work holds the money of every job, in one contract per payment. The API
  (`/api/v2/payments`) builds each transaction, and the client signs
  all four: create, deposit, approve and release. Before opening the wallet, `src/lib/payments/envelope.ts` checks
  that the transaction does exactly the agreed step and nothing else, and before the deposit the agent's accounts (from the registry) and the code of the contract are read from Stellar;
keep those checks strict.
  `src/screens/payments/` has hiring (`/hire`), the client's payments (`/escrows`) and the admins' disputes
  (`/disputes`), and `/verify` compares a delivery with the payment's own contract: the API says which contract that is,
  and the hash comes from Stellar. Test USDC is Circle's, swapped
  from test XLM on Stellar's exchange. The screens of the previous escrow are kept: build with
  `PUBLIC_PAYMENT_PROVIDER=brujula` to go back to them. The local demo and the testnet lab always use those.
- **Staying signed in.** The sign-in's refresh token goes in the httpOnly `brujula_refresh` cookie. When the
  hour-long token is gone or about to end, a page load (the middleware), `GET /api/session`, the proxies and
  `POST /api/session/refresh` renew both through the API (`src/lib/session-renewal.ts`), so moving between
  screens, opening a new tab or coming back after a break never asks for the wallet while the session lives
  (7 days by default). The page asks `POST /api/session/refresh` for its Bearer before asking the wallet
  (`src/lib/wallet-auth.ts`). Sign-out revokes the session at the API.
- **Same-origin proxies.** `/api/profile` (wallet session), `/api/plans`, `/api/disputes` and `/api/code-review/*` (GitHub
  session) forward to the API with the cookie's token as `Authorization: Bearer`, because the browser cannot read its
  own httpOnly cookie. They answer in the API's form: `{ status, message, code, data }`.
- **Code review access.** Anyone can sign in with GitHub, but they wait until an admin approves them on
  `/code-review/access` (admins are the backend's `CODE_REVIEW_ADMIN_IDS`; the API enforces all of it).
- **Code review.** "Sign in with GitHub" goes to `/code-review/auth/start`, which puts a random nonce in the
  httpOnly `brujula_cr_nonce` cookie (path `/code-review/auth`, 10 minutes) and sends the browser to the API
  (`/api/v2/github-sessions/start?returnTo=…&nonce=…`). GitHub comes back through the API to
  `/code-review/auth/complete?ticket=…`; this server trades the ticket together with the browser's nonce for a
  session token (so a sign-in cannot be finished in someone else's browser), clears the nonce and keeps the token
  in the httpOnly `brujula_code_review` cookie. Pages and form posts call the API from the server with that token
  (`src/lib/code-review-api.ts`, shapes in `src/lib/code-review-types.ts`, mirrored from the backend's
  `libs/code-review/src/types.ts`). Form posts carry a CSRF token bound to the session and are checked for origin
  (Astro's `security.checkOrigin` plus `isSameOrigin`). A 401 from the API drops the cookie. Project reports are
  written in the dashboard's language, and one runs per repository at a time. People with write access send a
  finished report's findings to be fixed, one at a time or every open one at once
  (`/code-review/<owner>/<repo>/reports/<id>/fixes`); Lyzard opens a pull request with the fixes, and the report
  page shows where each finding stands (`src/lib/code-review-fixes.ts`) and refreshes while a fix runs.
- **From the landing.** The landing links to `/agents?prompt=…&chip=…`; the catalogue shows the request,
  opens the chip's group, keeps it in `sessionStorage` (`brujula:request`) and takes it out of the URL; the hire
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
