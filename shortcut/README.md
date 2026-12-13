# iPhone → Vitals

## Easiest: import from the Health app (free, about a minute)

No Shortcut and no app to install. On the iPhone:

1. Open the **Health** app and tap your **photo** at the top right.
2. Scroll to the bottom → **Export All Health Data** → **Export**, and wait while it gets ready.
3. **Save to Files** → **Save**.
4. In Vitals: **Profile → iPhone Health → Choose the export file**, and pick `export.zip`.

Vitals reads the file on the phone and saves the daily totals for the past year: steps, distance,
Move calories, floors, exercise minutes, weight and workouts. Only those totals are sent; the file
stays on the phone. Steps counted by both an iPhone and an Apple Watch aren't added twice. Repeat
whenever you want fresh numbers (weekly is plenty); importing again just updates the same days.

## Automatic sync (advanced)

The rest of this guide sets up automatic syncing instead, for people who want it.


Apple Health data never leaves the iPhone by itself, so the phone sends today's numbers (the
Fitness app writes them into Health) to Vitals. Use the free Shortcut below or the Health Auto
Export app.

The easiest way is in the app: **Profile → iPhone Fitness** (or **Today → Connect iPhone Fitness**).
That page has these steps with your link ready to copy, and turns green when the first data
arrives. On a computer it shows a QR code that opens the page on your iPhone.

## Your sync link

Everything goes through one personal link:

```
https://YOUR-API/health/sync/ht_xxxxxxxx
```

The `ht_…` part is your key, so there are **no headers or JSON to set up**. Open the link in
Safari to check it: it says *Your link works* and saves nothing. Anyone with the link can send
data to your account, so don't share it. **Create a new link** on the Connect page if it leaks.

## 1. Build the shortcut (about 3 minutes)

Open **Shortcuts** → **+** → name it **Vitals Sync**. Add these actions in order:

| # | Action | Settings |
|---|--------|----------|
| 1 | **Find Health Samples** | Type: **Steps** · Filter: *Start Date is today* |
| 2 | **Calculate Statistics** | **Sum** |
| 3 | **Find Health Samples** | Type: **Walking + Running Distance** · *Start Date is today* |
| 4 | **Calculate Statistics** | **Sum** (unit km) |
| 5 | **Find Health Samples** | Type: **Active Energy** · *Start Date is today* |
| 6 | **Calculate Statistics** | **Sum** |
| 7 | **Get Contents of URL** | Paste the *Shortcut link* from the Connect page, then tap after each `=` and insert the matching Statistics result |

The Shortcut link looks like this (the `tz` makes late-night syncs count for the right day):

```
https://YOUR-API/health/sync/ht_xxx?tz=Asia%2FKolkata&steps=[Statistics]&km=[Statistics 2]&kcal=[Statistics 3]
```

Leave the method as **GET**. Nothing else needs setting. Tap ▶ to run it once and **Allow**
Health access. The Connect page then shows **Connected**.

Optional extras use the same pattern: `&floors=` (Flights Climbed), `&sleep=` (hours),
`&weight=` (kg).

## 2. Run it automatically

**Shortcuts → Automation → + → Time of Day** → 10:30 PM, **Daily** → **Run Immediately**
(turn off *Notify When Run* if you like) → pick **Vitals Sync**.

For updates during the day, add a second automation: **App → WhatsApp** (or any app you open
often) **→ Is Opened → Run Immediately → Vitals Sync**.

> iPhone keeps Health data encrypted while the phone is **locked**, so a run at 3 AM can fail.
> Pick a time you're usually still using your phone. Sending the same day twice is safe:
> it just updates that day.

## Running Vitals on your own computer (not deployed)

An iPhone can't open `localhost`. Run both servers on the computer, keep the iPhone on the
**same Wi-Fi**, and open the Connect page on the computer: scan its QR code with the iPhone.
The app then uses the computer's Wi-Fi address (e.g. `http://192.168.1.80`) everywhere,
including in your sync link. If the phone can't load it, allow **Node.js** through Windows
Firewall (private networks). Syncs only arrive while the computer is on and the phone is on that
Wi-Fi; deploy the API for syncing from anywhere.

## What gets synced (iPhone 16 without Apple Watch)

| Metric | Link name | JSON field | Notes |
|---|---|---|---|
| Steps | `steps` | `steps` | counted by the phone in your pocket |
| Walking + running distance | `km` | `distance_km` | |
| Active energy | `kcal` | `active_energy_kcal` | estimated by iPhone (Move ring) |
| Flights climbed | `floors` | `flights` | |
| Sleep | `sleep` | `sleep_hours` | only if you use Sleep Schedule / Sleep Focus |
| Weight | `weight` | `weight_kg` | only if you enter it in Health |
| Workout minutes | `exercise` | `exercise_minutes` | from workouts recorded in Fitness or another app |
| Workouts | | `workouts` | each workout becomes an entry on Today, marked *Fitness app* |

Heart rate, HRV and VO₂ max need an Apple Watch.

## Alternative: Health Auto Export app

The **Health Auto Export** app (App Store; its REST API automations need the paid upgrade) syncs
in the background, including **workouts**. Automations → REST API → paste your sync link (no
headers), format JSON, Health Metrics (Step Count, Walking + Running Distance, Active Energy,
Flights Climbed, Weight) plus **Workouts**, date range Today, every hour. The server understands
its JSON format.

## Sending JSON yourself

The link also accepts a JSON `POST`, including a `workouts` list. Re-sending the same workout
updates it instead of adding a copy. The older `POST /health/sync` with an `X-API-Key` header
still works too.

```bash
curl -X POST https://YOUR-API/health/sync/ht_xxx -H "Content-Type: application/json" \
  -d '{"date":"2026-12-13","steps":8123,"distance_km":5.4,"active_energy_kcal":420,
       "workouts":[{"name":"Outdoor Walk","start":"2026-12-13 07:30","duration_min":32,"calories_kcal":150}]}'
```
