# Mobile App (Expo + Expo Router)

`apps/mobile` is the React Native (Expo) app for Customers, Home Chefs (Sellers) and Delivery
Partners. The Admin role uses the web dashboard only.

## Tech stack

- Expo SDK 52 + Expo Router 4
- TypeScript (strict)
- `expo-secure-store` for access and refresh tokens
- `expo-location` for customer discovery (2 KM nearby kitchens) and rider location pings
- `expo-camera` configured in `app.json` for upcoming live-camera KYC and dish photo capture

## Configuration

Copy `apps/mobile/.env.example` to `apps/mobile/.env` and set the API gateway URL reachable from
your device:

| Device | `EXPO_PUBLIC_API_GATEWAY_URL` |
| --- | --- |
| Android emulator | `http://10.0.2.2:8080` |
| iOS simulator | `http://127.0.0.1:8080` |
| Physical phone | `http://<your-laptop-LAN-IP>:8080` (same Wi-Fi) |

The backend API gateway must be running on port `8080` (`http://localhost:8080/health` returns 200).

## Run

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
$pnpm = "$env:APPDATA\npm\pnpm.cmd"
Copy-Item apps\mobile\.env.example apps\mobile\.env
& $pnpm --filter @ghar-ka-khana/mobile start
```

Then scan the QR code with Expo Go (Android) or press `a` for Android emulator / `i` for iOS
simulator. Typecheck with:

```powershell
& $pnpm --filter @ghar-ka-khana/mobile typecheck
```

## Implemented flows

- **Authentication**: login (email or 10-digit mobile + password) using bearer tokens stored in
  SecureStore, automatic refresh-token retry, logout.
- **Registration**: Customer / Home chef / Delivery partner with client-side validation.
- **Dual verification**: mobile OTP and email OTP with resend and development OTP display.
- **Terms & Conditions**: reads the active versioned legal document for the role and accepts it.
- **Customer**: profile onboarding (dietary preference, optional gender/date of birth), GPS
  permission and nearby kitchen discovery via `GET /location/sellers/nearby`, recent orders.
- **Seller**: kitchen ONLINE/OFFLINE toggle via `PATCH /sellers/me/kitchen-status`, order list with
  accept/reject, start preparing and mark ready for pickup.
- **Delivery**: ONLINE/OFFLINE toggle via `PATCH /delivery/status`, rider location ping via
  `POST /location/rider/ping` immediately on going online and every 25 seconds, available and active
  orders, accept delivery, pickup/out-for-delivery/delivered transitions with 4-digit customer OTP,
  and Google Maps navigation links.
- **Admin**: mobile app shows a short notice to use the admin web dashboard.

## Known next steps

- Live-camera photo upload for seller KYC, rider KYC and dishes (the Cloudinary signed upload flow
  requires `expo-camera` capture + `POST /auth/photos/sign` + Cloudinary upload).
- Customer cart/order placement and custom meal request/bidding UI.
- Wallet, payouts, coupons, support calling and realtime Socket.IO order updates.
