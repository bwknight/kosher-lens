# KosherLens mobile purchase setup

The native apps use com.yakovabrams.kosherlens. Web visitors keep the existing scanner without a store prompt. These target prices must be set in each store. The app only displays prices provided by that store. Check the nearest available local price and other territories before publication.

| Plan | Israel price target | App Store product ID | Google Play |
|---|---:|---|---|
| Free | ₪0 | No product | No product |
| Travel, 14 days | ₪9.90 once | com.yakovabrams.kosherlens.travel14 | kl_travel14 |
| Pro, monthly | ₪12.90 | com.yakovabrams.kosherlens.pro.monthly | kl_pro / monthly |
| Pro, yearly | ₪79.90 | com.yakovabrams.kosherlens.pro.annual | kl_pro / annual |

## What customers get

Basic barcode scans, manual and name search, OCR, certification details and conditions stay free. Installed apps share one local allowance across packaging, symbol and shelf checks. A successful visual suggestion or symbol detection counts as a result even when kosher status remains unclear. Failed recognition costs nothing. One live shelf session lasts up to five minutes on Free. Free history displays the most recent 20 entries in each country. Paid plans remove these limits. All users retain the bundled offline data. Online-only authority checks still require a connection.

The 10 free credits reset at 00:00 UTC on the first day of each month. Usage is local to one app installation. Reinstalling or clearing storage can reset it. Byte-identical images count once per month. No images, hashes or credit records go to the billing server. The trial is a usage allowance, with no automatic conversion. Purchases restore within the same store. No cross-platform account is provided.

## Apple

1. Select a signing team in KosherLens/KosherLens.xcodeproj. Confirm the bundle ID, enable In-App Purchase and use a new build number. Complete the Paid Apps agreement and banking in App Store Connect.
2. Create Travel as a non-renewing subscription. The app uses the verified purchase time plus 14 days. Create both Pro products at the same level in a single subscription group with 1 month and 1 year durations. Do not configure introductory offers without adding offer disclosures.
3. Supply localized names, review screenshots, privacy URL and the standard Apple license or your custom terms. Submit the initial products with the app. Test on a sandbox Apple account and TestFlight before release.

## Google Play

1. Use JDK 17, Android SDK 36 and Gradle 8.11.1. Run `gradle -p android assembleDebug bundleRelease`. The GitHub mobile workflow produces a debug APK and unsigned Android App Bundle. For distribution generate a signed bundle in Android Studio using the private upload key. Do not commit keys.
2. Create kl_pro as one subscription with two auto-renewing base plans, monthly (P1M) and annual (P1Y). Use regular prices. Create kl_travel14 as a one-time buy option with no multi-quantity. It stays owned for 14 days, then the server consumes the expired item on the next check so the user can buy again.
3. Enable the Google Play Android Developer API. Give a dedicated service account access to this app's orders and subscription management. Supply its JSON only as the server secret KL_PLAY_SERVICE_ACCOUNT. Deploy this branch's server to the configured Railway endpoint before testing. Without configuration the server disables Play checkout. Test credentials and acknowledgements in internal testing before rollout.
4. Use a license tester on the internal track. Verify camera permission, file picker, offline OCR, dashboard receipt, acknowledgement and restoration. Android checks purchases on app start and resume. Cached paid access lasts at most 24 hours offline or until store expiry, whichever comes first. Pending payments require confirmation before access.

## Release checklist

- Test all plans on store sandbox accounts, including cancellation during checkout, failed payments, renewal, expiration, grace, refund and restore on a second device. Check price and period in the system sheet.
- Test the 10th and 11th credit, a repeated photo, a shelf freeze, and switching countries. Keep basic barcode and OCR accessible after exhausting the allowance.
- Review data collection and publish the privacy policy. Disclose automatic scan reports, including time, country, scan method, product details, status and random scan ID, retained on the server for 90 days. Android sends Play tokens to the Railway verifier. Do not log them. Verify privacy labels and data safety forms separately.
- Run npm test and both mobile builds. Use signed builds for store testing. CI compilation alone does not validate live purchases.
