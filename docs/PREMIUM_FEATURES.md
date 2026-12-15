# ForgeFit premium feature map

Reference: [MyFitnessPal's Premium documentation](https://support.myfitnesspal.com/hc/en-us/articles/360032625951-MyFitnessPal-Premium-features) and its [tier comparison](https://support.myfitnesspal.com/hc/en-us/articles/34889191368077-The-difference-between-Free-Premium-and-Premium). ForgeFit implements its own workflows and content; it doesn't use MyFitnessPal's catalog, branding, or content.

| Capability | ForgeFit on this branch |
|---|---|
| Ad-free use | Already ad-free. No change to accounts, subscriptions, or ads. |
| Barcode lookup | Existing camera scanner and public food sources. Product coverage differs. |
| Voice | On supported browsers, opt in to browser speech recognition, edit the transcript, run a food search, and confirm the portion before logging. Typed search always works. This is assisted search, not unrestricted natural-language meal parsing. |
| Multi-date and quick macros | Quick add and catalog portion entry support selected dates. Does not copy a whole meal in one action. |
| Goal customization | Default/weekday nutrition targets in grams or percentages, meal calorie targets, and per-meal macro totals. |
| Exercise calories | Opt in to walking and/or manually entered cardio credits. Credits affect calorie balance, not macro targets. |
| Dashboard and food analysis | Select a macro, fiber/sodium, or carb detail view. Rank logged foods by nutrient and see available-data coverage. |
| Net carbs | Estimates subtract reported fiber and sugar alcohols. Foods without fiber or with an ambiguous carb definition are excluded; unavailable sugar alcohol is labeled. No numbers are inferred for missing nutrients. |
| Timestamps | Optional editable time eaten, separate from the timestamp when the entry was saved. |
| Reports and export | Daily and weekly in-app digests for historical dates, with food, workouts, weight, and activity CSV downloads. No email delivery. |
| Recipes and routines | Original, bookmarkable recipes and editable workout templates. Log only after the user chooses to. |
| Fasting | Optional manual timer and removable local history, without targets or recommendations. |
| Meal photo recognition | Not enabled. Needs an approved on-device model or a configured image service, with input limits and a review-before-log flow. Don't expose a paid service to anonymous traffic. |
| Fitbit / Google food sync | Not connected. Needs partner credentials/scopes, account linking, secure token storage, explicit sharing permission, and a verified export mapping. Do not claim Apple Health steps already cover food sync. |
| Priority support | Not offered; requires a real support workflow. |

The official comparison separates meal planning, meal prep, dietary plan preferences, and grocery services into **Premium+**. Those are a separate release scope; no retailer integration is enabled.

## Theme
Midnight Indigo uses warm apricot for primary actions and mint for progress and selection. Relevant foreground/background pairs were checked against [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html); the direction also follows [Apple's dark appearance guidance](https://developer.apple.com/design/human-interface-guidelines/dark-mode) on contrast and surface separation. This is a dark theme, not a claim of full accessibility conformance.

## Data and release
The current browser-local store remains `forgefit:v1`; new nutrition fields have backward-compatible defaults. Fasting and workout templates have separate local keys. Preview domains do not see the production browser's diary. Use sample data for preview checks. Keep the default branch and production unchanged until review.
