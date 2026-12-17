# ForgeFit rollback compatibility

This branch keeps the previous UI, but it preserves newer nutrition preferences and activity settings during normal use. An explicit reset still clears the diary and the newer routines/fasting storage. It is an emergency fallback candidate only, not a release request.

## Acceptance test

Build and serve each pinned source locally using the same dependency resolution: original `250079f`, integrated candidate `c1dc6c9`, and this compatibility commit. With Python Playwright and Chromium installed, run `python tests/rollback_same_origin.py OLD_PORT CANDIDATE_PORT COMPAT_PORT`. The test switches behind one disposable origin and checks legacy diary data, weekday/meal goals, activity preference saves, and explicit reset. Never run against real diaries. Local Chromium is not Safari or a production rehearsal.

The unpatched original is not a safe rollback target after people use new nutrition settings. Confirm this exact fallback artifact and release instructions before promotion. A stale original tab can still write an older schema; close or reload old tabs during release testing. Cross-tab coordination and signed iPhone testing are separate gates.
