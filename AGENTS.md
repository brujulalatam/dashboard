# Agent notes: Brújula dashboard

Astro SSR app (Node adapter, port 3002) with React islands. Read `README.md` first; the API contracts live in
the backend repository (`docs/API_V2.md`: every resource under `/api/v2`, in one form, and `docs/ARCHITECTURE.md` for code
review).

## Rules

- Imports always use the `@/` alias (`src/`); relative imports fail lint. Root config files are the exception.
- Everything technical is in English. Spanish appears only in user-facing copy and in
  `src/lib/i18n/es.ts`; every key also exists in `en.ts` (TypeScript enforces it).
- URLs are in English, always: paths and query parameters, also on screens in Spanish. The old Spanish addresses only
  live as permanent redirects in the backend's `deploy/nginx/agentbrujula.conf`.
- Code review copy never names the model or its maker.
- Before finishing: `npm run check` (astro check, ESLint, Vitest, build) must pass.

## Layout

- `src/pages/` routes. Marketplace pages are thin `.astro` files that gate the session and mount one island
  from `src/islands/`. Code review pages (`src/pages/code-review/`) are server-rendered Astro.
- `src/screens/` the marketplace screens (React), ported from the old Next app; keep their behaviour.
- `src/lib/` clients and helpers. `env.ts` is public config (`PUBLIC_*`), `server-env.ts` is server-only and
  must never be imported by browser code. `code-review-*.ts` are server-only too.
- `src/lib/navigation.tsx` and `src/components/link.tsx` replace Next's router and `Link`.
- `src/test/` fixtures and the Astro container helper; page and endpoint tests live in `src/test/pages/`
  (never put tests under `src/pages/`: Astro would serve them as routes).

## Gotchas

- Payments go through Trustless Work (`src/lib/payments/`, `src/screens/payments/`). `provider.ts` is the only
  switch; the screens of the previous escrow stay in the repository behind it. Never open the wallet for a
  transaction that `checkStep` has not accepted.
- `PUBLIC_*` values are inlined at build time: changing one needs a rebuild (Docker build args).
- Cookies: `brujula_session` (wallet session, API token, an hour), `brujula_refresh` (the session's refresh
  token, renews `brujula_session` without the wallet: `src/lib/session-renewal.ts`), `brujula_code_review` (GitHub session: code
  review, the PM and every screen that runs agents) and `brujula_cr_nonce` (the sign-in nonce, only on `/code-review/auth`). All httpOnly; the browser
  reaches the API through `/api/profile`, `/api/plans`, `/api/disputes` and `/api/code-review/*`.
- Every answer, the API's and this server's own, is `{ status, message, code, data }`: read it with `callApi`
  (`src/lib/api-answer.ts`) and answer with `src/lib/api-forward.ts`. A screen decides and translates by `code`
  (`errorText` in `src/lib/api-error-text.ts`), and never shows `message`, which is English for developers. Tests
  build answers with `src/test/answers.ts`.
- Every "Sign in with GitHub" link goes to `/code-review/auth/start` (`signInUrl`), never to the API directly.
- The code review types mirror the backend's `libs/code-review/src/types.ts`; keep them in step.
- Form posts need a same-origin request; behind a proxy that means `X-Forwarded-Host`/`-Proto` for the host in
  `PUBLIC_APP_URL`.
- The landing shares the `lang` cookie on `agentbrujula.com`; switching language here writes it there too.
- Theme: `brujula_theme` (`light` | `dark` | `system`, not httpOnly) is read by `BaseLayout` into
  `<html data-theme>`; "system" sets no attribute. Colours that change with the theme go in
  `src/styles/theme.css` as `light-dark(light, dark)`, never as hardcoded light values elsewhere.
