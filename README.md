# KosherLens

This repository includes the iPhone project and web scanner in `KosherLens/`, the independent Node server in `server/`, and the administration UI in `dashboard/`. The server serves both interfaces and stores approved catalog releases on disk. Guided searches and source checks use external authorities. The scanner can run without an OpenAI API key.

## Run locally

Use Node.js 24 on macOS or Linux. With nvm, run `nvm install` then `nvm use` in the repository. Early Node 23 builds get the SQLite startup flag automatically and may print an experimental warning. If Node reports missing SQLite, switch to Node 24 and restart. Keep your existing .env and catalog-state directory. From the repository root, run

```sh
npm run setup
npm start
```

Setup creates a private `.env` with a random password and preserves an existing file. The runtime uses only built-in Node modules. Sign in to the [dashboard](http://127.0.0.1:8080/admin) with username `admin` and the value of `KL_ADMIN_PASSWORD`. The dashboard is disabled without a password. The [scanner](http://127.0.0.1:8080/) and [health endpoint](http://127.0.0.1:8080/health) are public to anyone with network access. Keep the default loopback binding for local use.

Search published records by product, barcode, importer, or certificate. Click a result to inspect restrictions. Counts include expired imports and individual Argentine barcode rows. Guided directories and personal photo references are excluded. Records are snapshots, so check source dates before use.

## Tests

```sh
npm ci
npm test
```

The standard suite exercises barcode recognition, simulated cameras, shelf processing, country routing, publication, authentication and rollback. Run `npm run test:server` for just the server tests. Separate model-building scripts and external image benchmarks require additional tooling or fixtures. On Windows use WSL to preserve the `server/dist` symlink.

## iPhone

Open KosherLens/KosherLens.xcodeproj on a Mac, select your signing team and iPhone, and run the app. It includes the scanner UI, country data, language packs, package recognition and shelf models. A fresh install can start in airplane mode. The existing guided countries still require the authority's website for current confirmation. Follow package, expiry, origin and lot restrictions. Image matches are candidates for review.

## Your server

From this directory run `docker compose up -d --build`. Alternatively run `npm start` using Node 24. The web client is at /, status at /health and the mobile release at /catalog/v1.json. Put your HTTPS reverse proxy in front of 127.0.0.1:8080. Both server and mobile use the same Web directory. Keep the release scripts and Web directory together.

On the phone tap **Update offline catalog**, enter the full HTTPS catalog URL, and tap Update. To preconfigure all installations, add the string CatalogUpdateURL to KosherLens/Info.plist before building. Each subsequent cold launch checks once in the background with If-None-Match. The initial version tag is bundled. Unchanged data returns HTTP 304 with no body. A changed release downloads in full, is staged locally, then becomes current. A failed download leaves the previous release available. An open results dialog can finish before the page reloads. Selecting a country, typing a query and scanning a shelf use the local copy. The optional external reference import sends a barcode to Open Food Facts only if selected. External authority links open their own sites.

## Private catalog dashboard

Configure a strong unique password in the host environment (or the Compose project's private .env file) as `KL_ADMIN_PASSWORD`. From the extracted project run `docker compose up -d --build`. Open `http://127.0.0.1:8080/admin` on that host and sign in with username `admin` and the configured password. For remote access use HTTPS through your reverse proxy or an SSH tunnel. Without the password the admin routes are disabled. Dashboard authentication is separate from the public scanner and mobile catalog.

Select **Check sources** to contact the configured authorities. Each result records the observed response and check time. Guided sources show their coverage separately from dated local snapshots. Reachability alone cannot establish a product's certification.

1. Prepare a refreshed Web directory using the import and validation procedures in server/REFRESH.md. For a first staging copy run `mkdir -p staging/Web && cp -R KosherLens/Web/. staging/Web/` from the project root. Work on that copy and regenerate the affected version and barcode indexes. Keep your import tools pointed at staging. For subsequent releases use your latest approved working copy as the starting point.
2. Select **Load staged catalog** to compare that copy with the current release. Replacing files in staging after loading does not change the candidate under review. Filter by country or product and expand rows to compare published and proposed values, including package markings, expiry, lots and conditions. Index-only changes show the index fingerprints.
3. **Publish release** activates the entire candidate at /catalog/v1.json and on the web scanner. **Reject release** leaves the current version active. Phones configured with this server's HTTPS catalog URL receive the new version on their next update check. Existing Android builds with embedded snapshots need a separate app update.
4. The named Docker volume `catalog-state` holds approved snapshots, the pending release, source check results and review history. Preserve it when updating the single server instance. With Node directly, use KL_STATE and KL_STAGING to override the default catalog-state and staging/Web directories. Use one writer per state directory.

Run `node server/test-admin.cjs` to exercise the approval workflow on a temporary copy. No production catalog is changed. The existing ChatGPT site and its scheduled refresh operate independently. Preserve all bundled third-party notices.

## OpenAI dependency and token estimate

The supplied scanner, catalog service, release generator and source monitor use zero OpenAI API tokens. OCR, barcode recognition, product matching, shelf inference and conditional downloads run without an API key. Server hosting, storage and bytes transferred are separate costs. The chatgpt.site address, ChatGPT-managed publishing, and the existing ChatGPT scheduled task belong to OpenAI. You can replace their functions with your own domain, deployment and scheduler. No OpenAI-hosted model is needed. A proprietary OpenAI API model, if added later, would run as a hosted service. A local or independently hosted model would be a different implementation. External authorities still control their own listings.

For an optional AI fallback, estimate monthly calls as scans × fraction escalated × average calls per escalation, including retries. For example, 10,000 scans × 5% × 1 call gives 500 calls. At an illustrative 1,200 input and 150 output tokens each, that is 600,000 input and 75,000 output tokens. Sample representative requests, including shelf images at the chosen detail level, and average the usage returned by the API. Include system instructions, tools, images and any billed reasoning tokens. Use the actual model's rates per million tokens. Cost = [(input − cached input) × input rate + cached input × cached rate + output × output rate] / 1,000,000, plus separately billed tools if enabled. Rates: https://platform.openai.com/pricing/

## Verification on iPhone

Install, enable airplane mode, then try the Italy barcode 8005613000005 and an unknown barcode. Test a label and a live shelf with multiple packages. On an HTTPS server, verify one conditional request per cold launch, zero catalog requests across repeated searches, then publish a changed reviewed catalog and restart the service. Check the next launch installs it and a later offline restart retains it. Test interruption during download. These device checks require Xcode and a physical iPhone.

## Version 25 testing release

This bundle combines the v21 through v25 changes. An existing server with persistent catalog-state keeps its published data when rebuilt. To upgrade a pre-v20 catalog, copy the contents of KosherLens/Web into staging/Web, stage the candidate and review before publishing. Install the new iPhone build to pick up scanner code changes. A catalog update alone only delivers data.

* v21 compares multiple photo crops with saved visual fingerprints. Sugat 1 kg identities are available in Israel alongside links for manual domestic searches.
* v22 counts unique barcodes within one live session. A first visual guess may change. Two agreeing frames mark a repeated suggestion. Conflicting candidates disappear after three views. Freeze for the full check.
* v23 adds a device-wide checklist. Personal requirements remain unverified, even after checking a product listing. The dashboard displays expired Israeli entries and the next 30 days of expirations.
* v24 adds opt-in contributions. In Scan a shelf, open My package photos & barcodes. Save examples with a barcode and a photo. Export includes names, country, barcode, visual fingerprint and metadata. Send the exported JSON to the administrator only with consent to share. The administrator chooses it under Package contributions. Staging transmits the eligible rows to the private server. Inspect each barcode and name against independent package evidence. Reject the batch if any are wrong. Publish distributes reviewed views through the self-hosted web and mobile catalog. No original images or certification approvals are imported. This updates the recognition index without retraining model weights. Published data and prior releases persist in server storage. Restrict access and agree on retention before accepting public contributions.
* v25 includes camera pause on backgrounding, release rollback review and iPhone build 25. Review previous release stages the previous complete catalog after a new publication. This can also restore older certification data, so inspect dates and restrictions before approving. Run node test-views.cjs and node test-admin.cjs from server with Node 24.

Before distribution, build and sign in Xcode. Test native scanning, camera backgrounding, JSON sharing, offline startup and updates on a physical iPhone. Confirm privacy disclosures, support URL, bundle ID and App Store metadata. This is source code, not a signed archive.

## Build 26 · Barcode framing

When a frozen shelf crop truncates a label, the scanner retries a single nearby barcode region from the original photo. Recovered results require package review. The web camera tries the full rotated frame every third read. The native iPhone DataScanner uses its own capture path. Keep both barcode ends and surrounding margins visible. Tests use simulated camera and shelf images.

## Scan analytics and manual review (build 27)

Run the updated server and scanner together. On an existing Compose installation use `docker compose up -d --build` and keep the catalog-state volume. On Node restart the process after updating the code. Install the new iPhone build for sharing. The iPhone uses the HTTPS origin of its configured catalog URL and posts to /api/scans. The default iPhone reporting endpoint is https://kosher-lens-production.up.railway.app when no catalog URL is configured. Configure your own endpoint before distributing a separate build. The separate hosted ChatGPT demo does not send events to this server.

1. Every new scan and selected listing is reported automatically. Open **Dashboard sync** to check pending events or retry. Random IDs identify individual scans. Typed queries, photos, raw OCR and preferences are excluded. Select **History** to flag an incorrect result.
2. Open **/admin** and click **Refresh scans**. Filter by period and country. Analytics cover all shared scans in that scope. The queue filters and text search narrow individual rows only. Each live shelf barcode counts once per session, including when the shelf is frozen. Image-only shelf candidates count on frozen or uploaded photos. Name coverage is not recognition accuracy. Client listing claims are untrusted and separate from admin decisions.
3. Choose **Unverified or flagged**, select a scan, choose a manual decision and click **Save status**. Product details, barcode, HTTPS authority link and notes are optional. Unedited details are preserved. Verify the underlying source yourself. The server checks fields and barcode checksums but does not evaluate an authority's claims. **Reviewed** lets you reopen a decision and inspect the latest ten edits. An admin decision with a valid barcode applies to that country and exact GTIN for 90 days. The newest save wins. Pending or unresolved clears it. Only approve all-lot decisions. Older scan-only decisions appear as prior reviews requiring package confirmation. POST /api/product-status returns only the decision, scope flag and optional public name. Scan names, notes, and links remain private. The official catalog is independent.

The client queues up to 200 unsent events for less than 89 days and retries on reconnect. The server stores 90 days of scans and their reviews in catalog-state/scans.sqlite and purges hourly while running. Protect and rotate backups separately. The dashboard uses a shared administrator login, so review history cannot distinguish individual staff. The write-only ingestion endpoint accepts client reports and has a global request cap. Use HTTPS and per-client rate limits at the proxy before exposing it publicly. No OpenAI service is involved.

### Scanner reliability (v39)

Use Node 24 and npm ci. Run npm run qa:release for the Docker build checks. The quality workflow runs isolated server and browser tests, including the Israel Tnuva ID-only result, report consent and admin review. The scheduled stress matrix exercises 500 synthetic codes with 100 transformations each. A wrong code is a failure even when the read rate improves. Synthetic accuracy is not a field estimate.

Keep private images in qa/private and generated metrics in qa/results, both excluded from Git and the container. Only submit test images with explicit consent. Admin approval for testing does not certify a product. Pending photos expire after 14 days and approved photos after 90 days. Use persistent KL_STATE for deployed reports. The production probe does not submit scans.

### Optional AI fallback (v40)

Set OPENAI_API_KEY as a private server variable in Railway and redeploy. KL_AI_DAILY_LIMIT defaults to 50 attempts per UTC day per persistent database. Set 0 to disable. This is a shared usage limit, not a dollar or user limit. Keep KL_STATE on persistent storage. Use one server replica. Monitor calls, returned token usage and web searches under admin Quality. Failed requests still reserve a slot. Usage excludes lost responses. Use provider billing for final costs.

After an unresolved scan the user can opt in to automatic barcode checks for the page session. Photos require a separate action each time. The server sends country and barcode or a resized photo through the Responses API with store disabled. Product search can pass search terms to the web search tool. No photos are retained by this module. OpenAI processing and retention policies apply. Product checks allow up to three web searches. With a barcode the cited record must supply the same GTIN. Without one, photos can identify a listing by brand, variant and size. A green AI result identifies a certifier listing, subject to the displayed conditions. Manufacturer statements are labeled separately. Neither creates an approved barcode record. A negative ingredient result requires a clear allowlisted ingredient and confirmation on the package. Unspecified fats and gelatin stay unresolved. Run node qa/ai.cjs for offline provider tests. Browser tests mock the provider endpoint.

### Shared barcode results (v41)

The server stores barcode-only AI suggestions in the existing persistent scans database, keyed by country and normalized GTIN. No photo-derived output, ingredients, errors or user identifiers enter this cache. A cited result with a product name lasts seven days, identity alone one day and unclear results one hour. A catalog revision invalidates suggestions. After expiry the next authorized request refreshes the result. Concurrent requests share one provider call per server process. Keep one replica.

Admin → AI product cache shows pending records, source links, time, expiry, hits and controls. Saving an identity never grants certification. Publishing a decision applies the existing 90-day country and barcode review policy. Removing that entry also withdraws the linked decision. A subsequent scan review supersedes it. Cache hits include passive views. Avoided calls count only explicit or automatically authorized checks served from cache. Estimated USD savings use the original input and output token counts at $8 and $40 per million respectively, excluding search fees and discounts.

### API calls and costs

Admin → API calls & costs reports daily UTC attempt counts including previous aggregate usage. New rows are retained for 90 days with country, request type, timestamp, model, status, token counts and web searches. Missing usage is unpriced. Estimated standard GPT-6.3 Astra short request rates are $8 per million input tokens, $0.40 per million cached input, $40 per million output and $0.01 per web search. Local cache reads do not create paid request rows. Basket calls use GPT-5.4 at $2.50 per million input tokens, $0.25 per million cached input and $15 per million output, with the same web search fee. The editable ILS conversion is indicative. Reconcile actual charges with provider billing.

### Shopping list (v44)

Choose a country and open Shopping list. Submit up to 15 unique product names. The initial pass uses the country catalog and cached results only. AI for unresolved items skips supported catalog matches. A separate AI store search can enrich known products. Each explicitly selected uncached line can consume one AI request with up to four web searches. These share the daily quota and use the basket category in API calls & costs. Closing the dialog stops additional queued requests. Shopping queries and successful results may be held in server memory for an hour. No photo, address or account is needed.

Only retailer links from retrieved web sources on the selected country's allowed domains are considered. Ranking counts each line once per chain. A country-level catalog result is a lead, not a guarantee of certification, price, branch stock or delivery. Check package requirements. Empty results are inconclusive. See server/basket.cjs for coverage and run node qa/basket.cjs for offline contract tests.

### Shopping list regression suite

Run `npm run qa:known` on Node 24 after `npm ci`. This is also part of `npm run qa`.
Use `KL_SEED=another-sample npm run qa:known` to vary the draw. Reproduction requires
the same seed, source release and eligibility date. See `qa/results/known-products.json`
for the sample, source references, ranks and failures. Tests use isolated catalog state
and disallow network and model calls.

The suite shuffles source rows by seeded hash and samples 2,000 distinct normalized
names without replacement, rotating between Israel, Argentina, Colombia and Italy
until each pool runs out or the target is reached. It uses a single basket item
per query and skips names the UI splits or the server cannot accept. Israeli
positives require current expiry, supervision, label text and no additional lot/date
fields. Conditional records must retain their restrictions. Finding a listing does
not certify a package. Each name runs against every app market, checking source
boundaries. Directory-only markets have no local certification positives in this
dataset. Additional checks cover case, spacing, unknown names, identity hints,
checksum rejection, generated EAN images and avoiding AI on catalog hits.

## Shared scanner decisions

Barcode, live and frozen shelf results use Web/resolution.js. A green source listing describes what the named source says. Package conditions, personal requirements, a conflicting label, and previous-scan-only reviews can still require inspection. Identity hints, saved embeddings and repeat sightings cannot by themselves establish certification.

The mobile bundle includes the product seed and offline lists. The server projects published data into products.sqlite under KL_STATE. Refresh is transactional on a release or Israeli directory change. POST /api/product-catalog takes a country and optional revision, and returns public index rows or an unchanged response. The client checks source versions, verifies import barcodes against the full local record, and rejects expired records. Reconnecting or returning to the app triggers revalidation. Changing the configured origin separates caches. User reports, admin notes and private photos are never included in the snapshot.

Review decisions still come from /api/product-status. Shelf requests can reuse a server-generated barcode result with withCache enabled. Shelf frames are analyzed locally and never initiate paid inference. An OCR worker reads up to two samples per stable track. Lost tracking discards the observations. Personal reference vectors and catalog photos provide name suggestions only.

Railway checks source availability daily unless KL_SOURCE_CHECKS=off. Israeli directories follow their validated refresh schedule. Changed supervision and manually curated listings require evidence review before publication. The refresh job does not extend a certification date just because a site responded. The B&D and Bamba seed snapshots expire after 30 days. Renew the date only after checking the source and exact variants.

Run npm run qa:release for the release checks. They include source-row searches, real GTIN comparisons, simulated rotation scheduling, controlled OCR, cached results and offline replay. Generated barcode tests and catalog queries do not measure recognition rates on physical shelves. Use consented package photos and a signed device build for field validation.
