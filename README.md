# KosherLens 2

An iPhone app that checks whether a product is kosher by barcode, photo or live shelf view, with a server and an admin dashboard.

- `server/`: TypeScript API (Fastify, Postgres). `src/rules/verdict.ts` is the only code that decides a verdict.
- `admin/`: React dashboard, served by the server at `/admin`.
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
npm ci --prefix server && npm ci --prefix admin
npm run build --prefix admin
npm run dev --prefix server              # dashboard at http://localhost:8099/admin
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
1. Create a project from the GitHub repository. Railway uses the `Dockerfile`.
2. Add a Postgres service, and set `DATABASE_URL` to `${{Postgres.DATABASE_URL}}`.
3. Add a volume mounted at `/data`. It holds product photos. Keep one replica.
4. Set `ANTHROPIC_API_KEY`, `AI_DAILY_BUDGET_USD`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` (12 characters or more).
5. Generate a public domain, then open `/admin`.
6. In the dashboard, open **Published lists**, fetch the Israeli register, review it and publish.

## Build the app
`ios/project.yml` is the source for the Xcode project. After changing it, or adding files, run `xcodegen generate` in `ios/`.
Set `API_BASE_URL` for Release to the Railway address, choose your team under Signing, then run on an iPhone. App Store uploads need Xcode 26 or later.

## List data
- **Israel:** Chief Rabbinate register of approved imports, from data.gov.il (open licence). Imported products only.
- **Italy:** Italian Rabbinical Assembly list, published by the Jewish Community of Bologna. No reuse terms are stated, so ask them before publishing it in the app.
- **France (Paris Consistoire) and UK (KLBD):** not included. A Consistoire edition we found requires written permission for reuse, and we found no KLBD reuse terms. With permission, upload them as CSV.
- **Product names:** Open Food Facts, under the ODbL.
