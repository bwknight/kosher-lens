# KosherLens 3

Open KosherLens.xcodeproj with Xcode 15.2 or newer, select your signing team and use an iOS 17+ iPhone with VisionKit Data Scanner support. The endpoint in Lens.swift points at the isolated Railway ver3 deployment.

For local development use Node 24. Run `node test.mjs` then `ADMIN_TOKEN="$(openssl rand -hex 32)" node server.mjs` with a saved token in place of the random value if you need dashboard access. Railway uses the Dockerfile, port 8080, ADMIN_TOKEN and a persistent volume at /data. Use one replica. Never commit credentials.

Open /admin and enter ADMIN_TOKEN. Add exact GTINs or review unknown scans. Enter a distinctive label name, evidence URL, applicable restrictions and validity date. Both decisions require manual verification. The database starts empty. Expired decisions display as unverified. All review fields are public. Restrict access to the admin token.

Photo and live label suggestions use normalized complete catalog names. Label matches alone cannot establish certification. Live verdicts require visible EAN barcodes. Tap a result to read conditions. Reset to refresh a scan session. Relaunch to refresh name suggestions. Statistics count accepted barcode queries, including manual entries in the active mode. Images stay local. Public scan submissions are unauthenticated and statistics can be skewed. Before broad rollout add traffic controls, backups and device testing.
