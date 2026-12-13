# Family Console — Kitchen Dashboard for iPad (Tauri v2)

A touch-first family dashboard built with **Tauri v2 + Rust + React + Tailwind**, designed for a kitchen fridge iPad (9th Gen, iPadOS 16.5) and compiled into an **unsigned `.ipa`** via GitHub Actions for permanent sideloading with **TrollStore** (no local Xcode or $99/yr Apple Developer account required).

## Features
- **One-Tap Google Sign-In (OAuth2 PKCE):** Credentials are baked in at build time via GitHub Actions Secrets — users just tap **Sign in with Google** in Settings.
- **Family Calendar:** Color-coded Agenda & 7-Day Week views across all selected Google calendars, auto-refreshed every 5 minutes.
- **Google Photos Picker + Local Offline Cache:** Scan a QR code from your phone (or tap on the iPad) to pick family photos from Google Photos. Selected photos are downloaded and cached locally on the iPad so URLs never expire and slideshows work offline.
- **Weather (Open-Meteo, no API key):** Current temp, feels-like, humidity, wind, 5-day forecast strip, and tap-to-expand 12-hour forecast. Defaults to °F (toggleable to °C in Settings).
- **Kitchen Appliance Polish:** Auto-idle Fullscreen Photo Frame screensaver (with clock, temp, and next event overlay) + scheduled Night Dim mode.

---

## 1. Create Your Google OAuth Client ID (One-Time)
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g., `family-console`).
2. Enable both APIs under **APIs & Services › Library**:
   - **Google Calendar API**
   - **Google Photos Picker API**
3. Configure **Google Auth Platform › Branding / Audience**:
   - App name: `Family Console`
   - Audience: **External** (Testing mode)
   - Under **Test users**, add every family Gmail address that will sign in.
4. Go to **Google Auth Platform › Clients › Create client**:
   - Application type: **Desktop app**
   - Name: `Family Console iPad`
   - Copy the **Client ID** (`xxxx.apps.googleusercontent.com`) and **Client Secret** (`GOCSPX-...`).

## 2. Add Secrets to GitHub Actions (Keeps Credentials Out of Git & UI)
With your `personal` zsh profile active:
```zsh
gh secret set GOOGLE_CLIENT_ID -R bdsines/home-console
gh secret set GOOGLE_CLIENT_SECRET -R bdsines/home-console
```
*(Or add them in GitHub under **Settings › Secrets and variables › Actions › New repository secret**.)*

## 3. Build & Sideload on iPad 9th Gen (iPadOS 16.5)
1. Push to `main` (or manually trigger **Build Unsigned iPad IPA (TrollStore)** in the **Actions** tab).
2. Download the **`FamilyConsole-iPad-unsigned`** artifact (`FamilyConsole-iPad-unsigned.ipa`).
3. Install **TrollStore** on iPadOS 16.5 ([ios.cfw.guide/installing-trollstore](https://ios.cfw.guide/installing-trollstore/)), open the `.ipa` in TrollStore, and tap **Install** (permanent, no 7-day expiry).
4. Open **Family Console › Settings › Google & Photos › Sign in with Google**.

## 4. Test Locally on Your Mac (No Xcode Needed)
```zsh
GOOGLE_CLIENT_ID="your-id" GOOGLE_CLIENT_SECRET="your-secret" npm run tauri dev
```
