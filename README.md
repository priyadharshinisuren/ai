# ShopOn

A live-shopping mobile app inspired by the live-auction + short-video shopping
format: live show discovery, short-video feed, live selling rooms with
real-time auctions, shop grid, cart, and checkout.

## Windows quick start (easiest)

1. **Delete any old unzipped copy first** (or rename it `app-old`) — mixing
   old and new folders causes blank-page / "Missing script" errors.
2. Unzip the download. Avoid keeping the project inside OneDrive if you
   can (e.g. use `C:\dev\app`) — OneDrive sync can lock files and slow
   installs badly.
3. Open the unzipped `app` folder and **double-click
   `run-shopon-web.bat`**. It checks Node is installed, runs
   `npm install` on first run, then starts the web app and opens your
   browser (http://localhost:8081). Keep that window open; Ctrl+C stops.
   For phone instead, double-click `run-shopon-mobile.bat` and scan the
   QR code with Expo Go.

Prefer PowerShell? Older PowerShell does **not** accept `&&` — run one
command per line, from the root `app` folder (not `apps\mobile`):

```powershell
cd C:\dev\app
npm install
npm run dev:web
```

Requires Node.js 20+ from https://nodejs.org. If the browser shows an
old blank page, hard-refresh with Ctrl+Shift+R.

## Design / branding

ShopOn branding (from the owner's logo + reference screenshots): hot-pink
primary (`#f4005f`), white background, near-black text, rounded cards.
Tagline: **Every Win Matters** — the "Watch on ShopOn" banner
(`apps/mobile/assets/shopon-banner.png`) shows on the sign-in screen,
the Home hero strip, and the Sell tab.
Design tokens live in `apps/mobile/src/theme.ts`; logo/icon/splash assets
(cropped from the supplied logo) are in `apps/mobile/assets/` and wired in
`app.json`. The live room keeps a dark stage behind video/chat.

Bottom navigation: **Home** (search, category tiles — For You / Trading
Cards / Sneakers / Electronics — banner hero, and live show cards; tap one
to enter the live room) · **Explore** (Feed / Shop segment toggle) ·
**Sell** (center +; seller dashboard + go-live for sellers, become-a-seller
for buyers) · **Cart** · **Account** (profile with Buyer/Seller badge,
Help & Legal, sign out).

## Sign-in, demo accounts & backend endpoint

Open **Account → Switch account** (or sign out) for the ShopOn sign-in
screen:

- **Buyer / Seller login selector** — pink segmented control at the top
  of the auth card. Registering as Seller asks for a shop name and creates
  a seller profile; logging in from the wrong tab returns
  `403 "This is a Buyer account. Switch to Buyer login."` (or vice versa).
  Seller login lands on the Sell dashboard, Buyer login on Home.
- **Email/Password Login & Register** — real JWT auth in real mode
  (`EXPO_PUBLIC_USE_MOCKS=false`): `POST /auth/login` / `/auth/register`
  (both accept `accountType`), tokens in expo-secure-store, auto-refresh
  on 401. See "Auth (JWT)" and "Buyer & Seller accounts".
- **Quick Switch Demo Accounts** — Demo Seller (Seller badge) / Priya /
  Arjun (Buyer badges). In real mode selecting one performs a real login
  with the seeded demo credentials (below); in mock mode it's an instant
  local identity + role switch, no backend needed.
- **Backend API Endpoint (Mobile / LAN)** — type a LAN URL
  (e.g. `http://192.168.1.7:4000`) and **Apply**, or **Use Railway Cloud**
  (placeholder `CLOUD_API_URL` in `src/lib/settings.ts` — replace with
  your deployed service URL), or **Reset Default** (back to
  `EXPO_PUBLIC_API_URL`). The saved endpoint is persisted and read by
  `src/lib/api.ts` and `src/lib/socket.ts`, so you can point a phone at a
  LAN or cloud API without rebuilding. Mock mode needs no backend.

Monorepo layout:

```
apps/mobile   Expo + React Native + TypeScript (expo-router)
apps/api      NestJS modular monolith + Prisma + Socket.IO
docker-compose.yml   Postgres 16 + Redis 7 for local dev
```

See `../ARCHITECTURE.md` for the full architecture plan this scaffold follows.

## Quick start

Prerequisites: Node 20+, Docker (for Postgres/Redis), Expo Go app on your
phone (or an iOS/Android simulator) for mock mode. **Real live video needs
a development build** — LiveKit's native WebRTC module is not in Expo Go
(see "Live video (LiveKit)" below).

```bash
npm install            # installs both workspaces (lockfile included)
```

> Verified end-to-end on 2026-12-19 (Node 24): clean install, API +
> mobile typecheck, `expo-doctor` 18/18, Prisma migrate + seed against
> Postgres 16, API endpoints, Socket.IO smoke tests (chat/bid and
> auction closing), and `expo export` Android bundle. If you previously
> hit an `ERESOLVE` peer conflict mentioning `expo@54`, pull this
> version — `@config-plugins/react-native-webrtc` is pinned to `13.0.0`
> (the SDK 54-compatible release; 15.x requires Expo ≥56) and
> `@expo/vector-icons` to `~15.0.3`. No `--legacy-peer-deps` needed.

### Mobile app (works standalone on mock data)

```bash
cp apps/mobile/.env.example apps/mobile/.env   # optional; defaults are fine
npm run dev:mobile
```

Scan the QR code with Expo Go. The app runs entirely on the mock data layer
in `apps/mobile/src/data/mock.ts` until you point it at the API.

### Web (browser)

```bash
npm run dev:web        # or: npm run dev:mobile, then press w
```

Opens the app in your browser (Expo web, usually http://localhost:8081).
Everything renders and works — Home, Explore, sign-in, dashboard, live
room chat/bids — except real LiveKit video, which is native-only: on web
the live stage shows the demo/fallback placeholder. Auth tokens are stored
in browser local storage on web (native builds use the keychain/keystore
via expo-secure-store). Web support needs `react-native-web`, `react-dom`,
and `@expo/metro-runtime` (already in `apps/mobile/package.json`); without
them the browser shows a blank white page.

### Deploy to Vercel (web app)

The Expo web build is a static site and deploys to Vercel as-is.
`vercel.json` at the repo root (`app/`) already contains the settings:
install `npm install`, build `npm run build:web`
(= `expo export --platform web` in `apps/mobile`), output
`apps/mobile/dist`, and an SPA rewrite so expo-router deep links
(e.g. `/explore`, `/live/123`) load `index.html`.

**Important:** only the web frontend goes on Vercel. The NestJS API +
PostgreSQL + Redis backend does **not** run on Vercel — host it
separately (Railway + Neon — see "Deploy backend" below) and point the web app at it.

Environment variables (Vercel project → Settings → Environment Variables):

| Variable | Demo deploy (no backend) | With deployed API |
|---|---|---|
| `EXPO_PUBLIC_USE_MOCKS` | `true` | `false` |
| `EXPO_PUBLIC_API_URL` | (not needed) | `https://<your-domain>.up.railway.app` |

`EXPO_PUBLIC_*` values are baked in at build time — after changing
them, redeploy.

#### Option 1: GitHub import

1. Push this `app/` folder to a GitHub repo.
2. vercel.com → Add New → Project → import the repo.
3. Settings (mostly auto-detected from `vercel.json`):
   - Root Directory: `./` (the folder containing `vercel.json`)
   - Framework Preset: Other
   - Install Command: `npm install`
   - Build Command: `npm run build:web`
   - Output Directory: `apps/mobile/dist`
4. Add `EXPO_PUBLIC_USE_MOCKS=true` under Environment Variables.
5. Deploy. You get a `https://<project>.vercel.app` URL.

#### Option 2: Vercel CLI (from your PC)

Run in PowerShell, one line at a time, from the `app` folder
(e.g. `C:\dev\app`):

```powershell
npm install -g vercel
cd C:\dev\app
vercel
vercel --prod
```

The first `vercel` run asks you to log in and link/create the project
(accept the defaults; root directory is the current folder). Set
`EXPO_PUBLIC_USE_MOCKS=true` in the Vercel dashboard, then run
`vercel --prod` again so it is baked into the production build.

### Deploy backend: Railway + Neon (API + Postgres)

The web app goes on Vercel (above); the NestJS API goes on
[Railway](https://railway.com) and Postgres on [Neon](https://neon.com).
Everything in the repo is already prepared — `Dockerfile`,
`docker-entrypoint.sh`, `railway.json` (healthcheck `GET /health`,
restart on failure) and `.dockerignore` at the `app/` root. They do not
conflict with `vercel.json`: Vercel builds the frontend, Railway builds
the API image from the same folder. On every container start the API
runs `prisma migrate deploy` (applies pending migrations; a no-op when
up to date), then starts the server on Railway's injected `PORT`.

**No Redis needed yet:** the API does not use Redis at runtime (only
TODO comments mention it), so don't create/pay for a Redis service.

#### Step 1 — Create the Neon database (free)

1. Sign up at neon.com → **Create project** (name it `shopon`, pick the
   region nearest you, e.g. Singapore).
2. On the project dashboard click **Connect**. You need **two**
   connection strings — copy both somewhere safe and treat them like
   passwords:
   - **Pooled** (toggle *Connection pooling* **on**; the host contains
     `-pooler`) → this becomes `DATABASE_URL`. Add `&pgbouncer=true` to
     the end of the string (Prisma + PgBouncer needs it).
   - **Direct** (toggle *Connection pooling* **off**; no `-pooler` in
     the host) → this becomes `DIRECT_URL`. Migrations use this one —
     they need a single session and can hang through the pooler.
3. Both strings should already end with `?sslmode=require` (keep it).

#### Step 2 — Create the Railway service

Recommended (GitHub): push this `app/` folder to a GitHub repo first
(`.env` files are git-ignored — never commit them), then:

1. railway.com → log in with GitHub → **New Project** →
   **Deploy from GitHub repo** → pick the repo.
2. If the repo root **is** this `app/` folder, change nothing. If the
   repo contains `app/` as a subfolder, open the service →
   **Settings → Root Directory** and set it to `app`.
3. Railway finds the `Dockerfile`/`railway.json` and starts building.
   The first deploy will likely fail or crash-loop until Step 3's
   variables exist — that's expected.

Alternative (CLI, no GitHub) — PowerShell, one line at a time:

```powershell
npm install -g @railway/cli
cd C:\dev\app
railway login
railway init
railway up
```

#### Step 3 — Set Railway variables

Service → **Variables** → add each of these (Raw Editor lets you paste
the block; replace the `<...>` parts):

```text
DATABASE_URL=<Neon pooled string>&pgbouncer=true
DIRECT_URL=<Neon direct string>
NODE_ENV=production
JWT_SECRET=<generated below>
JWT_REFRESH_SECRET=<generated below, a different value>
WEB_ORIGIN=https://<your-project>.vercel.app
```

- Generate each JWT secret in PowerShell (run twice, use one value each):
  `-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })`
  The API refuses to start in production without both secrets.
- `WEB_ORIGIN` restricts which websites may call the API from a browser
  (REST + Socket.IO, comma-separated for several). You can add it after
  the Vercel deploy; unset means any origin (dev behaviour). The native
  app is not affected by CORS.
- Optional, only for real live video: `LIVEKIT_URL`,
  `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (see "Live video" below).
- Do **not** set `PORT` — Railway injects it and the API reads it.
- After saving variables, redeploy (Deployments → ⋯ → Redeploy) if
  Railway doesn't do it automatically.

#### Step 4 — Get the public URL and check health

Service → **Settings → Networking → Generate Domain**. Then open:

```text
https://<your-domain>.up.railway.app/health
```

You should see `{"status":"ok","service":"shopon-api",...}`. The first
build takes a few minutes; deploy logs should show
`Applying database migrations...` then `ShopOn API listening...`.
Neon's free compute sleeps when idle, so the first request after a
quiet period can take a few extra seconds.

#### Step 5 — Seed the demo catalog (once, from your PC)

Migrations run automatically, but seeding deliberately does **not** —
the seed resets the demo accounts' passwords and refreshes a live
auction, so it must never run silently on every restart. Run it once
from PowerShell, one line at a time (use the Neon **direct** string):

```powershell
cd C:\dev\app\apps\api
$env:DATABASE_URL = "<Neon direct string>"
$env:DIRECT_URL = "<Neon direct string>"
npx prisma db seed
Remove-Item Env:DATABASE_URL, Env:DIRECT_URL
```

⚠️ The seeded demo accounts (`seller@example.com`, `buyer1@example.com`,
…) all share the known demo password documented in this README. That's
fine for testing your own deploy, but anyone who knows it can sign in —
change those passwords or delete the demo accounts before real users
arrive, and don't re-run the seed casually (it resets them again).

#### Step 6 — Point Vercel at the API

Vercel project → Settings → Environment Variables:

```text
EXPO_PUBLIC_USE_MOCKS=false
EXPO_PUBLIC_API_URL=https://<your-domain>.up.railway.app
```

(no trailing slash), then redeploy Vercel (Deployments → ⋯ → Redeploy,
or `vercel --prod`) — `EXPO_PUBLIC_*` values are baked in at build time.
Finally set `WEB_ORIGIN` on Railway to your Vercel URL (Step 3) and
redeploy the API to lock CORS down.

**Free-tier honesty:** Railway's trial/free usage and Neon's free tier
both have limits (usage credits, storage, compute time) that change
over time — check the current numbers and set usage alerts in each
dashboard rather than trusting figures written here. Keep the Railway
service at **1 replica**: Socket.IO rooms/viewer counts are in-memory
per instance, so multiple replicas would split live rooms.

**If something fails:** check Railway deploy logs first. Crash loop
mentioning `JWT_SECRET` → Step 3. Migration hanging → `DIRECT_URL` must
be the non-pooled string. Browser CORS errors → `WEB_ORIGIN` must match
your site origin exactly (scheme + host, no trailing slash, no path).

> Local dev note: `apps/api/.env` now also needs a `DIRECT_URL` line
> (same value as `DATABASE_URL` for docker-compose) — Prisma CLI
> commands error without it. See `apps/api/.env.example`.

### API + database

```bash
npm run db:up                                   # Postgres + Redis
cp apps/api/.env.example apps/api/.env          # set JWT_SECRET + JWT_REFRESH_SECRET
cd apps/api
npx prisma migrate dev                          # apply included migration
npx prisma db seed                              # sample catalog + demo users
cd ../..
npm run dev:api                                 # http://localhost:3000
curl http://localhost:3000/health
```

To make the mobile app call the API, set `EXPO_PUBLIC_API_URL` in
`apps/mobile/.env` (use your computer's LAN IP, not localhost, when testing
on a physical phone, e.g. `http://192.168.1.10:3000`) and
`EXPO_PUBLIC_USE_MOCKS=false`, then sign in on the Sign-in screen (seeded
demo logins below, or register). Home, Explore (feed + shop), product
detail, the live room (chat, bids, viewer count), and LiveKit tokens all
use the real API in non-mock mode — see "Home & Explore data wiring"
and "Real-time chat & bids (Socket.IO)" below. Browsing needs no auth.

## Auth (JWT)

Email/password auth with short-lived access tokens + rotating refresh
tokens (`@nestjs/jwt` + passport-jwt + bcryptjs):

- `POST /auth/register {name,email,password}` and
  `POST /auth/login {email,password}` → `{user, accessToken,
  refreshToken, tokenType, expiresIn}`. Duplicate email → `409`, wrong
  credentials → generic `401`, password min 8 chars, hashes never returned.
- Access token: 15 min, `Authorization: Bearer …`. Refresh token: 30 days,
  stored server-side only as a SHA-256 hash (`refresh_tokens` table).
  `POST /auth/refresh {refreshToken}` **rotates** (presented token is
  revoked; replaying a revoked token revokes all the user's sessions).
  `POST /auth/logout {refreshToken}` revokes it. `GET /auth/me` is guarded.
- Secrets: set `JWT_SECRET` and `JWT_REFRESH_SECRET` in `apps/api/.env`
  (`openssl rand -hex 32` each — different values). Production refuses to
  start without them; development falls back to insecure defaults with a
  warning. Schema change: `User.passwordHash` + `RefreshToken` model —
  included in the initial migration.
- **Protected** (Bearer required, identity from the token, body
  `userId`/`sellerId`/`buyerId` ignored): create product, create/start/
  end/pin show, create auction, REST bid, create/list/get orders (own
  orders only; sellers see their sales), LiveKit token. Ownership: only
  the show's seller can start/end/pin it, create auctions in it, or pin
  their own products. **Public reads**: health, products list/detail,
  live shows, show + active-auction state, auction detail.
- **Socket.IO**: the access token rides in the handshake
  (`auth: {token}`). Unauthenticated sockets may join and watch;
  chat/bids are rejected ("Sign in to chat/bid") until signed in.
- **Mobile**: tokens in expo-secure-store, session restored on launch,
  one automatic refresh+retry on 401 (`src/lib/auth.ts`, `src/lib/api.ts`),
  socket handshake + LiveKit fetch carry the token. Sign out revokes the
  refresh token and clears storage. Mock mode is unchanged (local demo
  switching, no network).
- **Seeded demo logins** (password `shopon123` for all; local/demo only):
  `seller@example.com` (SELLER, Demo Seller, hosts), `buyer1@example.com`
  (BUYER, Priya), `buyer2@example.com` (BUYER, Arjun). The seed prints
  these with roles. OTP endpoints still exist (provider stub) and now
  issue the same JWT pair on verify, with the same Buyer/Seller rules.

## Buyer & Seller accounts

Every account has an `accountType`: **BUYER** (default) or **SELLER**
(Prisma enum on `User`, mirrored in the JWT claim, `/auth/me`, and auth
responses; `isSeller` is kept in sync for older clients).

- **Register** `POST /auth/register {name,email,password,accountType?,
  shopName?}` — SELLER also creates a `SellerProfile` (shop name derived
  + uniquified when omitted). **Login** `POST /auth/login
  {email,password,accountType?}` — when `accountType` is sent and doesn't
  match the account, `403` with a "Switch to Buyer/Seller login" message
  (checked only after the password verifies). OTP verify follows the same
  rules. Schema change: included in the initial migration.
- **Seller-only** (`JwtAuthGuard` + `SellerGuard`, 403 for buyers, on top
  of ownership checks): create product, create/start/end/pin show, create
  auction, LiveKit host token, seller dashboard. Bidding, orders and chat
  stay open to both — sellers can buy too.
- **Become a seller**: `POST /auth/become-seller {shopName?}` (guarded)
  upgrades BUYER → SELLER, creates the profile, and returns fresh tokens
  (the role is a JWT claim). Idempotent for existing sellers. In the app:
  Sell tab → Become a seller (mock mode upgrades locally).
- **Demo logins by role** (password `shopon123`): Seller —
  `seller@example.com`; Buyers — `buyer1@example.com` (Priya),
  `buyer2@example.com` (Arjun).

## Seller dashboard

Sell tab for sellers is a creative dashboard ("Every Win Matters"): shop
header with rating/followers and a big Go Live button, KPI cards (today's
revenue, orders, avg. winning price, followers), a 7D/30D revenue bar
chart (plain Views, pink gradients), quick actions, a payouts card
(estimated/demo until payments land), up-next/latest show, top products,
and recent orders with status pills. The go-live form sits below it.

Data: `GET /seller/dashboard` (JWT + SELLER only) aggregates revenue
today/7d/30d with a 7-day trend delta and daily series, order count +
recent orders, product count + top products by revenue, show count +
latest/next show, auction stats (total bids, avg. winning price, items
sold via auction), and follower count. Money is paise; revenue counts
PAID/SHIPPED/DELIVERED orders. Mock mode uses rich mock data
(`mockSellerDashboard`) so it looks great in Expo Go; the seed creates
demo orders/products/an ended auction/followers/a scheduled show so the
real dashboard isn't empty either.

## Home & Explore data wiring

Home and Explore read the real API in non-mock mode
(`EXPO_PUBLIC_USE_MOCKS=false`); mock mode returns the identical DTO
shapes from `src/data/mock.ts` via `src/lib/api.ts`, so screens don't
branch on mode. The persisted Backend API Endpoint setting (Sign-in
screen) is honored, and changing it reloads Home/Explore. No auth is
required to browse; like/save/follow stay local (TODO endpoints).

Public discovery endpoints (clean DTOs — seller summaries never carry
`passwordHash`/`payoutRef`, money is paise, cards carry gradient/emoji
placeholder art until uploads exist):

- `GET /categories` — fixed category list merged with product/show
  counts (For You is client-side).
- `GET /shows/live?category=&q=` — live + scheduled show cards (live
  first): seller (shop name, initials, rating, followers), category
  (from the pinned product), thumbnail seed, real socket viewer count,
  pinned product, active auction (current price, endsAt).
  `GET /shows?status=scheduled` for one bucket.
- `GET /feed?cursor=&category=&limit=` — mixed `live | video | product`
  items, scored live-first then recency/engagement, cursor pagination
  (`{items, nextCursor}`).
- `GET /products?category=&q=&sort=&page=&limit=` — search across
  title/description/category/shop name; `sort` is `newest` (default),
  `popular`, `price_low`, `price_high`; returns
  `{items, page, limit, total, hasMore}`. `GET /products/:id` includes
  the seller summary.
- `GET /search?q=` — combined `{products, shows, sellers}`.

Mobile: Home fetches categories + shows (tiles filter, pull-to-refresh,
loading/error-retry/empty states, search submits into Explore → Shop
with the query); Explore Feed pages `GET /feed` (live → live room,
video/product → product detail, pull-to-refresh, load-more on scroll);
Shop uses category chips + sort + search with a sellers/live-shows
strip from `GET /search`, paginated load-more, and add-to-cart with
real product ids/prices; product detail fetches `GET /products/:id`.

Seed catalog (`npx prisma db seed`, idempotent): 5 sellers
(kicks.kart, cardvault_live, tech.trove, retro.rack, glow.lab) across
Sneakers/Trading Cards/Electronics/Fashion/Beauty, 16+ active
products, live shows with pinned products + auctions (cardvault,
tech, kicks), scheduled shows (retro, glow, Friday Grail Breaks), and
shoppable videos pointing at products. Re-run the seed to refresh
ended auctions; it prints catalog counts.

## Live video (LiveKit)

Live rooms use [LiveKit](https://livekit.io): the host publishes camera+mic,
viewers subscribe only. Tokens are minted by the API
(`POST /shows/:id/livekit-token`) — host if you are the show's seller,
viewer otherwise — so the API secret never ships in the app.

### 1. Create a LiveKit Cloud project

1. Sign up at <https://cloud.livekit.io> and create a project.
2. In the project, go to **Settings → Keys** and create/copy an API key.
3. Put the values in `apps/api/.env` (never commit this file):

   ```bash
   LIVEKIT_URL=wss://your-project.livekit.cloud
   LIVEKIT_API_KEY=<your key>
   LIVEKIT_API_SECRET=<your secret>
   ```

   Leave them blank to stay in demo mode: the token endpoint returns `503`
   and the app shows a "Live video not configured — demo mode" placeholder
   instead of crashing.

### 2. Build a dev build (Expo Go will NOT work)

LiveKit needs native WebRTC code, so real video requires an Expo
**development build** (`expo-dev-client` is already a dependency, and the
`@livekit/react-native-expo-plugin` + `@config-plugins/react-native-webrtc`
plugins and camera/mic permissions are already in `apps/mobile/app.json`):

```bash
cd apps/mobile
npx expo run:ios        # or: npx expo run:android
# …or an EAS dev build:  eas build --profile development --platform ios
```

Then start Metro with `npx expo start --dev-client` and open the dev build
(not Expo Go). Note: iOS Simulator can't publish camera/mic — use a real
device to host; a second device/simulator can join as viewer.

### 3. See real video

1. API + DB running, LiveKit keys set (above), `npm run dev:api`.
2. `apps/mobile/.env`: `EXPO_PUBLIC_USE_MOCKS=false`,
   `EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:3000`.
3. Sign in as the seller (`seller@example.com` / `shopon123`, or Quick
   Switch → Demo Seller), open the dev build → **Sell** (+) → Go live.
   This creates + starts a show via the API and joins you as host (the
   LiveKit token's role comes from your JWT) with mute / camera / flip.
4. Join the same show from another device signed in as a buyer to see
   the viewer (subscribe-only) experience.

If anything in that chain is missing (mock mode, no keys, Expo Go, API
down), the live room falls back to the placeholder stage with a demo-mode
badge and the reason — chat/bidding keep working over Socket.IO (below).

## Real-time chat & bids (Socket.IO)

In non-mock mode the live room is fully server-driven. The mobile app joins
the Socket.IO room `show:{showId}` on the API origin
(`EXPO_PUBLIC_API_URL`), and:

- **Chat** is sent/received over the socket and persisted to
  `chat_messages`; joining clients get the last 30 messages.
- **Bids** go over the socket with an idempotency key; the server validates
  them in a DB transaction (row lock, min increment, anti-sniping +10s) and
  broadcasts `bid_placed` / `auction_extended` to the whole room. Bids
  placed over REST (`POST /auctions/:id/bid`) broadcast the same way, as do
  product pins (`product_pinned`) and new auctions (`auction_started`).
- **Viewer count** is real (tracked per room, including disconnects), the
  countdown syncs to the server's `endsAt`, and outbid / bid-rejected /
  reconnecting states show in the room. On (re)connect the client re-joins
  and resyncs from the server's `show_state` snapshot; the active auction
  is also available over REST at `GET /shows/:id/auction`.
- Identity is the JWT from the socket handshake. Signed-out sockets can
  watch (viewer count, chat feed, bids) but chat/bid are rejected.

Mock mode (`EXPO_PUBLIC_USE_MOCKS=true`, the default) is unchanged: the
room simulates chat and rival bids locally with no network.

### Test with two clients

Fastest check — no phones needed. With the API + DB running and seeded
(the seed prints this command with the show id):

```bash
npm install   # once, from repo root
SHOW_ID=<seeded show id> npm run smoke:socket
```

The script (`scripts/socket-smoke-test.mjs`) logs in as the two seeded
demo buyers, connects two authenticated socket clients to the seeded
show, sends chat and a bid from one, and passes when the other receives
both broadcasts — plus a third anonymous client that must be able to
watch but not chat. Re-run `npx prisma db seed` (in `apps/api`) if the
seeded auction has ended — it refreshes it.

On devices: run the app on two phones/simulators with
`EXPO_PUBLIC_USE_MOCKS=false`, the same `EXPO_PUBLIC_API_URL`
(`http://<LAN-IP>:3000` on physical phones), signed in as **different**
demo buyers (Quick Switch: Priya on one, Arjun on the other). Open the
seeded live show on both — chat, bids, outbid notices, and the viewer
count should mirror in real time. (Real video additionally needs the
LiveKit dev build above; chat/bids work in Expo Go.)

## Auction closing & winner orders

Auctions close **server-side** — clients never declare a winner. Three
paths, one code path (`AuctionsService.closeAuction`):

- **Closing sweep**: `@nestjs/schedule` interval (every 3s,
  `AuctionClosingService`) finds `LIVE` auctions with `endsAt <= now`
  and closes them. Each close re-checks `endsAt` under a row lock, so
  anti-sniping extensions (+10s) are always respected, and a bid racing
  the sweep either lands first (extending the clock) or is rejected.
- **Seller hammer**: `POST /auctions/:id/close` (JWT + SELLER + show
  owner) ends an auction immediately — the live room shows an
  "End auction now" button to the host.
- **Show end**: `POST /shows/:id/end` closes every live auction in the
  show first, then ends the show.

Closing is **idempotent and race-safe**: the auction row is locked
(`FOR UPDATE`) in a transaction, the `LIVE -> ENDED` flip is a
conditional update, and `Order.auctionId` is unique — sweep, hammer, and
show-end can race, but exactly one winner order is ever created and
`auction_ended` is broadcast exactly once. Schema change: `Order.auctionId`
(unique, nullable), `Auction.endedAt`, [status, endsAt]` index — included in the initial migration.

On close **with a winner**: auction `ENDED` (+ `endedAt`), an order for
the winner (`PENDING_PAYMENT`, subtotal = winning bid, + ₹49 flat
shipping — same rule as checkout), an `AUCTION` order item, a pending
`Payment` placeholder (provider `none` until Razorpay), stock decremented
(guarded, never negative), and notifications for winner (`auction_won`)
and seller (`item_sold`). **No bids**: `ENDED`, no order. Either way the
room gets `auction_ended {auctionId, winnerId, winnerName,
finalPricePaise, orderId}`; late joiners get `lastEndedAuction` in
`show_state` / `GET /shows/:id/auction`. Late bids after `endsAt` are
rejected ("Auction is not live").

Mobile: at zero the live room shows **"Closing…"** until `auction_ended`
arrives; the winner sees a celebratory banner with final price +
View order / Pay now (pay is a stub notice until Razorpay), everyone
else sees "Sold to … for ₹X" / "Auction ended — no bids", and bidding
disables. **Orders** (Account → Orders, or the win banner) lists
purchases + sales from `GET /orders` including auction wins;
**Notifications** (Home bell with unread badge, Account row) reads
`GET /notifications` with mark-read / mark-all-read
(`POST /notifications/:id/read`, `POST /notifications/read-all`, guarded,
own only). Seller dashboard: winner orders appear in recent orders
immediately; revenue still counts only PAID/SHIPPED/DELIVERED, so a
pending-payment win doesn't inflate revenue until it's paid.

Test it: the seed creates a **60-second closing-demo auction** on its own
show (prints `closingDemoShowId` / `closingDemoAuctionId`). Join that
show as a buyer, bid, and within ~60s the sweep closes it — banner,
order, and notifications appear. Or run the full scripted check
(seller creates a 12s auction, buyer bids, asserts `auction_ended` +
winner order + notification):

```bash
SHOW_ID=<seeded show id> SMOKE_CLOSE=1 npm run smoke:socket
```


## Feature expansion (Dec 2026): payments, uploads, AI avatar, offers, chat, admin

All of this works in mock/demo mode (`EXPO_PUBLIC_USE_MOCKS=true`, the
default) with seeded demo data — no backend or keys needed to see it.
Real mode uses the API endpoints below.

### Razorpay payments (TEST mode)

- Backend: `POST /payments/razorpay/order` creates/reuses a Razorpay
  order for an unpaid ShopOn order (amount = server-side total in paise);
  `POST /payments/razorpay/verify` HMAC-verifies the checkout signature
  (`razorpay_order_id|razorpay_payment_id`) before marking the order
  PAID; `POST /payments/razorpay/webhook` verifies the webhook signature
  over the raw body and handles `payment.captured` / `order.paid` /
  `payment.failed`. Buyer + seller get notifications on payment.
- Mobile: cart checkout and auction-winner **Pay now** (Orders / Wins)
  share one payment flow. Web opens Razorpay Checkout (checkout.js);
  native opens the API-hosted checkout page
  (`GET /payments/razorpay/checkout/:orderId`) and returns via the
  `shopon://payment-result` deep link, then calls verify.
- **No keys configured = demo mode, clearly labelled:** the API returns
  `configured:false` and never marks anything paid by itself; the app
  shows a "Demo payment" sheet and calls `POST /payments/demo/confirm`
  (only allowed when keys are absent and `NODE_ENV` is not production).
- To test real Razorpay test checkout: create **test** API keys at
  dashboard.razorpay.com → Settings → API Keys, put them in
  `apps/api/.env` as `RAZORPAY_KEY_ID=rzp_test_...` +
  `RAZORPAY_KEY_SECRET=...`, restart the API, sign in as a buyer in real
  mode, and pay with Razorpay test credentials (test UPI id
  `success@razorpay`, or test card `4111 1111 1111 1111`, any future
  expiry/CVV). For webhooks, point the dashboard webhook at
  `https://<your-api>/payments/razorpay/webhook` and set
  `RAZORPAY_WEBHOOK_SECRET`. Never put the secret in the mobile app.

### Seller product upload & management, Shop filters

- Seller: Sell tab → **My products / Add product** — title, description,
  brand, type, category, price, compare-at price, stock, auction start
  price + increment, and image upload (image picker →
  `POST /uploads/image`, local disk under `apps/api/uploads/`, served at
  `/uploads/<file>`; move to S3/Cloudinary for production scale — the
  `{url, filename}` response shape stays the same). Edit/archive/delete
  from the product list (`GET /seller/products`, `PATCH/DELETE
  /products/:id`, owner-or-admin only).
- Buyer Shop (Explore tab → **Shop** pill): Live/Shop/Auctions/Wins
  pills, Type/Brand/Price filters (`GET /products/filters`,
  `GET /products?brand=&type=&minPricePaise=&maxPricePaise=`), star
  ratings, compare-at strike price, "Auction starts ₹1", pink ADD
  buttons. **Auctions** lists live/scheduled auctions; **Wins** lists
  auction-win orders with Pay now.

### AI avatar presenter (choose your avatar) + customer Q&A

- **Choose from 5 AI presenters**, each with its own look, personality,
  specialty, greeting/pitch style and TTS voice pitch/rate: **Aria**
  (fashion & beauty), **Kabir** (deals & auctions), **Meera** (beauty
  & skincare) and **Sana** (home & gifting) are **realistic human
  portrait presenters** (bundled photos in
  `apps/mobile/assets/avatars/`, animated with slow zoom/pan, gentle
  sway, speaking glow and a subtle lip-sync overlay on the lips);
  **Pip** stays as the cute mascot option. Catalog: `GET /avatars`.
- The **seller picks the presenter** in the product upload/edit form
  (saved per product as `avatarId`) and can set a shop default
  (`PATCH /seller/avatar`, inherited by new products). The **customer
  can switch presenter** on the avatar/Q&A screen — the chosen avatar
  re-pitches the product and answers their questions; the choice is
  remembered on device.
- Product page → **Ask Aria — AI Avatar** (name follows the product's
  avatar): the realistic portrait presenter speaks a natural
  product script generated from the product's own data
  (`GET /products/:id/avatar`, cached on the product; `?avatarId=`
  previews another presenter) using text-to-speech (expo-speech),
  sentence-by-sentence for clear speech, with synced captions,
  lip-sync mouth movement, and mute / replay / speed controls.
- Q&A chat (`POST /products/:id/ask` with optional `avatarId`): the
  chosen avatar shows a 🤔 thinking face, then answers **out loud**
  with a matching facial expression, grounded **only** in
  the product description/attributes/price/stock/offers/rating. Unknown
  specs get an honest "The seller hasn't specified that yet" with a
  polite 😮 surprised face instead of invented details. Works with no
  keys (deterministic rules); set `GEMINI_API_KEY` or `OPENAI_API_KEY`
  in `apps/api/.env` to let an LLM rephrase the grounded answer
  (guardrailed, falls back to rules). Questions/answers are persisted
  (`GET /products/:id/questions`).

### Real-time live-selling avatar (expressions + clear live speech)

- The chosen presenter **hosts the live room** (`LiveAvatarHost` card):
  a realistic human portrait with life-like motion (slow Ken Burns
  zoom/pan, gentle head sway, pulsing speaking glow ring), a
  facial-expression state machine — idle 🙂, happy 😊, excited 🤩,
  surprised 😮, thinking 🤔, speaking 🗣️ — shown as badge + glow
  colour, and syllable-timed **lip-sync** via a small natural overlay
  on the lips (mouth openness/width follow the spoken characters;
  word-boundary callbacks on native, timer estimate on web). Pip
  keeps the expressive cartoon mascot face.
- **Clear speaking**: short sentence chunks, per-persona tuned
  pitch/rate, `en-IN` voice with default-voice retry, priority speech
  queue (customer answers interrupt routine reactions), live captions,
  and mute (captions + lip-sync continue silently) / replay / speed
  (0.85×/1×/1.15×) controls. If TTS is unavailable or the browser
  blocks autoplay, captions + lip-sync still present visually.
- **Reacts in real time** to live events (Socket.IO in real mode,
  simulated stream in mock mode): new bid / you're winning / outbid,
  offer drop + claim, countdown ending, clock extended, auction
  started/ended/sold, product pinned (fresh pitch). Routine reactions
  are throttled so the host never spams speech.
- **Answers chat questions live**: a message addressed to the avatar
  (e.g. `@Aria price?`) gets a thinking face, then a spoken grounded
  answer plus an avatar chat line. Plain chatter is ignored. In mock
  mode simulated viewers also ask questions so the demo shows this
  standalone.
- Honest limit: these are **realistic animated portrait presenters +
  TTS**, not photoreal video — the portrait is a still photo brought
  to life with motion, glow, captions and lip-sync overlay, so the
  face itself does not move like a real person's. Exact human video
  needs a photoreal talking-head provider (HeyGen / D-ID / Tavus),
  a documented future upgrade needing your own paid API key on the
  API server only (`AVATAR_PROVIDER`, `HEYGEN_API_KEY`, `DID_API_KEY`,
  `TAVUS_API_KEY` in `apps/api/.env`; see
  `apps/mobile/src/lib/avatarProvider.ts`). No key = portrait host,
  which needs nothing external and works offline in mock mode.
- Pure-logic smoke test: `node scripts/avatar-live-smoke-test.mjs`
  (chunking, lip-sync, question detection, reactions, throttle).

### Pre-recorded 10-minute avatar explaining video + Nuance Labs

Sellers can publish ONE **pre-recorded 10-minute vertical video** where
an exactly-human avatar explains products (reference style: avatar
full-screen, chat bubbles left, floating hearts right, product card
with **Buy Now**, comment box + sound + heart at the bottom). It is
always labelled **"Pre-recorded avatar video"** — never fake live.
All pre-recorded sessions default to the **Emma-style host** (long
dark wavy hair, lavender sweater, warm home background, like the
reference screenshot). The built-in poster/demo is an **Emma-style
preview**, not an actual Nuance Labs recording; sellers replace it
with their real Nuance Emma/Nora recording upload.

- **Watch**: live room → **▶ 10-min avatar video**, or
  `/prerecorded/[id]`. Full-screen `expo-video` player: play/pause,
  mute, replay, loop, progress bar with **chapter markers** (tap to
  seek), chapter list, captions from the chapter script, chat
  bubbles, floating hearts, comment input. The product card
  **switches per chapter**; Buy Now adds that product to cart.
- **Seller**: Sell tab → **10-min video** (`/seller/prerecorded`).
  Pick an MP4 from the phone (video picker) or paste a hosted URL,
  set title/duration, choose products + presenter, **Generate
  10-min script** (hook → explanation → demo → offer → Q&A pause →
  auction → closing, grounded only in product facts), edit chapters
  (timestamp + title + product), publish + preview.
- **API**: `GET /avatar-videos`, `GET /avatar-videos/:id`,
  `POST/PATCH/DELETE /avatar-videos` (seller), `GET /avatar-videos/mine`,
  `POST /avatar-videos/script-template`,
  `POST /uploads/video` (MP4/MOV/WebM, 250MB, local disk in dev),
  `GET /avatar/provider-status`,
  `POST /avatar/nuance/session-token` (signed-in).
  Data lives on the `videos` table (`kind=PRERECORDED_AVATAR`,
  chapters/script JSON, productIds) — migration
  `20261226000000_prerecorded_avatar_video`.
- **Demo mode**: a clearly-labelled demo session plays the realistic
  portrait poster on a simulated 10-minute timeline (chapters,
  product switching, captions all testable). Emma's face is animated
  in-app while she speaks: **lip-sync mouth shapes** (closed / small /
  open / round / smile visemes on her measured lip landmark, driven
  by the TTS word timing), **blinking eyelids, brow/cheek
  expressions** per chapter (happy hook, excited demo/auction,
  thinking Q&A, warm closing), gentle head sway/bob, and an
  expression chip. Mouth closes on pause/mute/leaving the show; a real
  uploaded MP4 never gets the overlay (it has its own lips). This is
  animated-portrait lip-sync, not real Nuance face movement. No fake
  human video is bundled; add a real MP4 for actual playback.

#### Nuance Labs (human-like avatar) setup

Nuance Labs' **Nuance Live / Nuplex** avatar is the exactly-human
option. Verified from docs.nuancelabs.ai (2026-12-26):

1. Sign up at **platform.nuancelabs.ai**, create an API key (`nk_…`)
   and buy credits.
2. In `apps/api/.env` ONLY (never in the mobile app or chat):
   `AVATAR_PROVIDER=nuance`, `NUANCE_LABS_API_KEY=nk_…`,
   optional `NUANCE_PERSONA_ID=mira`,
   `NUANCE_API_URL=https://api.nuancelabs.ai`. Restart the API.
3. The API mints session tokens server-side
   (`POST https://api.nuancelabs.ai/session-tokens`, Bearer API key,
   persona + grounded ShopOn system prompt + hashed `end_user_id`).
   The app then creates the conversation (`POST /conversation`),
   polls events, and joins the **LiveKit** room from the `admitted`
   event — ShopOn already ships LiveKit for live shows. Seller screen
   → **Test Nuance Labs connection** checks this end to end.
4. To make the 10-minute pre-recorded video: run a Nuance session
   with the generated script/prompt, record it (keep the AI label),
   export MP4, and upload it in Sell → 10-min video. Or upload any
   HeyGen/D-ID/Tavus/camera MP4 the same way.

Honest Nuance preview limits: **English only**; **Mira is the only
API persona today** (Emma/Nora are not available via API, no custom
face/voice upload — authorized personas only); visible **AI label**
until the spend threshold; **~$0.10/minute** billed by the second
(10 min ≈ **$1.00** per conversation, credits prepaid);
conversations up to 60 minutes; limited preview capacity/regions.
Without a key, everything falls back to the realistic portrait
presenter (`AVATAR_PROVIDER=portrait|heygen|did|tavus` also
supported as config; HeyGen/D-ID/Tavus renders upload as MP4).

### All shows are pre-recorded 10-min Emma videos + swipe (v0.3.11)

v0.3.11 fix (black Emma screen on web): the swipe feed no longer
uses a paging FlatList — exactly one Emma show renders at a time in
an explicit-size container (`SingleShowSwipeFeed`), swipe up/down
is a gesture (plus wheel/arrow keys/chevrons on desktop), Emma's
portrait paints as a base layer before play is tapped, and an error
boundary shows Emma + retry instead of a black screen.
Marker for this version:
`findstr SingleShowSwipeFeed apps\mobile\app\swipe-live.tsx`
must show a result in the extracted `app` folder.

v0.3.10 fix ("videos not coming"): Emma demo shows **always** appear
on Home ("🎬 Emma 10-min videos" section) and Explore even with no
backend running, an empty server list, or stale local storage —
`listPrerecordedVideos` never throws and always appends the built-in
Emma demo shows; stored videos are repaired
(`sanitizePrerecordedVideo`) instead of blanking the player; the
swipe feed shows a Retry state instead of loading forever.
Marker for this version:
`findstr sanitizePrerecordedVideo apps\mobile\src\lib\prerecorded.ts`
must show a result in the extracted `app` folder.

There is **no real-live room**. Every show on Home/Explore is a
**pre-recorded 10-minute Emma video** labelled
`PRE-RECORDED · 10:00`. Tap a show card to open the full-screen
swipe feed at that show; **swipe up/down** moves between Emma
10-min shows (voice pauses when swiped away, next show starts;
one tap unlocks Emma voice for the feed). **Swipe left/right**
moves between Home · Shop · Sell · Wins · Profile tabs (bottom
buttons still work). Each show has Emma voice, lip-sync on her
lips, expressions, chapters, product card Buy Now, comments,
hearts, and a right-side action rail: **Bid** (hammer icon, bid
panel with current bid + amount options; demo auction in mock
mode, real `POST /auctions/:id/bid` when a live auction is
attached), **Cart** (adds current product, badge count, toast;
tap toast to view cart), **Share** (native share sheet; web
share/clipboard fallback), and **Like**. Seller Add product/My
products upload video + image + description auto-creates Emma's
10-min show. Old `/live/[id]` links open the swipe feed.

### Offers in live

- Seller: Sell tab → **Offers** — create percent/flat coupon codes with
  min order, optional max discount/usage limit, product/show scope, and
  expiry (`POST/GET/PATCH/DELETE /offers`, `GET /offers/mine`).
- Live room shows an offer banner with countdown; tapping applies the
  code to the cart. Checkout validates server-side
  (`POST /offers/validate` + re-validated inside `POST /orders`):
  window, scope, min order, usage limit; discount is computed from DB
  prices, never client-sent amounts. Seeded demo codes: `LIVE10`
  (10% off, min ₹499) and `FLAT200` (₹200 off).

### Buyer ↔ seller chat + notifications

- Product page → **Chat with seller**; Account → **Messages** (unread
  badge); seller inbox from Sell tab. REST threads/messages
  (`/chat/threads...`, participants only) + Socket.IO `dm_message`
  realtime events, unread counts, and a notification on every message.
  Order/payment/offer/auction events also create notifications.

### Admin

- Third account type `ADMIN` (cannot self-register). Seeded demo admin:
  `admin@example.com` / `shopon123` — use the **Admin** tab on the
  sign-in screen. Admin dashboard (app + `GET /admin/overview?days=`):
  KPI cards (users, sellers, products, live shows, orders, revenue,
  auctions, bids, pending payments), revenue bar chart, 7/30/90-day
  range, recent orders/users/products, top sellers, and moderation:
  suspend/unsuspend users (blocks login, revokes sessions), remove
  products, end live shows, cancel auctions. All `/admin/*` endpoints
  are admin-guarded.

### Database

New migration `20261224000000_feature_expansion` (offers, message
threads/DMs, product questions, product brand/type/rating/auction
fields, order discount/checkout key, payment provider ids, ADMIN role,
user suspension). After pulling this version run
`npm --workspace @shopon/api run prisma:migrate` (or `migrate deploy`)
and re-seed once to get the admin account, screenshot products
(Wireless Earbuds/Headphones/Smartwatch/Sunglasses) and demo offers.

Smoke test for the pure logic (Razorpay HMAC, offer math, avatar Q&A
grounding): `node scripts/feature-smoke-test.mjs` (after building the
API).

## What's implemented vs stubbed

Implemented:
- Mobile: ShopOn design (hot pink/white, logo/icon/splash, theme tokens),
  bottom-tab navigation (Home live-shows list with category tiles, Explore
  feed/shop, Sell, Cart, Account with Help & Legal + sign out), sign-in
  screen with email/password login+register, quick-switch demo accounts
  (real demo logins in real mode) and a persisted backend-endpoint
  setting, live room screen, product detail, cart. Working local
  interactions — like/save toggles, shop search + category filter,
  add-to-cart with quantity controls and totals, placing bids in the live
  room against a countdown (with anti-sniping extension), live chat input,
  simulated rival bids.
- Live video: LiveKit token endpoint (`POST /shows/:id/livekit-token`,
  host = publish, viewer = subscribe-only, 2h TTL, room `show_<id>` stored
  on the show); mobile live room connects with `LiveKitRoom`, renders the
  host track behind the chat/bidding overlay, host mute/camera/flip
  controls, Sell creates+starts a show via the API in non-mock mode, and
  every failure path falls back to a demo-mode placeholder. Needs LiveKit
  keys + a dev build to see real video (see above).
- Real-time room: Socket.IO gateway with payload validation, chat rate
  limiting, persisted chat + recent-history on join, real per-room viewer
  counts (join/leave/disconnect), server-authoritative bids with
  `bid_placed`/`auction_extended`/`bid_rejected`, and `show_state`
  snapshots on join/reconnect. REST bids, product pins, and new auctions
  broadcast to the room too (shared `RealtimeEventsService`).
  `GET /shows/:id/auction` exposes the active auction + pinned product.
  Mobile live room uses all of it in non-mock mode (connection indicator,
  outbid/rejected notices, server-synced countdown); mock mode keeps the
  simulated demo. Two-client smoke test: `npm run smoke:socket` (above).
- Buyer/Seller accounts: `accountType` enum + Buyer/Seller login selector
  (403 on wrong-tab login), seller registration with shop profile,
  seller-only endpoint guard, become-a-seller upgrade (API + app, mock
  mode local), role badges, role-based landing (Seller → dashboard,
  Buyer → Home), ShopOn banner + "Every Win Matters" tagline.
- Seller dashboard: `GET /seller/dashboard` aggregates (revenue
  today/7d/30d + trend + daily series, orders, top products, shows,
  auction stats, followers); Sell-tab dashboard UI with KPI cards,
  7D/30D gradient bar chart, quick actions, payouts estimate card, top
  products, recent orders; rich mock data + seeded demo data.
- Auth: email/password register/login, bcrypt password hashing, JWT
  access (15m) + rotating hashed refresh tokens (30d, reuse revokes all
  sessions), logout revocation, guarded write endpoints with ownership
  checks, JWT identity for Socket.IO (viewer-only when signed out) and
  LiveKit tokens, mobile secure-store session + auto-refresh. See
  "Auth (JWT)" above.
- Discovery wiring: `GET /categories`, `GET /shows/live` (+
  `GET /shows?status=`), `GET /feed` (mixed live/video/product, cursor
  pagination), `GET /products` search/filter/sort/pagination,
  `GET /search` combined results — all public, clean DTOs with seller
  summaries, real viewer counts, pinned product + active auction.
  Home/Explore/product-detail consume them in real mode with
  pull-to-refresh, load-more, and loading/error/empty states; mock mode
  mirrors the shapes. Seed catalog: 5 sellers, 16+ products, live +
  scheduled shows with auctions, shoppable videos.
- Auction closing & winner orders: 3s closing sweep
  (`@nestjs/schedule`), seller hammer (`POST /auctions/:id/close`),
  show-end closes live auctions; row-locked conditional close +
  unique `Order.auctionId` (idempotent, one winner order ever);
  winner order `PENDING_PAYMENT` (+₹49 shipping) with pending payment
  placeholder, guarded stock decrement, winner/seller notifications,
  `auction_ended` broadcast + `lastEndedAuction` for late joiners.
  Mobile: "Closing…" state, You-won banner with View order / Pay now
  stub, host hammer button, Orders + Notifications screens (bell badge,
  mark-read), mock mirrors. See "Auction closing & winner orders".
- API: health check; products list/detail/create; shows
  create/list-live/start/end/pin-product; auctions create/detail/close
  and a server-authoritative bidding service (transaction + row lock,
  minimum increment, anti-sniping extension, idempotency keys); orders
  create/list/detail (purchases + sales, own only); notifications
  list/mark-read/mark-all-read (own only).
- Prisma schema for the full data model (users, seller profiles, products,
  videos, live shows, show products, auctions, bids, orders, order items,
  payments, chat messages, follows, likes, saves, notifications, addresses,
  refresh tokens).
- Docker Compose for Postgres + Redis; `.env.example` for both apps.

Stubbed / TODO (marked in code):
- Auth polish: OTP provider is still a stub (codes in memory, no
  SMS/email sent; verify does issue JWTs). No password reset, email
  verification, or login rate limiting yet. Help & Legal rows are
  placeholders; the Railway endpoint is a placeholder constant
  (`CLOUD_API_URL` in `apps/mobile/src/lib/settings.ts`) to replace
  after deploying the API.
- Live video polish: no recording/egress, no LiveKit reconnect token
  refresh (tokens last 2h). Socket/REST CORS allows any origin unless `WEB_ORIGIN` is set
  (set it to the Vercel domain in production).
- Payments: Razorpay test-mode checkout + signature verify + webhook are
  implemented (see "Feature expansion" above) but untested against live
  Razorpay until test keys are added; without keys only the labelled
  demo confirm works. Dashboard payouts card is still an estimate (90%
  of 30-day revenue); Schedule show quick action is a placeholder.
- Auction closing at scale: the sweep is a 3s DB poll (safe across
  instances thanks to row locks + unique winner order); a Redis-backed
  delayed-job queue is the planned upgrade. Winners aren't auto-charged
  yet — orders sit at PENDING_PAYMENT until the winner taps Pay now.
- Feed ranking is simple scoring (live first, recency/engagement), search
  is SQL `contains` (no search index), and like/save/follow are local
  only. Push notifications and video upload/transcoding: not started.
  Image upload is local-disk only (S3/Cloudinary is future work). Account screen still reads local
  identity/settings.

## iOS build (IPA) with EAS Build

ShopOn is configured for iOS in `apps/mobile/app.json`
(bundle ID `com.example.shopon` — change it to your own reverse-domain ID
before submitting, version `0.2.0`, build number `2`, camera/microphone/
photo-library usage descriptions for live selling and product upload) and
`apps/mobile/eas.json` (development / preview / production profiles, all
currently demo mode with `EXPO_PUBLIC_USE_MOCKS=true`).

**Honest limit:** an installable, signed IPA cannot be produced on a
Linux/Windows machine or in this repo alone. iOS apps must be code-signed
with an Apple certificate tied to *your* Apple account. Expo EAS Build
does the signing/building on Expo's Mac servers once you sign in with your
own accounts — nobody else can do that step for you, and you should never
share your Apple password with anyone (EAS prompts you directly).

### What you need

1. A free **Expo account** — <https://expo.dev/signup>
2. **Apple Developer Program** membership (**US$99/year**) —
   <https://developer.apple.com/programs/> — required for TestFlight,
   App Store, and ad-hoc installs on registered test devices.
   (A free Apple ID only allows 7-day personal-device builds made with
   Xcode on a Mac you own; it cannot produce a shareable IPA/TestFlight.)

### Build commands (run on your PC, one line at a time on Windows)

```powershell
npm install -g eas-cli
cd C:\dev\app\apps\mobile
eas login
eas init
eas build --platform ios --profile preview
```

- `eas init` links the app to your Expo account (adds your project ID).
- During the first iOS build, EAS asks you to sign in to your Apple
  Developer account and creates the distribution certificate +
  provisioning profile for you — just follow the prompts.
- **Preview profile** = internal distribution. For ad-hoc device installs,
  register each test iPhone first, then rebuild:
  `eas device:create` (gives a link/QR to open on the iPhone to register
  its UDID), then run the preview build again.
- **Production profile** (TestFlight / App Store):
  `eas build --platform ios --profile production`, then
  `eas submit --platform ios --profile production` to upload to
  App Store Connect / TestFlight (you'll need the app record created in
  App Store Connect with the same bundle ID).

When a build finishes, EAS prints a build page link where you can
download the **.ipa** (preview/ad-hoc) or install via **TestFlight**
(production). The same profiles also build Android:
`eas build --platform android --profile preview` (APK) or
`--profile production` (AAB for Play Store).

### Before a real (non-demo) release

- Change `EXPO_PUBLIC_USE_MOCKS` to `false` in the production profile in
  `eas.json` and set `EXPO_PUBLIC_API_URL` to your deployed API URL.
- Change the bundle ID from `com.example.shopon` to your own, and remove
  the demo accounts from the seed.
- Real LiveKit video needs the development/production native build (not
  Expo Go) plus LiveKit keys on the API, as described above.

## Notes

- Money is stored as integer minor units (paise) everywhere — never floats.
- The API is a modular monolith on purpose: modules have clear boundaries so
  they can be split into services later if scale demands it.
- Never commit real `.env` files or secrets; only `.env.example` is tracked.
