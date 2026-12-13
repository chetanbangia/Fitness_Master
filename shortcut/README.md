# iPhone → Vitals sync (iOS Shortcut)

Apple Health data never leaves the iPhone by itself, so a small Shortcut reads today's numbers
from the Health app (the Fitness app writes into it) and sends them to Vitals. It's free, and
no App Store app is needed.

The easiest way is in the app: **Today → Connect iPhone Fitness** (or **Profile → iPhone Fitness**).
That page has these steps with your URL and key ready to copy, and turns green when the first
data arrives. This file is the same guide for reference.

You need two things from that page:
- **Sync URL**, e.g. `https://vitals-api.onrender.com/health/sync`
- **Your API key**, which starts with `ht_`

## 1. Build the shortcut (about 5 minutes)

Open **Shortcuts** → **+** → name it **Vitals Sync**. Add these actions in order:

| # | Action | Settings |
|---|--------|----------|
| 1 | **Find Health Samples** | Type: **Steps** · Filter: *Start Date is today* |
| 2 | **Calculate Statistics** | **Sum** of *Health Samples* → rename variable `Steps` |
| 3 | **Find Health Samples** | Type: **Walking + Running Distance** · *Start Date is today* |
| 4 | **Calculate Statistics** | **Sum** → `Distance` (make sure the unit is km) |
| 5 | **Find Health Samples** | Type: **Active Energy** · *Start Date is today* |
| 6 | **Calculate Statistics** | **Sum** → `Energy` |
| 7 | **Find Health Samples** | Type: **Flights Climbed** · *Start Date is today* |
| 8 | **Calculate Statistics** | **Sum** → `Flights` |
| 9 | **Find Health Samples** *(optional)* | Type: **Sleep** · Filter: *End Date is today* and *Value is Asleep* |
| 10 | **Calculate Statistics** *(optional)* | **Sum** → `Sleep` (Shortcuts gives hours) |
| 11 | **Format Date** | *Current Date* · Format **Custom** `yyyy-MM-dd` (so the day is right in any time zone) |
| 11b | **Dictionary** | `date` → Formatted Date · `steps` → Steps · `distance_km` → Distance · `active_energy_kcal` → Energy · `flights` → Flights · `sleep_hours` → Sleep |
| 12 | **Get Contents of URL** | URL: your **Sync URL** · Method **POST** · Headers: `X-API-Key` = your key · Request Body **JSON** → *Dictionary* |
| 13 | **Show Notification** *(optional)* | `Vitals synced ✓` |

Tap ▶ to run it once. iOS will ask for Health access, so tap **Allow**. The Connect page should
now show **Connected**.

## 2. Run it automatically every night

**Shortcuts → Automation → + → Time of Day** → 10:30 PM, **Daily** → **Run Immediately**
(turn off *Notify When Run* if you like) → pick **Vitals Sync**.

For updates during the day, add a second automation: **App → WhatsApp** (or any app you open
often) **→ Is Opened → Run Immediately → Vitals Sync**.

> iPhone keeps Health data encrypted while the phone is **locked**, so a run at 3 AM can fail.
> Pick a time you're usually still using your phone. Sending the same day twice is safe:
> it just updates that day.

## Sharing with friends

After it works, open the shortcut → **Share → Copy iCloud Link** → send it to friends. When they
add it, they replace the API key in step 12 with **their own** key from their Profile page.
Never share your own key: anyone with it can write health data into your account.

## What gets synced (iPhone 16 without Apple Watch)

| Metric | Field | Notes |
|---|---|---|
| Steps | `steps` | counted by the phone in your pocket |
| Walking + running distance | `distance_km` | |
| Active energy | `active_energy_kcal` | estimated by iPhone (Move ring) |
| Flights climbed | `flights` | |
| Sleep | `sleep_hours` | only if you use Sleep Schedule / Sleep Focus |
| Weight | `weight_kg` | only if you enter it in Health |
| Workout minutes | `exercise_minutes` | from workouts recorded in Fitness or another app |
| Workouts | `workouts` | each workout becomes an entry on Today, marked *Fitness app* (Auto Export app, or see below) |

Heart rate, HRV and VO₂ max need an Apple Watch.

## Alternative: Health Auto Export app

If you'd rather not build the shortcut, the **Health Auto Export** app (App Store; its REST API
automations need the paid upgrade) can POST to the same URL automatically, in the background,
including **workouts**. Automations → REST API → your Sync URL, header `X-API-Key: <your key>`,
format JSON, Health Metrics (Step Count, Walking + Running Distance, Active Energy, Flights Climbed,
Weight) plus **Workouts**, date range Today, every hour. The server understands its JSON format.

## Sending workouts yourself

The sync URL also accepts a `workouts` list. Re-sending the same workout updates it instead of
adding a copy:

```json
{ "date": "2026-12-13", "steps": 8123,
  "workouts": [{ "name": "Outdoor Walk", "start": "2026-12-13 07:30",
                 "duration_min": 32, "calories_kcal": 150, "distance_km": 3.1 }] }
```

## Test it from a computer

```bash
curl -X POST https://YOUR-API.onrender.com/health/sync \
  -H "X-API-Key: ht_xxx" -H "Content-Type: application/json" \
  -d '{"date":"2026-12-13","steps":8123,"distance_km":5.4,"active_energy_kcal":420}'
```
