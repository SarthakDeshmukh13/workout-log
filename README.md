# Workout Log

**Live app:** https://sarthakdeshmukh13.github.io/workout-log/

A phone app for logging gym workouts (machines, sets, reps, weights in kg or lb) and body measurements. It installs to your home screen, works offline, and keeps all data on your phone.

## What's in this folder

| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The app itself |
| `manifest.webmanifest`, `icons/` | App name and icons used when it's added to the home screen |
| `sw.js` | Makes the app open without internet |
| `vendor/xlsx.full.min.js` | Builds the Excel exports, bundled so it works offline |

No personal data is stored in these files. Your workouts live only on your phone.

## Put it online (one time, about 5 minutes, from a laptop)

The app needs an `https://` address. Both options below are free.

**Option A: Netlify**
1. Unzip this folder.
2. Make a free account at netlify.com, open **Netlify Drop** (app.netlify.com/drop) and drag the unzipped `workout-log` folder onto the page.
3. Netlify gives you a link like `https://something.netlify.app`. Under Site settings you can rename it, e.g. `sarthak-workout-log.netlify.app`.

**Option B: GitHub Pages**
1. Create a new repository on github.com (e.g. `workout-log`).
2. Use **Add file → Upload files** and upload everything inside this folder (keep the `icons` and `vendor` folders).
3. Go to **Settings → Pages**, set Source to **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute your app is at `https://<your-username>.github.io/workout-log/`.

## Install on your iPhone

1. Open your link in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open **Workout Log** from the home screen icon. It opens full screen like any other app.

## Move your existing data in

1. In the Claude version of your Workout Log, go to **Machines → Back up your data → ↓ Backup file (.json)** and save the file to Files.
2. Open the **installed** app (from the home screen icon, not Safari: the two keep separate storage), go to **Machines → Your data → Restore from backup** and pick the file.

## Cloud sync (Supabase)

If `config.js` has a Supabase project URL and anon/publishable key, the Machines tab shows **Account & sync**. Sign in once in each place you use the app (home screen app, Safari, a new phone) and they all show the same log. Changes save to the phone instantly and upload when you're online; when the app opens it downloads anything newer. If the same log is edited in two places while offline, the most recent save wins.

The database needs one table, `workout_logs` (`user_id` uuid primary key → `auth.users`, `data` jsonb, `updated_at` timestamptz), with row-level security so each user can only read and write their own row.

## Keep your data safe

Data is stored on the phone only. Tap **↓ Back up** (Machines tab) every week or two and keep the file in iCloud Drive. The app reminds you on the Workouts tab if it's been more than 14 days. Deleting the home screen app deletes its data, so back up first.

## Updating the app later

Replace the changed files on Netlify/GitHub, and change `VERSION` at the top of `sw.js` (e.g. `wl-v1` → `wl-v2`). Phones pick up the new version the next time the app is opened twice.

## Opening it automatically when a workout starts

In your Shortcuts automation, the **Open URLs** action should open:

`webapp://sarthakdeshmukh13.github.io/workout-log/`

Use `webapp://`, not `https://`. An `https://` link opens Safari, which keeps its own separate storage on iPhone, so your log looks empty there. The `webapp://` link opens the installed home screen app (iOS 16.4 or later). Apple doesn't document this scheme, so it could change in a future iOS update.
