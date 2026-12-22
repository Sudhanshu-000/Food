# Remote Access & Free Deployment Guide

The project currently runs on your Windows laptop. Backend services and web apps run as local
processes on these ports:

| App | Local URL | Purpose |
| --- | --- | --- |
| Customer web | `http://localhost:3000` | Customers: browse kitchens, order, profile, terms |
| Seller web | `http://localhost:3001` | Home chefs: kitchen, menu, orders, KYC |
| Admin web | `http://localhost:3002` | Admin master dashboard (web only) |
| Delivery web | `http://localhost:3003` | Delivery partners: KYC, online toggle, order workflow |
| API gateway | `http://localhost:8080` | Backend entry point (internal; called by web apps) |
| Mobile app | In progress (`apps/mobile`) | Expo + Expo Router app for Customer / Seller / Delivery |

Web apps call `/api/*` on their own origin. Next.js rewrites `/api/*` to the local API gateway
(`http://127.0.0.1:8080`), so exposing a web app over the internet normally requires exposing only
that web app's port.

The current public and local URLs are listed in `PUBLIC-URLS.txt` in the repo root.

---

## Option 1 - Instant free public URL (Cloudflare Quick Tunnel)

Cloudflare Quick Tunnel is free, needs no account, and provides a temporary
`https://...trycloudflare.com` URL. The URL changes every time it starts and only works while the
tunnel process and laptop stay on.

### Step 1: Download `cloudflared.exe` once

```powershell
cd $env:USERPROFILE\Downloads
Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile "cloudflared.exe"
```

### Step 2: Share a web app

Keep local apps running, then open a **new PowerShell window** and run one of these:

```powershell
# Admin dashboard (port 3002) - change the admin password first
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3002

# Customer web (port 3000)
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3000

# Seller web (port 3001)
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3001

# Delivery web (port 3003)
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3003
```

Or use the helper script from the project folder:

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
powershell -ExecutionPolicy Bypass -File scripts\share-web.ps1 -Port 3000
```

**If the `trycloudflare.com` URL gives a DNS error:** use `--protocol http2` (already included
above). The default `quic` mode can fail on some home networks.

Cloudflared prints a URL like `https://something-random.trycloudflare.com`. Open it on a phone or
share it. Keep the PowerShell window open while the tunnel is active; press `Ctrl + C` to stop.

### Important safety notes

- Do **not** share the Admin dashboard URL publicly without changing the admin password first.
- Because the laptop runs everything, the public URL stops when the laptop sleeps/shuts down or the
  tunnel window closes.
- Quick Tunnel URLs are random and temporary. Use the options below for a permanent URL.
- For realtime Socket.IO features, the mobile app / direct gateway URL may also need a tunnel
  (`--url http://localhost:8080`) and `NEXT_PUBLIC_GATEWAY_URL` updated in web app `.env.local`.

---

## Option 2 - Permanent free hosting (recommended for launch)

| Part | Free service | Notes |
| --- | --- | --- |
| Customer / Seller / Admin / Delivery web | **Vercel** (free Hobby plan) | Deploy each Next.js app as a separate project from the same GitHub repo. Set `API_GATEWAY_URL` to the deployed gateway URL. |
| Backend microservices + API gateway | **Render** / **Railway** / **Oracle Cloud Always Free** / **Google Cloud Run** | Deploy the 6 NestJS services (one web service each). Use the same root `.env` values in the hosting dashboard. |
| Database + PostGIS | **Supabase** (already configured) | Free tier is sufficient for development/small launch. |
| Redis | **Upstash** (already configured) | Free tier is sufficient for OTP, cache and rate limits. |
| Mobile app | **Expo** (EAS Build) | Android/iOS builds from EAS or Expo Go during development. |

### Stable domain with Cloudflare Named Tunnel

For a stable URL such as `admin.yourdomain.com` you need:

1. A free Cloudflare account.
2. A domain name (paid; Cloudflare Registrar has low-cost options).
3. A named tunnel in the Cloudflare Zero Trust dashboard pointing to `http://localhost:3002`
   (or `3000` / `3001` / `3003`).

### Before deploying to production

1. Change the admin password.
2. Replace all development secrets in hosting environment variables (JWT secrets, encryption key,
   hash pepper, internal service token, admin password, Upstash token, Supabase password).
3. Set `CORS_ORIGINS` to your deployed web URLs.
4. Set `API_GATEWAY_PUBLIC_URL`, `CUSTOMER_WEB_URL` and service URLs to deployed URLs.
5. Turn off `OTP_DEV_MODE` and configure email/SMS/Cloudinary/Razorpay keys for production.

---

## Quick checklist for a free demo today

- [ ] Backend services running (`http://localhost:8080/health` returns 200)
- [ ] Web apps running on ports 3000 / 3001 / 3002 / 3003
- [ ] `cloudflared.exe` downloaded
- [ ] Quick Tunnel started for the app(s) you want to demo with `--protocol http2`
- [ ] Public URLs saved in `PUBLIC-URLS.txt`
- [ ] Open the `https://...trycloudflare.com` URL on a phone and verify `/login` and `/api/health`
- [ ] Stop tunnels after the demo (or update `PUBLIC-URLS.txt` when tunnel URLs change)
