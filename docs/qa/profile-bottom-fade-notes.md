# Profile bottom-only fade

Scope: remove the horizontal gradient pseudo-element from `src/app/community.css`. Retain the image's vertical alpha mask, all dimensions, spacing, breakpoints, and user data.

Verification: `node docs/qa/check-profile-refinement.mjs` checks the actual `/u/solodev` uploaded cover at widths 360, 390, 768, 1187 and 1440 in both themes. It requires exactly one cover, a loaded image, no fixture, no generated side overlay and no filter, with the vertical mask retained. Screenshots use `profile-bottom-fade-*-actual-cover.png`; current measurements and runtime errors are in `profile-refinement-results.json`.

Correction: earlier `profile-refinement-*-cover-fixture.png` screenshots contained an extra fixture alongside the account's uploaded cover, and earlier `*-no-cover.png` labels were inaccurate. Those screenshots and earlier 20-check claims must not be used as evidence. The updated runner never injects a fixture, never treats a real cover as absent, and reports `passed` only when zero runtime errors occur. Authenticated owner editing and the no-cover state are outside this scoped check.

Production build and lint logs: `profile-bottom-fade-build.log` and `profile-bottom-fade-lint.log`. No commits, pushes, or database writes.
