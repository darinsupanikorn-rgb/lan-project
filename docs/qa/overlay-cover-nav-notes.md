# Hero overlay, profile banner, navigation icons

Scope: `community.css`, `HeroCarousel.tsx`, `Topbar.tsx`, and the profile page.

- Hero navigation is a child of the banner and absolutely positioned 16px above its bottom. Content reserves 88px below the copy/actions.
- Profile cover renders before the summary, with a 170px desktop / 110px mobile height.
- Four decorative stroke SVGs accompany the existing top navigation labels. Existing mobile navigation visibility rules remain in place.

Validation commands:

```sh
npm run lint
npm run build
node docs/qa/check-overlay-cover-nav.mjs
```

The browser script uses the existing local Chrome CDP endpoint at port 9222 and opens/closes its own tab. It checks all available hero slides in both themes at 360, 390, 768, 1024 and 1440px, actual arrow/dot clicks, horizontal overflow, and cover positioning. Results are written to `overlay-cover-nav-results.json` on success.

The existing `/u/kant` and `/u/solodev` accounts have no cover. Cover geometry is therefore exercised using a DOM-only `.profile-cover-media` fixture inserted before `.profile-summary` and the existing `has-cover` class. Screenshot fixtures show a plain gradient, not an uploaded or modified account image. The source JSX order is inspected separately. No login, database changes, or user-data writes are part of this test.

The earlier `check-home-fixes.mjs` asserts the superseded below-banner navigation behavior and should not be used to verify this change.

Run the browser suites sequentially: real CDP mouse input can be affected by competing active tabs. `check-categories.mjs` now waits for hydrated pagination controls rather than only server-rendered tiles. Its final run passed all five widths (360, 390, 768, 1440, 1920), next/last/reset controls and category navigation with no broken images or runtime exceptions.

The final production build includes the parent's updated eight category image mappings. The verified port-3000 server was restarted after that build; current listener at handoff is PID 27268. Full-app lint and production build both exited 0.
