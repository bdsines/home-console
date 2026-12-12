# FridgeDash — Family Kitchen Dashboard for iPad (Tauri v2)

A touch-first family dashboard built with **Tauri v2 + Rust + React + Tailwind**, designed for a kitchen fridge iPad (9th Gen, iPadOS 16.5) and compiled into an **unsigned `.ipa`** via GitHub Actions for permanent sideloading with **TrollStore** (no local Xcode or $99/yr Apple Developer account required).

## Features
- **Family Calendar (Google OAuth2):** Color-coded Agenda & 7-Day Week views across all selected family calendars, auto-refreshed every 5 minutes.
- **Google Photos Picker + Local Offline Cache:** Scan a QR code from your phone (or tap on the iPad) to pick family photos from Google Photos. Selected photos are downloaded and cached locally on the iPad so URLs never expire and slideshows work offline.
- **Weather (Open-Meteo, no API key):** Current temp, feels-like, humidity, wind, 5-day forecast strip, and tap-to-expand 12-hour forecast. Defaults to °F (toggleable to °C in Settings).
- **Kitchen Appliance Polish:** Auto-idle Fullscreen Photo Frame screensaver (with clock, temp, and next event overlay) + scheduled Night Dim mode.

---

## 1. Test Locally on Your Mac (No Xcode Needed)
```bash
npm install
npm run tauri dev
```

## 2. Build the iPad `.ipa` via GitHub Actions (Free)
1. Push this `fridge-dash` folder to a GitHub repository (`main` branch).
2. Open the **Actions** tab on GitHub → **Build Unsigned iPad IPA (TrollStore)** → wait ~6–10 minutes.
3. Download the **`FridgeDash-iPad-unsigned`** artifact (contains `FridgeDash-iPad-unsigned.ipa`).

## 3. Permanently Sideload on iPad 9th Gen (iPadOS 16.5) with TrollStore
1. Install **TrollStore** on your iPadOS 16.5 iPad following [ios.cfw.guide/installing-trollstore](https://ios.cfw.guide/installing-trollstore/).
2. Transfer or download `FridgeDash-iPad-unsigned.ipa` onto the iPad (AirDrop, Safari download, or Files).
3. Tap the `.ipa` → **Share › TrollStore** → **Install**. It will stay installed permanently with **no 7-day expiration**.

## 4. Set Up Google OAuth (Calendar + Photos Picker)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g., `FridgeDash`).
2. Enable both APIs under **APIs & Services › Library**:
   - **Google Calendar API**
   - **Google Photos Picker API**
3. Configure **OAuth consent screen** (External → Testing) and add your Gmail address under **Test users**.
4. Go to **Credentials › Create Credentials › OAuth client ID**:
   - Application type: **Desktop app**
   - Copy the **Client ID** and **Client Secret**.
5. Open **FridgeDash › Settings › Google & Photos**, paste your Client ID & Client Secret, and tap **Sign in with Google**.
6. Once connected:
   - Toggle which family calendars to display.
   - Tap **+ Pick Google Photos** and scan the QR code with your phone to choose family photos.

## 5. Lock It onto Your Fridge
- **Settings › Display & Brightness › Auto-Lock → Never**
- **Settings › Accessibility › Guided Access → On**, open FridgeDash, triple-click the Home button to lock it in kiosk mode.
