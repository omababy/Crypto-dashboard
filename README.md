# Please do not modify this code directly with informing me. Create a fork for any testing so as not to affect the code integrity.

# CGD Protocol Investment Dashboard

A Next.js app. All calls to CoinGecko and DeFiLlama now happen **server-side**,
in API routes under `pages/api/`. The browser only ever talks to your own
`/api/*` endpoints — never to `api.coingecko.com` or `api.llama.fi` directly.

## Why the Claude artifact version failed

The previous version was a single React component rendered inside a Claude
artifact preview — a sandboxed iframe with no server behind it. When the
browser threw **"Failed to fetch"** (not a 404, not a 429 — no HTTP status
at all), that specifically means the request never got a response back from
the network layer. That happens on a CORS rejection or a sandbox/CSP
`connect-src` block, and either way, no amount of fixing the protocol slug
or the endpoint path would change it, because the requests never had a real
path out.

**This project will not show real data until you deploy it** (see below).
Running it only in a Claude artifact preview will hit the same wall as
before, because the fix is the server-side routes themselves — they need a
real Node/Vercel runtime to execute in.

## Architecture

```
pages/
  index.js                 → renders the dashboard
  api/
    coingecko.js            → GET /api/coingecko?id=gmx
    llama-protocol.js        → GET /api/llama-protocol?slug=gmx        (TVL)
    llama-fees.js             → GET /api/llama-fees?slug=gmx&type=dailyFees|dailyRevenue
    llama-derivatives.js       → GET /api/llama-derivatives              (competitive position)
    diagnostics.js              → GET /api/diagnostics                    (pings all 5 above)
lib/
  cache.js                  → in-memory TTL cache (best-effort, see caveat below)
  errors.js                 → turns thrown fetch errors into { source, status, cause, message }
  providers/
    coingecko.js            → the only file that calls api.coingecko.com
    llama.js                 → the only file that calls api.llama.fi
components/
  CryptoProtocolDashboard.jsx → the dashboard UI, calls only /api/* routes
  DiagnosticsPanel.jsx        → expandable panel showing live/fail status per source
```

Each API route:
- Wraps its upstream call in try/catch and never throws an unhandled error
- Returns `{ ok: true, data, cached }` on success or `{ ok: false, error: { source, status, cause, message, url, body } }` on failure
- Sets `Cache-Control: s-maxage=..., stale-while-revalidate=...` so Vercel's
  edge network actually caches responses across all visitors, not just you
- Fails independently — if DeFiLlama's fees endpoint is down, TVL and
  CoinGecko still load normally; each KPI card and section shows its own
  error state instead of the whole dashboard breaking

`cause` is one of: `network_or_cors`, `not_found_check_slug_or_endpoint`,
`rate_limited`, `auth_or_forbidden`, `upstream_server_error`, `client_error`,
`unknown`.

### Caching caveat, honestly

`lib/cache.js` is an in-memory `Map`. On Vercel, serverless functions *can*
reuse a warm instance between requests, which makes this cache hit
sometimes — but there's no guarantee, no sharing across regions or
concurrent instances, and it resets on every cold start. Don't rely on it
for correctness, only as a minor load reducer. The `Cache-Control` headers
are the layer that actually matters for staying under rate limits, because
Vercel's CDN honors them globally.

## Environment variables

Copy `.env.example` to `.env.local` for local dev, and set the same in your
Vercel project's Settings → Environment Variables for production.

- `COINGECKO_API_KEY` — optional. CoinGecko's public API works with no key,
  but free/anonymous rate limits are tight. A free **Demo** key (not Pro)
  from https://www.coingecko.com/en/developers/dashboard raises your limit
  at no cost. If unset, requests just go out without the header.
- DeFiLlama needs no key.

No key is ever sent to the browser — `process.env.COINGECKO_API_KEY` is
only read inside `lib/providers/coingecko.js`, which runs in the API route,
never in client-side code.

## Local development

```bash
npm install
cp .env.example .env.local   # optionally fill in COINGECKO_API_KEY
npm run dev
```

Open http://localhost:3000. Open http://localhost:3000/api/diagnostics
directly in a browser tab to see raw JSON health for all 5 upstream calls
without the UI in the way.

## Deploying to Vercel

1. Push this project to a GitHub repo.
2. In Vercel: **New Project** → import that repo. Framework preset
   auto-detects as Next.js — no config changes needed.
3. Under **Settings → Environment Variables**, add `COINGECKO_API_KEY` if
   you have one (optional).
4. Deploy. Vercel builds `npm run build` and serves `pages/api/*` as
   serverless functions automatically — nothing else to configure.
5. Once live, open the deployed URL and expand **Data Source
   Diagnostics** at the bottom of the dashboard (or hit `/api/diagnostics`
   directly) to confirm all 5 sources are green before trusting the score.

## Data-source diagnostics panel

Expand "Data Source Diagnostics" on the dashboard (or call
`GET /api/diagnostics?id=gmx&slug=gmx` directly) to see, per provider:
status (ok/fail), HTTP status code, latency, whether the response was
cached, and — on failure — the classified cause, the message, the exact
URL called, and up to 500 characters of the response body. This is meant
to answer "which source broke and why" without needing browser DevTools.

## Audit findings (this pass) and how they were fixed

- **GMX volume showing $0.00 as "Live"**: the parser filtered pairs by
  `product_type === "Perpetual"` — a field-name/value guess that didn't
  match the real response, so every pair was silently dropped and the
  initial `volume24h = 0` got reported as if it were a real reading.
  Fixed in `lib/providers/perpDex.js`: every summation now tracks how many
  items actually contributed a parseable value, and throws an explicit,
  diagnostic error (with the real field names it saw) when that count is
  zero, instead of returning a false zero.
- **GMX open interest**: now sourced primarily from GMX's own official
  infra API (`{arbitrum,avalanche}-api.gmxinfra.io/markets/info`) rather
  than the narrower "integration pair feed", which is a genuinely official
  but explicitly narrower source per GMX's own docs.
- **Hyperliquid open interest double-counting**: reviewed — `metaAndAssetCtxs`
  returns exactly one context per listed asset in a flat array, summed in
  a single pass. No double-count found in the code. The exact $ figure
  could not be independently re-verified from this environment (no live
  network access here); cross-check it yourself via the new
  **Reconciliation** section.
- **Share of tracked volume**: now excludes any protocol whose volume
  reading is null/unavailable from the denominator (previously a "$0" GMX
  reading was silently included, corrupting everyone else's share). The
  UI names which protocols were excluded and why.
- **Reconciliation section** (new, section 12.5): dashboard value, source,
  formula, and timestamp for volume/OI, next to a field where you paste in
  the real figure from the protocol's own site — variance is computed
  automatically. This is a manual tool, not an automatic cross-check: no
  free independent second live source exists for these numbers.
- **"Confidence" renamed to "Data Coverage"**, with two new, separate
  fields: **Source Reliability** (what fraction of the feeding metrics came
  from a live/official source vs. manual entry) and **Investment
  Conviction** (a manual field — deliberately never computed from the data,
  since conviction is a human judgment call).
- **Active traders via Dune** (optional, see `.env.example`): the query
  pipe is real and cached (6h TTL, to stay within free credits), but ships
  with no pre-filled query IDs — a wrong/unverified query ID would produce
  a confidently-wrong "Live" number, worse than staying manual. Add
  verified query IDs to a protocol's `duneQueryIds` in
  `lib/registry/protocols.js` once you've confirmed them on Dune directly.
- **Server-side history** (optional, see `.env.example`): daily
  volume/OI/share snapshots now sync through `/api/history` to Upstash
  Redis when configured, so history survives a device change. Falls back
  to localStorage-only, exactly as before, when not configured.
