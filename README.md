# LEDGER

Trading journal and prop firm money tracker: React + Supabase + a Windows MT5 worker.

## Setup
1. **Supabase**: create a project and run `supabase/schema.sql` in the SQL editor.
2. **Key**: `python -c "import os,base64;print(base64.b64encode(os.urandom(32)).decode())"`. Use the same value in steps 3 and 5. Keep it secret.
3. **Edge function**:
   `supabase link --project-ref YOUR_REF`
   `supabase secrets set MT5_KEY=...`
   `supabase functions deploy connect-account`
4. **Web**: in `web/`, copy `.env.example` to `.env`, fill in the URL and anon key, then `npm install && npm run dev`. On Vercel set root to `web` and add both variables.
5. **Worker** (Windows with MT5 installed): in `worker/`, `pip install -r requirements.txt`, set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `MT5_KEY` and optionally `POLL_SECONDS`, then `python worker.py`.

Never put the service role key in the web app. Use investor passwords only.

## Known limits
- MT5 deal times are broker server time, stored as if UTC. Times, detection delay and the 24h alert window can be off by your broker's offset.
- One worker switches between accounts in turn, so more accounts means longer delays.
- Money is assumed to be USD.

## Not built yet
Closed-app push notifications, other alert types and notification preferences, automatic payout detection, receipt uploads, account snapshots, sync run and audit logs, rate limiting, analytics breakdowns and filters, drawdown rules, profile/settings screens, account archive/disconnect, and tests.
