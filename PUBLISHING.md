# Space Tracker — Build & Publish Guide

Your app exists in three forms, all from the same code:

1. **Website / PWA** — `index.html` + `styles.css` + `app.js` (the source of truth you edit)
2. **Android app** — `android/` folder (a real Android Studio project, ready for Google Play)
3. **iOS app** — not added yet (requires a Mac — see below)

---

## Editing the app

Always edit the files in the project **root**: `index.html`, `styles.css`, `app.js`, `icons/`.
Then push your changes into the app build with:

```bash
npm run sync
```

This copies the web files into `www/` and syncs them into the Android project.

---

## A. Run it as a website / installable PWA

Open a terminal in this folder and run:

```bash
npx http-server -p 3700 -c-1 .
```

Visit `http://localhost:3700`. In Chrome or Edge you'll see an **Install** icon in the
address bar — that installs Space Tracker as an app on your computer or phone.

> Tip: just double-clicking `index.html` mostly works, but some browsers block the live
> data (NASA/ISS APIs) over `file://`. Running the server above avoids that.

---

## B. Publish to the Google Play Store (works on your Windows PC)

**You need:**
- [Android Studio](https://developer.android.com/studio) (free)
- A Google Play Developer account — **$25, one time** → https://play.google.com/console

**Steps:**
1. Sync the latest web code:  `npm run sync`
2. Open the Android project:   `npm run open:android`  (opens Android Studio)
3. Let Android Studio finish downloading the Android SDK / Gradle the first time.
4. In Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle (.aab)**.
   - Create a new "keystore" when prompted and **keep that file + passwords safe forever**
     (you need it for every future update).
5. Upload the resulting `.aab` file in the Play Console, fill in the store listing
   (description, screenshots, privacy policy), and submit for review.

App identity is already set:
- **App name:** Space Tracker
- **Package / App ID:** `com.spacetracker.app`  (change in `capacitor.config.json` if you want)

---

## C. Publish to the Apple App Store (requires a Mac)

iOS apps **cannot be built on Windows** — Apple requires macOS + Xcode. When you have a Mac:

```bash
npm install @capacitor/ios
npx cap add ios
npm run sync
npx cap open ios          # opens Xcode
```

Then in Xcode: set your signing team, **Product → Archive**, and upload via the Organizer.
You'll also need an **Apple Developer account — $99/year** → https://developer.apple.com

> No Mac? Alternatives: a Mac-in-the-cloud service (MacStadium, MacinCloud), or a
> cross-platform CI like Codemagic / Ionic Appflow that builds iOS for you.

---

## Updating the icon / splash

Replace the artwork in `icons/icon.svg`, then run:

```bash
npm run icons
```

This regenerates the web icons and all Android launcher icons + splash screens.

---

## Quick reference

| Command | What it does |
|---|---|
| `npm run sync` | Copy web code → `www/` → Android project |
| `npm run open:android` | Open the Android app in Android Studio |
| `npm run icons` | Regenerate all app icons & splash screens |
| `npx http-server -p 3700 -c-1 .` | Run the website locally |
