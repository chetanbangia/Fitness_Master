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

- **Daily logging** with one-handed bottom sheets: food (91 Indian and common foods with calories and
  macros, or custom), water/tea/coffee, alcohol (type, peg size 30/60 ml, count, ABV, converted to
  standard drinks), smoking, workouts (36 exercises, duration, intensity, converted to calories via MET),
  other activities, and a daily check-in for sleep, mood, stress and weight.
- **Health score 0–100** each day from nutrition, hydration, activity, sleep, alcohol and smoking.
  Anything not logged is left out instead of counting as zero.
- **Insights**: weekly/monthly/3-month trends, comparison with the previous period, WHO-style guidance
  (150 active min/week, ≤10 standard drinks/week, 7–9 h sleep) and patterns such as
  "you sleep 1.2 h less after drinking days".
- **Apple Health sync** through an iOS Shortcut. The Health Auto Export app also works.
- **Invite-only**: the first account becomes the admin, and everyone else needs an invite code.
- **Admin panel**: stats, users (search/filter, edit, enable/disable, make admin, reset password,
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
npx prisma db push        # create tables
npm run seed              # food + exercise lists
npm run dev               # http://localhost:4000

# Terminal 3: web app
cd frontend
npm install
echo NEXT_PUBLIC_API_URL=http://localhost:4000 > .env.local
npm run dev               # http://localhost:3000
```

Open http://localhost:3000. The first account you create becomes the **admin**.

To try it on your iPhone over Wi-Fi, run `npm run dev -- -H 0.0.0.0` in `frontend/`, open
`http://<your-PC-IP>:3000`, and set `NEXT_PUBLIC_API_URL` and the backend `CORS_ORIGINS` to use your PC's IP.

## Deploy

Put this folder in a **GitHub repo** first; both Render and Vercel deploy from GitHub.

### 1. Backend + database on Render
1. Render dashboard → **New → Blueprint** → choose the repo. It reads `render.yaml` and creates
   **vitals-api** and the **vitals-db** Postgres database.
2. When asked for `CORS_ORIGINS`, enter your Vercel URL (you can set it after step 2; any
   `*.vercel.app` preview URL is also allowed once one Vercel URL is listed).
3. On each deploy the API runs migrations, seeds the food/exercise lists and starts.
   Check that `https://<your-api>.onrender.com/healthz` returns `{"ok":true}`.

> **Free vs paid on Render:** a free web service sleeps after ~15 min idle and takes up to a minute to wake,
> which makes the iPhone Shortcut time out, and free Postgres databases expire. `render.yaml` therefore
> uses the small paid plans. Check current prices at render.com/pricing. To stay free, you can use a free
> Postgres from Neon or Supabase for `DATABASE_URL` instead.

### 2. Frontend on Vercel
1. Vercel → **Add New → Project** → import the repo.
2. **Root Directory:** `frontend`.
3. Environment variable `NEXT_PUBLIC_API_URL` = `https://<your-api>.onrender.com`.
4. Deploy. Then go back to Render and set `CORS_ORIGINS` to the Vercel URL, e.g. `https://vitals-xyz.vercel.app`.

### 3. First run
1. Open the Vercel URL on your iPhone in **Safari** → **Share → Add to Home Screen**.
2. Create your account. Do this right away, because the first account becomes the admin.
3. Profile → fill in age, height, weight and goals.
4. Admin → Invites → **New invite** → share the code with friends.
5. Set up the iPhone sync: see [shortcut/README.md](shortcut/README.md).

## How the score works

| Part | Weight | 100 points when… |
|---|---|---|
| Nutrition | 20% | calories within ~10–15% of your goal |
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
| `POST /health/sync` (header `X-API-Key`) | Apple Health data from the Shortcut |
| `GET/POST/PATCH/DELETE /catalog/foods…`, `/catalog/exercises…` | master lists (edit = admin) |
| `/admin/stats`, `/admin/users…`, `/admin/invites…` | admin panel |
