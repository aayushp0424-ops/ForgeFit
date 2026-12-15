# Apple Health step import

## What works in the code
The ForgeFit iPhone wrapper requests **read access to step count only**. On first connect in a session, a native confirmation precedes the Apple Health permission sheet. The web app and wrapper use one foreground, on-demand request for up to seven local-calendar days including today. The query returns daily sums, not source/sample detail. A missing day is omitted; an explicit zero is a valid result. Apple does not disclose read denial to apps, so an empty import is not proof of denial or permission. [Apple’s authorization guidance](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data) · [HealthKit setup](https://developer.apple.com/documentation/xcode/configuring-healthkit-access).

A single daily total is kept. Sync can update a prior Apple Health total, but never replaces a manual/CSV total or any legacy entry without a known source. This protects handwritten entries even when Apple reports zero. Disconnect cancels pending results and prevents subsequent native requests until reconnection. It does not revoke Apple's system permission or delete stored steps. To revoke system access, go to ForgeFit’s app permissions inside Health. No HealthKit raw data is stored or sent to ForgeFit’s server; the daily totals are saved in the wrapper’s local web storage. The wrapper is restricted to one HTTPS host, its main frame, and an active app session. Don’t add untrusted scripts to that host.

## Build and test on an iPhone
1. On a Mac with Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen), clone the matching ForgeFit branch.
2. In `native/ios/project.yml`, set the single `WKAppBoundDomains` entry to a trusted HTTPS hostname serving **this version** of ForgeFit. That host must be available to the iPhone without an off-domain sign-in redirect. The defaults do not publish this branch. A different hostname uses separate local diary storage.
3. Run `cd native/ios && xcodegen generate && open ForgeFit.xcodeproj`. Select the Apple signing team, choose a unique bundle ID if needed, and verify the target’s HealthKit capability. Do not commit personal signing settings.
4. [Build and run on a paired iPhone](https://developer.apple.com/documentation/xcode/running-your-app-in-simulator-or-on-a-device). Open Activity → Apple Health, connect, and allow access to Steps in the Apple prompt.
5. Compare imported days with known iPhone/Watch totals, including a day crossing a time-zone or clock change. Test denial/no readable data, deliberate disconnect during a slow read, and preservation of manual/CSV entries. Verify a Safari/Home Screen session still offers manual/CSV only. Test allowlisted navigation and external user-initiated links. No automatic background refresh is claimed.

A web deployment cannot update the native wrapper on an iPhone. Real HealthKit authorization and sample reads require signed native installation. The browser mock verifies the web side only.
