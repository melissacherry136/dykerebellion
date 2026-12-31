# Dyke Rebellion™

Website for **Dyke Rebellion™** — a queer women & nonbinary motorcycle club in the Bay Area, California. Est. 2026.

Live site: https://dykerebellion.com

## How it works

This repo is a static site with no build step. Each page carries its own styles and scripts.

- **`index.html`** — the homepage (hero, buttons, About, ride calendar, Pride Folx™, Founders).
- **`join.html`** — how to ride with and support the club (joining info is off for now, 2026-12-31), plus quick answers.
- **`founders/`** — the homepage founder photos.
- **`logo.png`** — transparent club patch, used on every page and in the search data.
- **`og-image.jpg`** — 1200×630 link-preview image (Facebook, iMessage, etc.).
- **`favicon.ico`, `favicon-48.png`, `icon-192.png`, `apple-touch-icon.png`** — browser/search-result icons.
- **`robots.txt`, `sitemap.xml`** — search-engine crawling. Bump `<lastmod>` in the sitemap when the page changes.
- **`netlify.toml`** — Netlify deploy config (publishes the repo root).

The Rides section embeds the public **"Dyke Rebellion Rides & Events"** Google Calendar, so new rides added in Google Calendar appear on the site automatically.

**`/rides`** is written fresh by `netlify/functions/rides-page.mjs` from that same calendar, as plain text search engines can read. Upcoming rides show the time, meeting spot and notes; once the day is over a ride moves to that year's Past Events list with just its name and date. The 2026 list is typed in `netlify/lib/rode-2026.mjs` and on `join.html`. `netlify/lib/ical.min.js` is the ical.js library (MPL-2.0), copied in so the site needs no install step.

## Deploying

Netlify is connected to this repo for continuous deployment. **Any commit pushed to the `main` branch is built and published to https://www.dykerebellion.com automatically** — usually within a few seconds. There is no build command; Netlify just serves the files.

## Editing

Edit `index.html` and commit to `main`. That's it — Netlify does the rest.

To work locally, clone this repo (for example with GitHub Desktop), edit, then commit & push. Every push auto-deploys.

## Rides from Discord

Members use `/ride` (or an **Add a Ride** button) in the club's Discord. `netlify/functions/discord-rides.mjs` checks the request really came from Discord, then passes the ride to the Google Apps Script in `netlify/google/rides-calendar.gs`, which writes it to the ride calendar. The environment variables it needs are listed at the top of the function. After changing one, redeploy the site. To register changed commands, save the interactions address (`https://dykerebellion.com/api/discord-rides`) again in the Discord app. After changing the `.gs` file, paste it into the Apps Script project and deploy a new version there.

Run the tests with `node --test tests/*.mjs`.
