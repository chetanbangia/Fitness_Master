# Vitals: daily health tracker

A private, iPhone-friendly web app for you and a few friends. Log what you eat and drink,
alcohol (pegs), cigarettes, workouts and other activities. It syncs steps, distance and sleep
from the iPhone Fitness/Health app and turns all of it into a daily **health score** with insights.
It includes an **admin panel** to manage everyone.

```
iPhone (Safari, added to Home Screen) ──► Vercel: Next.js app (frontend/)
iPhone Shortcut (nightly Health sync) ──► Render: Express API (backend/) ──► Render PostgreSQL
```

| Folder | What | Hosted on |
|---|---|---|
| `frontend/` | Next.js 16 + Tailwind: Today, Insights, Profile, Admin | Vercel |
| `backend/` | Node 22 + Express 5 + Prisma 6 + PostgreSQL | Render |
| `shortcut/` | How to build the iOS Shortcut for Apple Health sync | – |

## Features

- **Daily logging** with one-handed bottom sheets: food (109 Indian and common foods, including full and half plate combos like rajma chawal and kadhi chawal, with calories and
  macros, or custom), water/tea/coffee, alcohol (type, peg size 30/60 ml, count, ABV, converted to
  standard drinks), smoking, workouts (36 exercises, duration, intensity, converted to calories via MET),
  other activities, and a daily check-in for sleep, mood, stress and weight.
- **Health score 0–100** each day from nutrition, hydration, activity, sleep, alcohol and smoking.
  Anything not logged is left out instead of counting as zero.
- **Insights**: weekly/monthly/3-month trends, comparison with the previous period, WHO-style guidance
  (150 active min/week, ≤10 standard drinks/week, 7–9 h sleep) and patterns such as
  "you sleep 1.2 h less after drinking days".
- **Body & energy model**: resting burn (Mifflin-St Jeor BMR) plus workouts and iPhone active energy gives your
  daily burn, energy balance (kcal/day) and expected weight change per week. Also tracks a protein target
  (0.83 g/kg, more if you train), heavy drinking days (6+ drinks), weight trend, logging streak, and leads with
  the one area to focus on.
- **iPhone Fitness sync** (Apple Health): a guided **Connect** page (Today → Connect iPhone Fitness) with
  copy-ready steps and a live "Connected" check. Steps, distance, Move calories, floors, weight and
  workouts arrive through a free iOS Shortcut or the Health Auto Export app. Today shows Move and
  step progress against your goals.
- **Members and a separate admin dashboard**: members (e.g. Chetan and Nilesh) each log their own day and see
  only their own analysis. The admin is a dashboard-only login at **/admin**: it never logs data, isn't counted
  as a member, and has its own Log out so you can switch to a member account.
- **Private group**: members join when the admin adds their email
  (with a password, or Google-only), or with an invite code.
- **Continue with Google** (optional): anyone the admin has added signs in with their Gmail, no password needed.
  Everyone can change their password in Profile, and Google-only accounts can set one.
- **Admin panel**: stats, this week's score for every member, users (search/filter, edit, enable/disable, reset password,
  reset sync key, delete, view their health if they allow it), invites (share via WhatsApp),
  and editing the food and exercise lists.
- **iPhone-first UI**: safe areas for the Dynamic Island and home bar, bottom tab bar, bottom sheets,
  large touch targets, dark mode, and an installable home-screen app (PWA).

## Run locally (Windows / Mac)

Needs Node 20+. No Postgres install is needed, because the backend can start an embedded one.

```bash
# Terminal 1: database
cd backend
npm install
npm run db:local          # local Postgres on port 5433 (leave running)

# Terminal 2: API
cd backend
cp .env.example .env      # already points at the local DB
npx prisma migrate deploy # create tables
npm run seed              # food + exercise lists
npm run dev               # http://localhost:4000

# Terminal 3: web app
cd frontend
npm install
echo NEXT_PUBLIC_API_URL=http://localhost:4000 > .env.local
npm run dev               # http://localhost:3000
```

Open http://localhost:3000 for members and http://localhost:3000/admin for the admin dashboard.
On an empty database the first account you create becomes the admin login; or create accounts with
`BOOTSTRAP_ACCOUNTS` (below) and run `npm run seed`.

To try it on your iPhone over Wi-Fi, run `npm run dev -- -H 0.0.0.0` in `frontend/`, open
`http://<your-PC-IP>:3000`, and set `NEXT_PUBLIC_API_URL` and the backend `CORS_ORIGINS` to use your PC's IP.

## Deploy

The setup is free: the database on **Neon**, the API on **Render**, the web app on **Vercel**. All
three deploy from this GitHub repo and redeploy on every push to `main`.

### 1. Database on Neon (free)
This repo is already linked to a Neon project in **AWS Asia Pacific (Singapore)** (see `.neon`, which is
git-ignored), with the tables and food lists in place. To get its connection string:

1. Install the Neon CLI (`npm i -g neon`), run `neon login`, then from the repo root:
   `neon env pull --file backend/.env.neon` (git-ignored; your local `backend/.env` is left alone).
2. In `backend/.env.neon`, use **`DATABASE_URL_UNPOOLED`** (the direct connection). Prisma migrations
   need it, not the pooled `DATABASE_URL`. You can also copy it from the Neon console: **Connect** →
   **Connection pooling off**.
3. If it ends with `&channel_binding=require`, remove that part, then add `&connect_timeout=15` (gives
   the database time to wake up). Keep this string for step 2.

Starting from scratch instead: neon.com → **New project** in Singapore, then the same steps.

Neon's free plan has 1 GB of storage (years of logs for a few people) and 100 compute hours a month.
The database sleeps after 5 minutes without use and wakes in under a second, so it doesn't run out.

### 2. API on Render (free)
1. Render dashboard → **New → Blueprint** → choose the repo. It reads `render.yaml` and creates
   **vitals-api** (free plan, Singapore).
2. Fill in the values it asks for:
   - `DATABASE_URL`: the Neon string from step 1.
   - `CORS_ORIGINS`: your Vercel URL. Put `https://localhost` for now and change it after step 3.
   - `BOOTSTRAP_ACCOUNTS`: the starting accounts, created if they don't exist yet. Separate accounts
     with `;`, as `Name | email | password | admin`. Leave the password empty for a Google-only account
     and leave off `| admin` for a normal member. Example:
     `Admin | admin@example.com | <password> | admin; Chetan | <email> | <password>; Nilesh | <email> | <password>`.
     Existing accounts are never changed, so passwords changed in the app stay changed.
   - `GOOGLE_CLIENT_ID`: optional, turns on "Continue with Google" (see below). Leave it empty for now.
3. The build installs, compiles, runs the database migrations and adds the food and exercise lists.
   When it's live, `https://vitals-api-….onrender.com/healthz` returns `{"ok":true}`.

> **Free plan:** the API sleeps after ~15 minutes without requests and takes about a minute to wake,
> so the first open of the day is slow and an iPhone sync can time out. To keep it awake, set the GitHub
> repo variable `VITALS_API_URL` (Settings → Secrets and variables → Actions → Variables) to the API URL.
> `.github/workflows/keep-awake.yml` then pings it every 10 minutes without touching the database.
> Or switch the service to Render's Starter plan.

### 3. Web app on Vercel (free)
1. Vercel → **Add New → Project** → import the repo.
2. **Root Directory:** `frontend` (Vercel detects Next.js).
3. Environment variable `NEXT_PUBLIC_API_URL` = `https://vitals-api-….onrender.com` (no slash at the end).
4. **Deploy**. Then go back to Render → vitals-api → Environment and set `CORS_ORIGINS` to the Vercel URL,
   e.g. `https://vitals-xyz.vercel.app`. Vercel preview URLs (`*.vercel.app`) are allowed too.

### 4. Google sign-in (optional)
1. Go to console.cloud.google.com → create a project (any name).
2. **APIs & Services → OAuth consent screen**: choose **External**, fill in app name and your email, and
   publish it (or add your friends' Gmails as test users).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorized JavaScript origins: your Vercel URL, e.g. `https://vitals-xyz.vercel.app` (and `http://localhost:3000` for local testing)
   - Authorized redirect URIs: `https://vitals-xyz.vercel.app/auth/google` (and `http://localhost:3000/auth/google`)
4. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) into `GOOGLE_CLIENT_ID` on Render.
   No client secret is needed. The "Continue with Google" button appears once it's set.

To let someone new in: Admin → Users → **+ Add** → their name and Gmail → "Google" → **Add & share**.
They open the app and tap **Continue with Google**. An account that already has a password links to Google
automatically the first time its owner signs in with the same Gmail.

### 5. First run
1. Open the Vercel URL on your iPhone in **Safari** → **Share → Add to Home Screen**.
2. Log in with an account from `BOOTSTRAP_ACCOUNTS`. The admin dashboard is at `/admin`.
   Change any password you also used locally: Profile → Sign-in → Password.
3. Each member fills in age, height, weight and gender on first login.
4. Set up the iPhone sync: Profile → iPhone Fitness (see [shortcut/README.md](shortcut/README.md)).

## How the score works

| Part | Weight | 100 points when… |
|---|---|---|
| Nutrition | 20% | calories within ~10–15% of your goal (75%) and protein target met (25%) |
| Activity | 25% | 30+ active minutes and/or step goal reached |
| Sleep | 15% | within your goal −0.5 h / +1.5 h |
| Alcohol | 15% | 0 drinks (1 std = 80, 2 = 60, ≤4 = 35, more = 10) |
| Smoking | 15% | 0 cigarettes (≤2 = 60, ≤5 = 40, ≤10 = 20, more = 0) |
| Hydration | 10% | fluid goal reached |

1 standard drink = 10 g of pure alcohol = ml × ABV% × 0.789 ÷ 10. A 60 ml peg of 42.8% whisky ≈ 2 standard drinks.
Rules live in `backend/src/analysis.ts` and are easy to tweak.

*This is a personal tracking tool, not medical advice.*

## API overview

| Route | Purpose |
|---|---|
| `POST /auth/register`, `/auth/login`, `GET /auth/status` | accounts (invite-only) |
| `GET /me`, `PATCH /me/profile`, `POST /me/password`, `GET/POST /me/api-key…` | own account |
| `POST /logs/{food,drink,alcohol,smoking,exercise,other}`, `DELETE /logs/:type/:id` | logging |
| `PUT /logs/checkin`, `GET /logs/day?date=` | daily check-in, one day's entries |
| `GET /analysis/summary?days=1\|7\|14\|30\|90&end=YYYY-MM-DD` | scores, trends, insights |
| `GET/POST /health/sync/:key` (or `POST /health/sync` with header `X-API-Key`) | Apple Health data from the iPhone |
| `GET/POST/PATCH/DELETE /catalog/foods…`, `/catalog/exercises…` | master lists (edit = admin) |
| `/admin/stats`, `/admin/users…`, `/admin/invites…` | admin panel |
