# KosherLens 3

Open KosherLens.xcodeproj with Xcode 15.2 or newer, select your signing team and use an iOS 17+ iPhone with VisionKit Data Scanner support. The endpoint in Lens.swift points at the isolated Railway ver3 deployment.

For local development use Node 24. Run `node test.mjs` then `ADMIN_TOKEN="$(openssl rand -hex 32)" node server.mjs` with a saved token in place of the random value if you need dashboard access. Railway uses the Dockerfile, port 8080, ADMIN_TOKEN and a persistent volume at /data. Use one replica. Never commit credentials.

Open /admin and enter ADMIN_TOKEN. Add exact GTINs or review unknown scans. Enter a distinctive label name, evidence URL, applicable restrictions and validity date. Both decisions require manual verification. The database starts empty. Expired decisions display as unverified. All review fields are public. Restrict access to the admin token.

Photo and live label suggestions use normalized complete catalog names. Label matches alone cannot establish certification. Live verdicts require visible EAN barcodes. Tap a result to read conditions. Reset to refresh a scan session. Relaunch to refresh name suggestions. Statistics count accepted barcode queries, including manual entries in the active mode. Images stay local. Public scan submissions are unauthenticated and statistics can be skewed. Before broad rollout add traffic controls, backups and device testing.

## Regional snapshots

At startup import.mjs rebuilds searchable reference records from data/ in one transaction. The source files come from the same repository at 8a6dc27 (KosherLens/Web and server/ajdut-records.json). ARI Italy and VKC Colombia snapshots date to 2026-12-14, Ajdut Argentina to 2026-12-15 and Israel Chief Rabbinate imports to 2026-12-17. Refresh files and snapshot labels together. These are static lists. Check redistribution terms before a wider release.

Only unique checksum-valid Italian and Argentine barcode matches get Listed status. This indicates a historical regional listing and requires confirmation. Admin decisions take priority across restarts, including expired and unverified reviews. The dashboard searches all four lists, including expired certificates. Israeli codes may refer to lots. No Indian, US or other market eligibility is inferred.

## Browser scanner

Open / over HTTPS. Barcode stops on one read. Live shelf tracks visible barcodes, with one lookup per code per camera session. Photo accepts an image from the camera or library and falls back to English OCR for possible catalog matches. Confirm the printed code before choosing a suggestion. The scanner processes frames locally using BarcodeDetector where available, ZXing and Tesseract. Manual entry works without camera permission. /admin is the separate review dashboard. Third-party library notices are in web/licenses.txt and web/*.LICENSE.txt.
