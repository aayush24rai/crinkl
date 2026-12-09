# Landing page brief (owner-approved 2026-12-08)

The public page a signed-out visitor sees at the app's root. It's the project's public face; recruiters and engineers will open it from the README. Mockup: `Landing.html` (exact colors, spacing and copy; it links Google Fonts, so never copy its markup or font link into `web/`).

## Behaviour
- Signed out, `/` shows the landing page. Signed in, `/` keeps today's behaviour (goes to the app). Deep links to app pages still go to sign-in when signed out.
- "Sign in" buttons go to the existing sign-in page.
- "Get in touch" is a `mailto:` link to the address in the mockup, subject "Crinkl". No form, no data stored.
- The top bar's section links scroll to the sections on the page.
- The English / Español switch uses the existing i18n module and the saved language. All landing copy goes into en.ts and es.ts (Spanish is a draft, like the rest).
- Footer: "Licenses" goes to the existing licenses page if it's reachable signed out; otherwise leave it out. There is no Privacy page yet: leave that link out (don't link to nothing).
- The landing page makes **no network requests** of its own (no Supabase calls, no fonts or images from other origins). The hero illustration is drawn with HTML/CSS (as in the mockup), not a screenshot.

## Copy rules
- Every claim must be true of today's app. Keep the mockup's wording unless a claim isn't true; then tell the owner.
- Neutral, project-style wording: no pricing, no "for your firm", no "customers", no sign-up promises. "Invite-only pilot" is fine.
- Synthetic names only (the mockup's are invented). Card digits only 1234, 0000 or 9999.

## Quality
- Matches the mockup at 1440 wide and reflows cleanly at 390 wide (phone).
- Lighthouse-style basics: one h1, landmarks, alt text or aria-hidden on decoration, visible focus, 44px targets, contrast as in the design tokens.
- A page title and meta description; Open Graph and Twitter card tags pointing to a same-origin image are optional, and only if no new image file is blocked by the repo's data-file rule (otherwise skip and tell the owner).

## Tests
- e2e: signed out, `/` shows the landing (h1 present); Sign in navigates to sign-in; Español switch changes the h1; zero requests to other origins; phone width has no horizontal scroll.
- Signed-in behaviour of `/` unchanged (existing tests stay green).
