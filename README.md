# LEDGER

Trading journal and prop firm money tracker: React + Supabase + a Windows MT5 worker.

## Features
- **Overview**: net P&L chart (7, 30, 90 days, all), win rate, profit factor, averages, drawdown, results by instrument, best and worst day, and habits from your notes.
- **Journal**: search and filters, hand-logged trades, CSV export. Tap a trade to record why you entered, setup, feeling, mistakes and lesson.
- **Calendar**: daily, weekly and monthly P&L.
- **Accounts and Journeys**: connect MT5 accounts and track prop challenges.
- **Finance**: expenses, payouts and a ring chart of net cash profit.
- **Alerts**: TP, SL and closed-trade alerts while the app is open.

## How it fits together
The web app (Vercel) reads from Supabase. The worker (your Windows PC) reads MT5 and writes to Supabase. Data already synced stays available when the worker is off.

## Requirements
Node.js, Python, Git, MetaTrader 5 (Windows), and Supabase, GitHub and Vercel accounts.

## Setup
1. **Database**: create a Supabase project. In the SQL editor run these once, in order:
   `supabase/schema.sql`, `supabase/grants.sql`, `supabase/manual-trades.sql`, `supabase/trade-notes.sql`
2. **Encryption key**: `python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"`. Save it privately. This is `MT5_KEY`, not your MT5 password.
3. **Edge function**, from the project folder:
   ```
   npx supabase login
   npx supabase link --project-ref YOUR_REF
   npx supabase secrets set MT5_KEY=your_key
   npx supabase functions deploy connect-account
   ```
4. **Web app**: in `web/`, copy `.env.example` to `.env`, fill in the project URL and anon key, then `npm install` and `npm run dev`. Create your account and confirm the email.
5. **Connect MT5** on the Accounts tab with login, server and **investor** password. It shows "pending" until the worker runs.
6. **Worker**: in `worker/`, run `pip install -r requirements.txt`, then create `start-worker.bat`:
   ```
   @echo off
   cd /d "%~dp0"
   set "SUPABASE_URL=https://YOUR_REF.supabase.co"
   set "SUPABASE_SERVICE_ROLE_KEY=your_service_role_key"
   set "MT5_KEY=your_key"
   set "POLL_SECONDS=60"
   python worker.py
   pause
   ```
   Double-click to run. To start it at login, put a shortcut to it in the `shell:startup` folder (Win+R).

## Hosting
1. Push to a private GitHub repository.
2. In Vercel import it, set Root Directory to `web`, and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. In Supabase set Authentication > URL Configuration > Site URL to the Vercel address.
4. Turn off new sign-ups under Authentication > Sign In / Providers.

Later updates: `npm run build` in `web/`, then `git add .`, `git commit`, `git push`. Vercel redeploys by itself.

## Security
- `.gitignore` should list `node_modules/`, `dist/`, `.env`, `.env.*`, `!.env.example`, `*.bat`, `.vercel/`, `__pycache__/`.
- Never put the service role key or `MT5_KEY` in the web app, GitHub, a chat or a shared zip.
- Changing `MT5_KEY` means connecting your MT5 accounts again, and updating the worker.

## Troubleshooting
| Problem | Fix |
|---|---|
| "permission denied for table" | Run the matching SQL file from step 1 |
| Blank page on Vercel | Check both variables, then redeploy |
| Account stays "pending" | Start the worker |
| Account shows "error" | Check login, server, investor password, `MT5_KEY` and that MT5 is installed |
| Git push denied (403) | Sign in with the account that owns the repository |

## Known limits
- MT5 times are broker server time, stored as if UTC, so times and alert delays can be off by the broker's offset.
- The worker only syncs while the PC is on. More accounts means longer delays.
- After downtime, only trades closed in about the last 24 hours create alerts.
- Money is assumed to be USD. Starting balance is taken from the first deposit.

## Not built yet
Closed-app push notifications, notification preferences, automatic payout detection, receipt and chart screenshot uploads, AI insights, account snapshots, sync and audit logs, rate limiting, drawdown rule tracking, settings screen, account archive or disconnect, and tests.
