# AGENTS.md

Chrome extension (Manifest V3) for user impersonation on Providence Solutions portal.

## Quick facts

- No build step — edit files directly, load unpacked in Chrome
- No tests, no linting, no package manager
- Static files: `background.js` (service worker), `content.js`, `popup.js/html/css`
- Icons in `icons/`, config in `manifest.json`
- UI is in English; all user-facing text in `popup.html` and `popup.js`

## Key URLs

- Portal: `https://staging.providencesolutions.io`
- API: `https://providence-tenant-spons-staging-esgccthg3d7fgdw.centralus-01.azurewebsites.net`

## Architecture

Auth flow: login via portal → JWT stored in `chrome.storage.local` → injected via `declarativeNetRequest` (API headers) + `content.js` (localStorage)

`background.js` uses message passing (`chrome.runtime.onMessage`) to communicate with popup.

## Known issues

- `declarativeNetRequest` rule ID 1 is hardcoded and replaced on each auth change
- Switch user timing: `background.js:304` has 500ms delay after token injection to prevent race condition on reload

## To test changes

1. Open `chrome://extensions/`
2. Enable Developer mode
3. Click "Load unpacked" → select this folder
4. Reload after edits (Ctrl+R on extension card)
