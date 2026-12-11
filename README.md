# Kapadia Law — Matter Mail

Read-only Microsoft 365 search for one matter at a time: a matter number, client name, or street address. Threads and the chronological log both stay in date order, newest first.

```bash
npm install
npm test
npm run typecheck
npm run build
```

`npm run build` writes the GitHub Pages site to the repository root and keeps the Office.js `history.pushState` / `replaceState` shim in every HTML page.
