# Remote Access & Free Deployment Guide

This project currently runs on your Windows laptop. All backend services and web apps run as local processes on these ports:

| App | Local URL | Purpose |
| --- | --- | --- |
| Customer web | `http://localhost:3000` | Customers: browse kitchens, order, profile, terms |
| Seller web | `http://localhost:3001` | Home chefs: kitchen, menu, orders, KYC |
| Admin web | `http://localhost:3002` | Admin master dashboard (web only) |
| API gateway | `http://localhost:8080` | Backend entry point (internal; called by web apps) |
| Mobile app | Not built yet (Phase 5) | React Native + Expo app for Customer / Seller / Delivery |

The web apps call `/api/*` on their own origin. Next.js rewrites `/api/*` to the local API gateway (`http://127.0.0.1:8080`), so when you expose a web app over the internet, you normally only need to expose that web app's port.

---

## Option 1 — Instant free public URL (Cloudflare Quick Tunnel)

Cloudflare Quick Tunnel is free, needs no account, and gives you a temporary `https://...trycloudflare.com` URL. The URL changes every time you run it.

### Step 1: Download `cloudflared.exe` once

Open **PowerShell** and run:

```powershell
cd $env:USERPROFILE\Downloads
Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile "cloudflared.exe"
```

### Step 2: Share one web app

Keep your local apps running, then open a **new PowerShell window** and run ONE of these commands:

```powershell
# Share Admin dashboard (port 3002)
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3002

# Share Customer web (port 3000)
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3000

# Share Seller web (port 3001)
& "$env:USERPROFILE\Downloads\cloudflared.exe" tunnel --no-autoupdate --protocol http2 --url http://localhost:3001
```

Or use the helper script from the project folder:

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
powershell -ExecutionPolicy Bypass -File scripts\share-web.ps1 -Port 3000
```

**If the `trycloudflare.com` URL says "site can't be reached" or DNS error:** use `--protocol http2` (already included in the commands and helper script above). The default `quic` mode can fail to resolve on some home networks.

Cloudflared prints a URL like `https://something-random.trycloudflare.com`. Open that URL on your phone or send it to a friend. Keep the PowerShell window open while the tunnel is active; press `Ctrl + C` to stop sharing.

### Important safety notes

- Do **not** share the Admin dashboard URL publicly without changing the admin password first. The default admin password was shared in chat earlier.
- Because your laptop runs everything, the public URL stops working when the laptop sleeps, shuts down, or you close the tunnel window.
- The free Quick Tunnel URL is random and temporary. For a permanent URL, use the deployment options below.
- For realtime Socket.IO features, the mobile app / direct gateway URL may also need its own tunnel (`--url http://localhost:8080`) and `NEXT_PUBLIC_GATEWAY_URL` updated in the web app `.env.local`.

---

## Option 2 — Permanent free hosting (recommended for a real launch)

| Part | Free service | Notes |
| --- | --- | --- |
| Customer / Seller / Admin web | **Vercel** (free Hobby plan) | Deploy each Next.js app as a separate project from the same GitHub repo. Set `API_GATEWAY_URL` to your deployed gateway URL. |
| Backend microservices + API gateway | **Render** / **Railway** / **Oracle Cloud Always Free** / **Google Cloud Run** | Deploy the 6 NestJS services (one web service each). Set the same root `.env` values in the hosting dashboard. |
| Database + PostGIS | **Supabase** (already configured) | Free tier is enough for development/small launch. |
| Redis | **Upstash** (already configured) | Free tier is enough for OTP, cache, and rate limits. |
| Mobile app | **Expo** (EAS Build) | Built in Phase 5. Android/iOS builds can be installed from EAS or shared via Expo Go during development. |

### Stable domain with Cloudflare Named Tunnel

If you want a stable URL like `admin.yourdomain.com`, you need:

1. A free Cloudflare account.
2. A domain name (domains are paid; Cloudflare Registrar has low-cost options).
3. A named tunnel in the Cloudflare Zero Trust dashboard pointing to `http://localhost:3002` (or `3000` / `3001`).

### Before deploying to production

1. Change the admin password.
2. Replace all development secrets in the hosting provider's environment variables (JWT secrets, encryption key, hash pepper, internal service token, admin password, Upstash token, Supabase password).
3. Set `CORS_ALLOWED_ORIGINS` to your deployed web URLs.
4. Set `API_GATEWAY_PUBLIC_URL`, `CUSTOMER_WEB_URL`, and service URLs to the deployed URLs.
5. Turn off `OTP_DEV_MODE` and configure email/SMS/Cloudinary/Razorpay keys for production.

---

## Quick checklist for a free demo today

- [ ] Backend services running (`http://localhost:8080/health` returns 200)
- [ ] Web apps running on ports 3000 / 3001 / 3002
- [ ] Download `cloudflared.exe`
- [ ] Start a Quick Tunnel for the app you want to demo
- [ ] Open the printed `https://...trycloudflare.com` URL on your phone
- [ ] Stop the tunnel after the demo

The mobile app will be built in **Phase 5** with Expo Router, one codebase and role-based UI for Customer, Seller, and Delivery Partner.
