# Trackly : An Expense Tracker

India-first personal finance & daily expense tracker built for fast mobile logging, AI receipt scanning, and accurate double-entry tracking.

- **Prod:** https://trackly.jishuyadav.com (`main` branch)
- **Dev:** https://dev-trackly.jishuyadav.com (`dev` branch)

<p align="center">
  <img src="docs/demo.gif" alt="Trackly mobile demo — Home, 3-second Quick Add, Save Toast, Ask AI, and Hindi mode" width="320" />
</p>

---

## Features

- **3-Second Mobile Expense Logging:** Compact mobile-first Quick Add sheet with big `₹` amount entry, Today/Yesterday chips, top-8 category tiles, 1-tap `UPI / Cash / Card` selection, and collapsible advanced options (`Income`, `Transfer`, `Pay Card`, `Refund`, specific accounts & notes).
- **AI Receipt OCR & Finance Assistant:** Upload any bill or GPay/PhonePe screenshot (or log in plain English/Hindi like *"Spent ₹450 on dinner yesterday via UPI"*) powered by Gemini Vision (`gemini-3.5-flash-lite`) with human-in-the-loop approval before saving.
- **English + हिन्दी (Hindi):** Instant language switching across the entire UI, categories, payment methods, and AI responses.
- **Double-Entry Ledger Under the Hood:** Accurate INR (paise integer) accounting with bank accounts, cash wallets, credit cards (no double-counting card bill repayments), self-transfers, and refunds.
- **Budgets & Spending Insights:** Monthly/weekly overall and category budgets, month-over-month variance, spending forecasts, anomaly detection, and recurring bill tracking.
- **CSV Import & Export:** Bank statement CSV import with duplicate flagging and category suggestions, plus date-range CSV export.
- **Android PWA Ready:** Installable to Android/iOS home screens via `public/manifest.json` and app icons.
- **MCP Server (`/api/mcp`):** Optional Bearer-token Streamable HTTP MCP endpoint for connecting external AI clients (Claude Desktop, Cursor, Antigravity), accessible under **More → Advanced & Developer**.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, `output: "standalone"`), React 19, TypeScript
- **Styling & Charts:** Tailwind CSS 4, Lucide Icons, Recharts
- **Database & ORM:** Prisma 6 + SQLite (with `prisma/schema.postgres.prisma` optional)
- **AI:** Google Gemini API (`gemini-3.5-flash-lite`) with deterministic local fallback
- **Testing:** Vitest (`npm test`)

---

## Local Development

```bash
# 1. Install dependencies
npm ci

# 2. Configure local environment
cp .env.example .env

# 3. Push schema & seed demo workspace (demo@paisatrack.in / demo1234)
npx prisma db push
npm run db:seed

# 4. Start local dev server (http://localhost:3000)
npm run dev
```

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js dev server on port `3000` |
| `npm run build` | Run `prisma generate && next build` |
| `npm test` | Run Vitest unit & integration test suite |
| `npm run db:push` | Sync Prisma schema to SQLite |
| `npm run db:seed` | Seed demo account (`demo@paisatrack.in` / `demo1234`) |
| `npm run db:studio` | Open Prisma Studio |

---

## Environment Variables

Configure locally in `.env` or on the server via Dockge `.env` / GitHub Actions `APP_ENV_VARS` secret:

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | `file:/app/data/trackly.db` (Docker) / `file:./dev.db` (local) | SQLite connection string |
| `APP_NAME` | `Trackly` | Display title across UI and health endpoint |
| `GEMINI_API_KEY` | *(empty)* | Google AI Studio key for AI chat & Receipt OCR (optional; falls back to local engine) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID for chat & vision OCR |
| `ENABLE_DEMO_LOGIN` | `false` (Docker) / `true` (`.env.example`) | Show or hide the one-click Demo Workspace login CTA |
| `ALLOW_SIGNUPS` | `true` | Set to `false` to disable new user registrations |
| `SESSION_SECRET` | — | Optional secret for deployment configs |

---

## Deployment & Release Workflow

Auto-provisioned and deployed via [`syshcndr/infra`](https://github.com/syshcndr/infra) (**GitHub Actions → GHCR → Mac mini Dockge → Cloudflare Tunnel**):

- **Persistent Storage:** `compose.yaml` mounts a per-stack named Docker volume (`trackly-data:/app/data`) and sets `DATABASE_URL=file:/app/data/trackly.db`, keeping `dev` and `prod` SQLite databases isolated and intact across redeploys.
- **Deploy to Dev:** Push to `dev` → builds `linux/amd64` Docker image, pushes `:v<run>` & `:dev` to GHCR, and deploys to https://dev-trackly.jishuyadav.com.
- **Promote to Prod (Recommended):** Open and merge a PR from `dev` → `main` → triggers zero-rebuild promotion (`:dev` → `:prod`) to https://trackly.jishuyadav.com while keeping `main` and `dev` in sync.
- **Rollback Prod:** Run **Actions → Build & Deploy trackly → Run workflow** with `action: promote-prod` and `image_tag: v<previous-run>`.
