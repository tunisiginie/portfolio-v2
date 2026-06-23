# FinTrackr — Personal Wealth Dashboard

A sophisticated dark-mode dashboard for tracking stocks, crypto, real estate and
more. Rebuilt from the original vanilla-JS app on a Vercel-native stack.

**Stack:** Next.js 16 (App Router, TS) · Tailwind v4 + shadcn/ui (Base UI) ·
Supabase (Auth + Postgres + Storage) · Recharts · CoinGecko + Finnhub for live
prices. AI screenshot-import & email summaries (Anthropic Claude via the Vercel
AI SDK) are planned for phase 2.

> The previous vanilla HTML/CSS/JS app is preserved under [`legacy/`](./legacy).

## Getting started

### 1. Install

```bash
npm install
```

### 2. Create a Supabase project & apply the schema

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query →** paste [`supabase/schema.sql`](./supabase/schema.sql) → **Run**.
   This creates `profiles`, `portfolios`, `assets` (all with row-level security),
   the storage buckets, and the new-user trigger.
3. **Authentication → Sign In / Providers:** enable **Email** and enable
   **Anonymous sign-ins** (required for the friction-free guest experience).
   Optionally disable “Confirm email” so guest→account upgrades are instant.

### 3. Configure env vars

```bash
cp .env.local.example .env.local
```

Fill in from **Supabase → Project Settings → API**:

| Var | Where |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (server only) |
| `FINNHUB_API_KEY` | [finnhub.io](https://finnhub.io) — stock quotes (free, 60/min) |
| `COINGECKO_DEMO_API_KEY` | [CoinGecko Demo](https://www.coingecko.com/en/api/pricing) — crypto (free, 100/min) |
| `RENTCAST_API_KEY` | [rentcast.io](https://www.rentcast.io/api) — real-estate AVM (free Developer tier ~50/mo) |
| `ANTHROPIC_API_KEY` | _phase 2 (AI)_ |
| `RESEND_API_KEY` | _phase 2 (email)_ |

Live pricing degrades gracefully: any provider whose key is missing simply falls
back to manual entry (the modal tells you which one isn't set up). Prices refresh
on page load and via the header refresh button; real-estate estimates are cached
24h to protect RentCast's small free quota.

### 4. Run

```bash
npm run dev      # http://localhost:3000
npm run build    # production build
```

## How it works

- **Silent sign-in** — landing creates an anonymous Supabase session so you can add
  assets immediately. Creating an account (`updateUser`) links credentials to the
  same user id, so guest assets carry over with no data loss.
- **Live pricing** — the Add-Asset modal debounces ticker input and calls
  `/api/quote/crypto` (CoinGecko) or `/api/quote/stock` (Finnhub). Keys stay
  server-side; nothing is exposed to the browser.
- **Allocation donut** — click the center label to rename the portfolio; click a
  legend swatch to recolor a category. Both persist to `portfolios`.
- **Security** — every table enforces `auth.uid() = user_id` via RLS.

## Deploy (GitHub → Vercel)

1. Push to GitHub.
2. Import the repo at [vercel.com/new](https://vercel.com/new) (Next.js auto-detected).
3. Add the env vars above in **Project Settings → Environment Variables**.
4. Deploy.
