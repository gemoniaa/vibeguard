# VibeGuard demo-app (intentionally vulnerable)

Next.js 14 + Supabase invoice/checkout app. **Do not deploy publicly.**

## Baseline misconfigurations

| # | Issue | Location |
|---|---|---|
| 1 | Secret exposed via `NEXT_PUBLIC_` (dummy value) | `.env.example` |
| 2 | No RLS / policies on `profiles`, `invoices` | `supabase/01_initial.sql` |
| 3a | Mass assignment (`role` writable) | `app/api/profile/route.js` |
| 3b | IDOR, no ownership check | `app/api/invoices/[id]/route.js` |
| 4 | Trusts client `price`, no quantity validation, no rate limit | `app/api/checkout/route.js` |
| 5 | No security headers | `next.config.mjs` |

## Setup (Windows 11, PowerShell)

```powershell
cd demo-app
npm install
copy .env.example .env.local
npm run dev
```

Optional: create a free Supabase project, run `supabase/01_initial.sql` in the SQL editor,
and put your URL and keys in `.env.local`. The auditor (Step 2) works without a database.
