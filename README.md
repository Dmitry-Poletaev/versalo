# Versalo

A static landing-page prototype for a fictional one-click Shopify translation product. Built with semantic HTML, responsive CSS and vanilla JavaScript. No build step, external dependencies, external tracking scripts, or backend.

## Run locally

Open `index.html` in a browser, or run `python3 -m http.server 8000` in this directory and visit `http://localhost:8000`.

## Deploy

1. Create a public GitHub repository named `versalo` under the intended account.
2. Upload `index.html`, `og.png`, `README.md`, and optionally `.nojekyll` to the root of the `main` branch.
3. In Settings → Pages, select Deploy from a branch, `main`, `/ (root)`, and save.
4. Use the actual published HTTPS URL in the canonical and Open Graph URL metadata. The supplied HTML anticipates `https://dmitry-poletaev.github.io/versalo/`. If the final address differs, replace that base URL throughout the HTML.
5. Verify the live page and its OG image; run the mobile test at https://pagespeed.web.dev/.

## Form and analytics

Invalid inputs produce field-level error messages and do not emit analytics events. A valid signup displays a success message without navigation or a network submission. It pushes exactly `{event: "generate_lead", plan: "starter"}` to `window.dataLayer`. Duplicate submissions in the same page session are prevented. The form is disabled until the local submit handler is ready, and collects no personal data on a server.

## Verification

Local Chromium/Playwright checks passed for: exact headline; three benefit cards; pricing; no horizontal overflow at 320, 375, 390, 768, 1024 and 1440 px; required metadata; local 1200×630 OG image; required and invalid input handling; focus on invalid input; valid submission without navigation; exact analytics event without personal information; no duplicate event; no script errors or external requests. The form was also checked with JavaScript disabled.

The HTML was loaded directly into a Chromium test page because navigation to local URLs was restricted in the test environment. Public hosting, live asset URLs, and the mobile PageSpeed score must still be verified after deployment.
