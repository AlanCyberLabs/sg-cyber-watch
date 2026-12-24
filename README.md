# Singapore Cyber Watch

Public copy of the SG Cyber Watch dashboard (Singapore cyber incidents, CSA alerts and advisories, global cyber news).
It is a single self-contained `index.html`, rebuilt and pushed by the 2-hourly feed refresh.
Served with GitHub Pages from the `main` branch.

## Cloudflare
The same `index.html` can be served by Cloudflare Workers (static assets) with Workers Builds connected to this repo,
so every feed push redeploys it. `wrangler.jsonc` holds the Worker config, `_headers` the security headers
(CSP, HSTS, nosniff, referrer and permissions policies), and `.assetsignore` keeps repo files from being served.
GitHub Pages ignores these files.

`src/worker.js` serves the video pages at `/videos` from the private R2 bucket `sg-cyber-watch-videos` (binding `VIDEOS`).
Only videos listed in the bucket's `catalog.json` are public. No keys or videos are kept in this repo.

`briefings/` holds the Ops Room Briefing and Commander's Brief pages. The Worker serves them at `/briefings/ops-room` and
`/briefings/commanders-brief`, with their data and recordings read from `briefings/` in the same bucket.
