# ForgeFit development hub

Updated: 2026-12-16. This is the roadmap, feature checklist, research index, bug tracker, and changelog for the existing app. The status labels describe what has actually been verified, not what is merely in a build.

## Release baseline

| Area | Status | Evidence / remaining gate |
| --- | --- | --- |
| Production | Unchanged as of baseline | GitHub main at `250079f`; no production merge or promotion in this cycle. |
| Preview candidate | Build and local browser checks passed | `feature/mobile-design-healthkit` at `ea935f5`; two Vercel build checks passed. Direct Vercel app-host access and actual iPhone Safari are not verified. |
| Mobile interface | Implemented; browser-tested | Midnight Indigo, seven routes, Quick Actions, back navigation and reduced motion. Sample-data screenshots of all screens were made at phone size. |
| Premium-style nutrition | Implemented in preview; browser-tested where noted | Gram/percent/weekday and meal goals, diary and portion logging, net-carb estimates with missing-data labels, reports, CSV, recipes and routine templates. Review feature-specific evidence before labeling complete. |
| Voice entry | Partial | Editable voice-assisted search, not automatic meal parsing. Typed fallback tested; real microphone is not verified. |
| Apple Health | Native source implemented; device test blocked | Read-only, on-demand daily steps; mock tested. No signed build or physical HealthKit verification. No browser or background sync. |
| Meal Scan and Fitbit food sync | Not implemented | Meal Scan requires a measured prototype; Fitbit requires appropriate provider access. Premium+ meal planning and grocery are separate scope. |

## Roadmap

| Priority | Work | Exit criteria |
| --- | --- | --- |
| P0 | Verify the release candidate in hosted preview | Identify the exact app URL for the intended SHA, open it on an iPhone; log a sample meal, check ring/macros, reload, edit/delete, check back and keyboard behavior. Compare on a small screen and with larger text. Keep production data untouched. |
| P0 | Rehearse same-origin upgrade and rollback | Do not roll back directly to unpatched `250079f` once new preferences are in use. Verify the staged compatibility artifact and release instructions; include stale-tab and Safari checks. |
| P0 | Harden lookup and meal-coach paths | Bound API inputs and external request time, make supported fallback behavior explicit, review server-side feature controls, add reproducible tests. Do not enable metered providers until privacy, quotas and access are reviewed. |
| P0 | Verify Apple Health steps | Use Xcode, a suitable Apple signing team and a real iPhone. Verify the exact trusted preview HTTPS root, then compare one day with Health, confirm manual/CSV entries survive, and verify no-data, disconnect and permission behavior. Use a separate test diary. |
| P1 | Audit nutrition and performance | Fixture coverage for g/oz/mL, unknown serving units, nutrient conversions, net-carb coverage, provider timeout and fallback. Put source and units in user-visible review. Record timings before judging improvements. |
| P1 | Complete true multi-day logging | Select several dates for one food/recipe and review once; independent entries, cancel does not write, repeat tap does not duplicate, reload persists. No goal or diary schema changes without migration evidence. |
| P1 | Test what the design draws attention to | Compare old/new on first tap, calories-left reading, and protein-to-goal reading. Record correctness and time; do not treat long dwell as retention. |
| P2 | Prototype camera Meal Scan | Catalog-backed candidates and editable quantities, mandatory save confirmation, camera-denial/manual fallback, no photo retention by default. Score a fixed set of diverse sample meals before calling it working. No new paid service without approval. |
| Later | Evaluate Fitbit, email digests, and service-backed support | Separate parity from local workarounds; require provider access, privacy review and maintenance cost. |

## Current sprint and nutrition test fixtures

- **Implemented on separate branches; awaiting hosted preview and review:**
  - [Meal Coach hardening](https://github.com/aayushp0424-ops/ForgeFit/commit/68c7682170f7f4c5c492c14fbe5d44337b2bf448): built-in suggestions only, safer input handling and exclusion flow; local optimized Next build, four handler regression tests and four HTTP checks passed.
  - [Multi-day catalog logging](https://github.com/aayushp0424-ops/ForgeFit/commit/5e81f7d18b53b6452f249bae790c4f21766ca7d4): choose one to seven days and review once. Local optimized build, three date tests and phone-size Chromium checks passed; cancellation, repeat submit, independent entries and reload tested. Recipe/custom batch and physical iPhone still unverified.
  - [Nutrition unit guard](https://github.com/aayushp0424-ops/ForgeFit/commit/a7c85bf73a96aadce5390b29fdedec04c7f137ec): volume-only records are not converted to mass, unknown serving units are not labeled as grams, and blank or malformed values do not become measured zeros. Local optimized build, four unit tests and two fixture-backed production-mode API checks passed. Native per-mL catalog logging and label-region-aware net carbs remain open.
- **Combined candidate:** [`preview/forgefit-review-dec16`](https://github.com/aayushp0424-ops/ForgeFit/tree/preview/forgefit-review-dec16) at [`c1dc6c9`](https://github.com/aayushp0424-ops/ForgeFit/commit/c1dc6c96f8ff532149f275ef61b660752c5f74fb). This combines the three feature branches with the redesigned app. The optimized build, all 11 regression tests, and a local phone-sized browser flow passed (multi-day save, Home, reload, delete one date independently, Coach exclusions). Hosted sign-in and physical iPhone testing are separate checks.
- **Next:** Verify the hosted app at the candidate SHA, then run the native Apple Health test on a signed iPhone build. Browser evidence remains useful but separate.
- **Nutrition fixtures to add before rollout:** For an explicitly mass-based item with 200 kcal and 10 g protein per 100 g, a 30 g portion should give 60 kcal and 3 g protein; an ounce uses the mass conversion. A drink with only a volume-based label must not silently expose a gram conversion or assume its density is water. Where structured per-serving values exist, compare to the package's stated serving. For micronutrients, test conversions between g, mg and µg as well as missing vs actual zero. Validate EU-profile and US-profile carbohydrate examples separately, and treat unknown label basis or missing polyols as incomplete rather than silently subtracting fibre twice or marking the estimate complete. For provider delays, measure the same successful request, slow-provider fallback, and both-provider outage; distinguish no match from an outage and verify cached results are marked appropriately.
- Provider references: [Open Food Facts nutrition schema](https://openfoodfacts.github.io/documentation/docs/Product-Opener/schemas/schemas/product_nutrition/), [USDA FoodData Central portion documentation](https://fdc.nal.usda.gov/Foundation_Foods_Documentation/), and [EU label definitions](https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng). These are fixture requirements, not completed test results.

## Bug and risk tracker

| ID | State | Issue / next verification |
| --- | --- | --- |
| FF-01 | Blocked on access | Candidate Vercel checks pass but they point to deployment management pages; verify actual app URL and iPhone access without relaxing project-wide protection. |
| FF-02 | Blocked on device/signing | Real HealthKit permission, count accuracy and entry preservation remain unverified. |
| FF-03 | Open | API input, fallback and deployment configuration need regression coverage and release review. |
| FF-04 | Open | Provider serving and nutrient unit ambiguities need labeled fixtures and a measured response-time baseline. Track legacy liquid records that lack serving metadata and stale fallback after provider recovery. |
| FF-05 | Open | Real microphone support and refusal behavior need device QA. |
| FF-06 | Reproduced; compatible fallback tested locally | A direct rollback to the previous production app drops weekday/meal settings. On a disposable Chromium origin, the [compatibility fallback](https://github.com/aayushp0424-ops/ForgeFit/commit/07a69ab1b2b71429e7264e67578490189bbd227b) preserved diary entries, new preferences and the workout-credit toggle through upgrade and rollback. Explicit reset cleared the fixtures. Hosted fallback and stale-tab/Safari behavior remain unverified. |

## Research and setup

- [Mobile design evidence and accessibility rationale](MOBILE_DESIGN_RESEARCH.md)
- [Feature-by-feature Premium comparison](PREMIUM_FEATURES.md) and [official tier comparison](https://support.myfitnesspal.com/hc/en-us/articles/34889191368077-The-difference-between-Free-Premium-and-Premium)
- [Official multi-day workflow](https://support.myfitnesspal.com/hc/en-us/articles/33535658002061-Multi-Day-Logging-with-MyFitnessPal-Premium)
- [Native Apple Health setup and device checklist](IOS_HEALTHKIT.md)

## Changelog

- **2026-12-17:** Reproduced loss of new nutrition settings on a direct rollback with synthetic data. Prepared and browser-tested a compatibility fallback on its own preview branch. No production change.

- **2026-12-16:** Established this hub and release gates; triaged preview access, Apple Health verification, API and nutrition QA. Pushed separate, locally verified Meal Coach, multi-day catalog logging, and nutrition unit guard branches. No app release.
- **2026-12-15:** Preview candidate added research-backed mobile polish and native Apple Health step-read source; prior preview work covered theme, navigation, and local Premium-style features. Captured all seven routes and Quick Actions from the candidate build. No production change.

## Working rules

One owner per set of files. Use feature branches and preview deployments, then review QA evidence before production. A feature is complete only once implemented, tested and verified on its target; browser mocks are not iPhone evidence. Keep API keys, private health information, and undisclosed sensitive findings out of source and reports. Use only synthetic QA data. No added paid credits or features that incur service charges without approval. Keep progress reports tied to commits and dated tests, and show tool usage only when observable.
