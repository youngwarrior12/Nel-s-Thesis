# UMaT Thesis Checker — standalone app

Two pieces, run separately:

- **`backend/`** — Flask API. Handles premium unlock codes, the free/premium
  status per student, and proxies the AI writing-quality check to Claude
  (keeping your API key off the browser).
- **`frontend/`** — the React app (Vite), what students actually see.

## 1. Backend (Flask)

In PyCharm:

1. Open the `backend/` folder (or the whole `thesis-checker-app` folder — PyCharm
   will let you mark `backend` as a source root, or you can just `cd` into it
   in the terminal, either works).
2. **Set up a Python interpreter** if PyCharm hasn't already: it usually
   prompts you to create a virtual environment the first time you open a
   `.py` file with no interpreter configured. Accept that, or set one up
   manually via *Settings → Project → Python Interpreter*.
3. Open PyCharm's built-in terminal (*View → Tool Windows → Terminal*) and run:

   ```bash
   cd backend
   pip install -r requirements.txt
   ```

4. Set your secrets as environment variables before running (don't hardcode
   them in `app.py` if this will ever be public — e.g. on GitHub). As of the
   Postgres migration, `DATABASE_URL` is required even for local runs —
   there's no more local SQLite fallback (see Section 4.1 for getting a
   Neon connection string):

   ```bash
   export DATABASE_URL="postgresql://user:password@ep-xxxx.region.aws.neon.tech/dbname?sslmode=require"
   export ADMIN_PASSPHRASE="pick-something-only-you-know"
   export ANTHROPIC_API_KEY="sk-ant-..."      # from console.anthropic.com
   ```

   (On Windows/PowerShell: `$env:DATABASE_URL="..."` etc. Or set them in
   PyCharm's Run Configuration under *Environment variables* so you don't
   have to retype them each time.)

5. Run it — either `python app.py` in the terminal, or right-click `app.py`
   in PyCharm and choose **Run**. You should see it listening on
   `http://localhost:5000`. Tables get created automatically in your Neon
   database the first time it runs — that's where codes and unlock status
   live now, instead of a local file.

## 2. Frontend (React + Vite)

This part is JavaScript, not Python, but you can still run it fine from
PyCharm's terminal — you don't need any special plugin, just Node.js
installed on your machine ([nodejs.org](https://nodejs.org), get the LTS version).

1. Open a **second** terminal tab in PyCharm (keep the backend running in the first).
2. ```bash
   cd frontend
   npm install
   npm run dev
   ```
3. It'll print a local URL, normally `http://localhost:5173` — open that in
   your browser. That's the app.

If you deploy the backend somewhere other than `localhost:5000` later, set
`VITE_API_BASE` (e.g. in a `frontend/.env` file: `VITE_API_BASE=https://your-backend-url`)
so the frontend knows where to send requests.

## 3. Setting up Paystack (Mobile Money + card subscriptions)

This is what actually charges students via MTN MoMo, Telecel Cash, AirtelTigo
Money, or card — Stripe (mentioned earlier in older notes) does **not**
support Ghanaian Mobile Money, which is why this app uses Paystack instead.

1. **Create an account** at [paystack.com](https://paystack.com) — sign up,
   verify your email, log in.
2. **Get your test secret key** — Dashboard → Settings (gear icon, bottom
   left) → API Keys & Webhooks → copy the **Secret Key** under "Test Mode"
   (starts with `sk_test_...`). Test mode lets you build and check everything
   works before any real money moves — Paystack even gives you fake MoMo/card
   numbers for this. You'll switch to the **Live** secret key later, once
   you've completed Paystack's account verification (usually ID + some basic
   business info — required before real charges are allowed).
3. **Create a subscription Plan** — Dashboard → sidebar → **Payments** →
   **Plans** → **Create Plan**. Fill in:
   - Name: e.g. "UMaT Thesis Checker Monthly"
   - Amount: `10` (GHS) — or whatever you're charging
   - Interval: `Monthly` (Paystack doesn't have a "termly" option — monthly
     or quarterly are the closest built-in choices)
   
   Save it, then copy the **Plan Code** shown (starts with `PLN_...`).
4. **Set your environment variables** before running the backend (same
   pattern as `ADMIN_PASSPHRASE` and `ANTHROPIC_API_KEY` earlier):

   ```powershell
   $env:PAYSTACK_SECRET_KEY="sk_test_..."
   $env:PAYSTACK_PLAN_CODE="PLN_..."
   $env:PAYSTACK_AMOUNT_PESEWAS="1000"   # 1000 = GHS 10.00 — must match your Plan's amount, in pesewas
   python app.py
   ```

5. **Test it** — with your test key active, go through the app's "Subscribe"
   flow. Paystack's checkout page has a toggle for "Test Mode" payment
   details — use their documented test MoMo numbers/OTP (listed in
   [Paystack's test docs](https://paystack.com/docs/payments/test-payments/))
   rather than a real phone number, so nothing real gets charged.

### About the webhook

`backend/app.py` includes a `/api/paystack/webhook` endpoint that Paystack
calls automatically when a subscription renews, fails, or gets cancelled —
this keeps a student's access accurate over time without them needing to
revisit the app.

**This only works once your backend is deployed to a real, public URL** —
Paystack can't reach `localhost` on your PC. Until then, the app still works
for the *first* payment (verified via the `/api/paystack/verify` check when
the student is redirected back), it just won't automatically catch a
cancelled or failed renewal later. Once you deploy, register the webhook URL
(`https://your-backend-url/api/paystack/webhook`) in Paystack's dashboard
under Settings → API Keys & Webhooks.

## 4. Deploying for real — Neon (database) + Render (backend) + Vercel (frontend)

This moves the app off your PC onto real, public URLs students can reach
from anywhere. Do these roughly in order, since each later step needs
something from the one before it.

### 4.1 Neon — your production database

The backend now runs on Postgres instead of SQLite (SQLite was a single file
on your PC, which doesn't work once the backend runs on a server you don't
control the disk of).

1. Go to **[neon.tech](https://neon.tech)**, sign up, create a new project.
2. On your project's dashboard, find the **Connection String** (sometimes
   labelled "Connection Details") — copy the one that looks like:
   `postgresql://user:password@ep-xxxx.region.aws.neon.tech/dbname?sslmode=require`
3. That whole string is your `DATABASE_URL`. Keep it somewhere safe — you'll
   paste it into Render in a moment, and you can also use this same string to
   run the backend locally from now on (no more separate local SQLite file).

### 4.2 GitHub — push your latest code

Render and Vercel both deploy *from* GitHub, so make sure everything above
(the Postgres rewrite, Procfile, etc.) is committed and pushed:

In PyCharm: **Git → Commit** (write a message like "Migrate to Postgres for
deployment"), then **Git → Push**.

### 4.3 Render — the backend

1. Go to **[render.com](https://render.com)**, sign up (can use your GitHub
   account to sign in, which also makes connecting the repo easier).
2. **New → Web Service**.
3. Connect your GitHub account if prompted, then select your
   `thesis-checker-app` repository.
4. Fill in the settings:
   - **Root Directory:** `backend`
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `gunicorn app:app`
   - **Instance Type:** Free is fine to start
5. Under **Environment Variables**, add every one of these (same values
   you've been using locally):
   - `DATABASE_URL` — the Neon connection string from step 4.1
   - `ADMIN_PASSPHRASE`
   - `ANTHROPIC_API_KEY`
   - `PAYSTACK_SECRET_KEY`
   - `PAYSTACK_PLAN_CODE_MONTHLY`
   - `PAYSTACK_AMOUNT_MONTHLY_PESEWAS`
   - `PAYSTACK_PLAN_CODE_QUARTERLY`
   - `PAYSTACK_AMOUNT_QUARTERLY_PESEWAS`
   - `FRONTEND_URL` — leave as a placeholder for now (e.g.
     `https://placeholder.com`), you'll come back and fix this after step
     4.4 once you know your real Vercel URL
6. Click **Create Web Service**. Render will build and deploy — watch the
   logs; once it says something like "Running" with no red errors, copy the
   URL Render gives your service (looks like
   `https://umat-thesis-checker.onrender.com`).
7. **Check it worked:** visit `https://your-render-url.onrender.com/api/health`
   in a browser — you should see `{"ok": true, "db": "connected"}`. If you
   see an error instead, it'll usually tell you which environment variable
   is missing or wrong.

### 4.4 Vercel — the frontend

1. Go to **[vercel.com](https://vercel.com)**, sign up (GitHub sign-in
   recommended, same reasoning as Render).
2. **Add New → Project**, select your `thesis-checker-app` repository.
3. Vercel will ask for the **Root Directory** — set it to `frontend`. It
   should auto-detect Vite and fill in the build settings correctly
   (Build Command `npm run build`, Output Directory `dist`) — leave those as
   detected.
4. Under **Environment Variables**, add:
   - `VITE_API_BASE` = your Render backend URL from step 4.3 (e.g.
     `https://umat-thesis-checker.onrender.com`)
5. Click **Deploy**. Once it finishes, Vercel gives you a URL like
   `https://umat-thesis-checker.vercel.app` — that's the real, live app.

### 4.5 Connect the two — go back and fix FRONTEND_URL

Now that you know your real Vercel URL:

1. Back in Render, go to your service → **Environment**.
2. Update `FRONTEND_URL` to your actual Vercel URL from step 4.4.
3. Render will automatically redeploy with the new value.

This matters because it's what Paystack redirects students back to after
they pay — without it pointing to the right place, the "verify payment and
unlock" step after checkout won't land where it should.

### 4.6 Register the Paystack webhook (now possible!)

Back on `localhost`, the webhook couldn't work because Paystack couldn't
reach your PC. Now that the backend has a real public URL, register it:

1. Paystack dashboard → **Settings → API Keys & Webhooks**.
2. Set the **Webhook URL** to: `https://your-render-url.onrender.com/api/paystack/webhook`
3. Save.

This is what keeps subscriptions accurate automatically over time (renewals,
failed payments, cancellations) without a student needing to revisit the app.

### 4.7 Swap to live Paystack keys when you're ready for real money

Everything above can run with your **test** Paystack key
(`sk_test_...`) — nothing real gets charged. When you're ready to accept
real payments: complete Paystack's account verification, then update
`PAYSTACK_SECRET_KEY` on Render to your `sk_live_...` key and use your
live-mode Plan codes instead.

### A note on Render's free tier

Render's free web services "spin down" after periods of inactivity and take
10-30 seconds to wake back up on the next request — the first student to
visit after a quiet spell will see a slow load. Fine for testing and early
use; if that becomes a problem once real students depend on it, Render's
paid tier removes the spin-down.

## What's still manual

There's no automatic matching between "a student paid" and "they got
notified" beyond what Paystack's webhook now handles (which unlocks their
account automatically). What's still genuinely manual: admin-issued codes
(via the admin panel) remain a fallback path for cases outside the normal
Paystack flow — e.g. a student who paid you directly and needs a manual
unlock. That's fine at this scale; nothing more to build unless you want to
remove that fallback entirely.
