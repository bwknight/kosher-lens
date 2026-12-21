# KosherLens for iPhone and self-hosted deployments

Open KosherLens/KosherLens.xcodeproj on a Mac, select your signing team and iPhone, and run the app. It includes the scanner UI, country data, language packs, package recognition and shelf models. A fresh install can start in airplane mode. The existing guided countries still require the authority's website for current confirmation. Follow package, expiry, origin and lot restrictions. Image matches are candidates for review.

## Your server

From this directory run `docker compose up -d --build`. Alternatively run `HOST=127.0.0.1 PORT=8080 node server/server.cjs` using Node 24. The web client is at /, status at /health and the mobile release at /catalog/v1.json. Put your HTTPS reverse proxy in front of 127.0.0.1:8080. Both server and mobile use the same Web directory. Keep the release scripts and Web directory together.

On the phone tap **Update offline catalog**, enter the full HTTPS catalog URL, and tap Update. To preconfigure all installations, add the string CatalogUpdateURL to KosherLens/Info.plist before building. Each subsequent cold launch checks once in the background with If-None-Match. The initial version tag is bundled. Unchanged data returns HTTP 304 with no body. A changed release downloads in full, is staged locally, then becomes current. A failed download leaves the previous release available. An open results dialog can finish before the page reloads. Selecting a country, typing a query and scanning a shelf use the local copy. The optional external reference import sends a barcode to Open Food Facts only if selected. External authority links open their own sites.

## Private catalog dashboard

Configure a strong unique password in the host environment (or the Compose project's private .env file) as `KL_ADMIN_PASSWORD`. From the extracted project run `docker compose up -d --build`. Open `http://127.0.0.1:8080/admin` on that host and sign in with username `admin` and the configured password. For remote access use HTTPS through your reverse proxy or an SSH tunnel. Without the password the admin routes are disabled. Dashboard authentication is separate from the public scanner and mobile catalog.

Select **Check sources** to contact the configured authorities. Each result records the observed response and check time. Guided sources show their coverage separately from dated local snapshots. Reachability alone cannot establish a product's certification.

1. Prepare a refreshed Web directory using the import and validation procedures in server/REFRESH.md. For a first staging copy run `mkdir -p staging && cp -R KosherLens/Web staging/` from the project root. Work on that copy and regenerate the affected version and barcode indexes. Keep your import tools pointed at staging. For subsequent releases use your latest approved working copy as the starting point.
2. Select **Load staged catalog** to compare that copy with the current release. Replacing files in staging after loading does not change the candidate under review. Filter by country or product and expand rows to compare published and proposed values, including package markings, expiry, lots and conditions. Index-only changes show the index fingerprints.
3. **Publish release** activates the entire candidate at /catalog/v1.json and on the web scanner. **Reject release** leaves the current version active. Phones configured with this server's HTTPS catalog URL receive the new version on their next update check. Existing Android builds with embedded snapshots need a separate app update.
4. The named Docker volume `catalog-state` holds approved snapshots, the pending release, source check results and review history. Preserve it when updating the single server instance. With Node directly, use KL_STATE and KL_STAGING to override the default catalog-state and staging/Web directories. Use one writer per state directory.

Run `node server/test-admin.cjs` to exercise the approval workflow on a temporary copy. No production catalog is changed. The existing ChatGPT site and its scheduled refresh operate independently. Preserve all bundled third-party notices.

## OpenAI dependency and token estimate

The supplied scanner, catalog service, release generator and source monitor use zero OpenAI API tokens. OCR, barcode recognition, product matching, shelf inference and conditional downloads run without an API key. Server hosting, storage and bytes transferred are separate costs. The chatgpt.site address, ChatGPT-managed publishing, and the existing ChatGPT scheduled task belong to OpenAI. You can replace their functions with your own domain, deployment and scheduler. No OpenAI-hosted model is needed. A proprietary OpenAI API model, if added later, would run as a hosted service. A local or independently hosted model would be a different implementation. External authorities still control their own listings.

For an optional AI fallback, estimate monthly calls as scans × fraction escalated × average calls per escalation, including retries. For example, 10,000 scans × 5% × 1 call gives 500 calls. At an illustrative 1,200 input and 150 output tokens each, that is 600,000 input and 75,000 output tokens. Sample representative requests, including shelf images at the chosen detail level, and average the usage returned by the API. Include system instructions, tools, images and any billed reasoning tokens. Use the actual model's rates per million tokens. Cost = [(input − cached input) × input rate + cached input × cached rate + output × output rate] / 1,000,000, plus separately billed tools if enabled. Rates: https://platform.openai.com/pricing/

## Verification on iPhone

Install, enable airplane mode, then try the Italy barcode 8005613000005 and an unknown barcode. Test a label and a live shelf with multiple packages. On an HTTPS server, verify one conditional request per cold launch, zero catalog requests across repeated searches, then publish a changed reviewed catalog and restart the service. Check the next launch installs it and a later offline restart retains it. Test interruption during download. These device checks require Xcode and a physical iPhone.
