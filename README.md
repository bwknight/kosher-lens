# KosherLens 2

An iPhone app and a browser app that check whether a product is kosher by barcode, photo or live shelf view, with a server and an admin dashboard.

**[Open the browser app](https://api-production-f0b42f44.up.railway.app/)** · [Admin dashboard](https://api-production-f0b42f44.up.railway.app/admin/) (sign-in required)

- `server/`: TypeScript API (Fastify, Postgres). `src/rules/verdict.ts` is the only code that decides a verdict.
- `admin/`: React dashboard, served by the server at `/admin`.
- `web/`: React browser app, served by the server at `/`. It has the same three scanning modes as the iPhone app.
- `ios/`: SwiftUI app for iOS 17 and later.

## How a verdict is made
The first rule that applies wins:
1. An admin's decision.
2. A current listing published for the shopper's country: same barcode, or same brand, name and size.
3. A clearly read symbol from an agency that is switched on in the dashboard. It counts for 180 days.
4. Otherwise **Unverified**, and the product joins the review queue.

Sources that disagree, lot-limited listings and unclear symbols are always Unverified. The AI only transcribes packaging. In live mode, Claude Haiku 5.5 reads frames and Claude Opus 5.6 must confirm a symbol before a badge turns green. Product photos go straight to Opus.

## Run locally
You need Node 22 or later and Postgres.

```sh
cp .env.example .env                     # fill in DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD
for d in server admin web; do npm ci --prefix $d; done
npm run build --prefix admin && npm run build --prefix web
npm run dev --prefix server              # browser app at http://localhost:8099, dashboard at /admin
```

To try everything without an API key, use an empty throwaway database. The demo has a scripted AI and sample scans:

```sh
cd server && DATABASE_URL=postgres://... npm run demo    # demo@example.com / demo-password-only
```

## Tests
```sh
cd server && npm run typecheck && npm test   # TEST_DATABASE_URL must name a database ending in _test; it is wiped
```
iOS: run the `KosherLens` scheme's tests in Xcode. The `KosherLensUITests` scheme needs the demo server running. In the simulator, live mode can play a video in place of the camera with the launch argument `-liveVideo /path/to/shelf.mp4`.

## Deploy to Railway
`.railway/railway.ts` describes the project: the `api` service built from the `ver2` branch, Postgres, and a volume at `/data` for product photos. Pushes to `ver2` deploy automatically only if a Railway project member has connected a GitHub account with access to this repository. Otherwise run `railway redeploy --service api --from-source`.

```sh
npm ci --prefix .railway
railway login && railway link
railway config plan          # preview
railway config apply
```

Then, in the `api` service:
1. Under **Variables**, add `ANTHROPIC_API_KEY`. Without it, only barcode scanning works.
2. Read the generated `ADMIN_PASSWORD` there and sign in at `/admin` with `ADMIN_EMAIL`.
3. In the dashboard, open **Published lists**, fetch the Israeli register, review it and publish.

## Build the app
`ios/project.yml` is the source for the Xcode project. After changing it, or adding files, run `xcodegen generate` in `ios/`.
Release builds use the Railway address in `API_BASE_URL`, and Debug builds use a local server. Choose your team under Signing, then run on an iPhone with the scheme set to Release. App Store uploads need Xcode 26 or later.

## List data
- **Israel:** Chief Rabbinate register of approved imports, from data.gov.il (open licence). Imported products only.
- **Italy:** Italian Rabbinical Assembly list, published by the Jewish Community of Bologna. No reuse terms are stated, so ask them before publishing it in the app.
- **France (Paris Consistoire) and UK (KLBD):** not included. A Consistoire edition we found requires written permission for reuse, and we found no KLBD reuse terms. With permission, upload them as CSV.
- **Product names:** Open Food Facts, under the ODbL.
