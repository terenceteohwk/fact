# F.A.C.T. Explorer (Beyond Insights lead magnet)

A five-question check plus an explorer that compares stocks, government bonds, currencies,
virtual assets and commodities using real monthly history. Email and first name unlock the full comparison.

## Status: read this first
- The page, data pipeline, tests and lead endpoint are built. Real market data has NOT been generated or shown yet, because the build environment could not reach the Twelve Data API. The pipeline logic is covered by tests using real Twelve Data samples, but you must run it once yourself (step 1) and check the result before publishing.
- `api/lead.js` has not been tested against a live ActiveCampaign account.
- `test/dev-series.json` is synthetic sample data for layout tests only. It is not in the download, and `scripts/check-data.mjs` refuses any file flagged as synthetic.

## 1. Generate the real data
    export TWELVE_DATA_API_KEY=your_key
    npm run build-data
    npm run check-data
This writes `public/data/series.json`: derived monthly total returns for 13 examples (SPY, QQQ, AAPL, IEF, TLT, SHY, EUR/USD, JPY/USD, MYR/USD, BTC, ETH, Gold, Silver) plus month-end USD/MYR. No raw price bars are stored.
Things to check in the output:
- Each item prints its start month, number of months and last close. Compare a last close with the market (for example SPY) to confirm prices are not dividend-adjusted. The script requests `adjust=splits`; if the last close looks too low, the plan may be returning dividend-adjusted prices and total returns would double count dividends.
- `check-data` must say "All checks passed". Expected shorter histories: QQQ and TLT around 2013, AAPL around 2013, IEF and SHY around 2011, BTC 2017, ETH 2018.
- Twelve Data's records of some dividends are incomplete. The pipeline fills a single missing payment from its neighbours and reports it, and starts history after longer gaps.
Check your Twelve Data plan terms on displaying data publicly before launch.

## 2. Settings (`public/config.js`)
- `leadEndpoint`: where the form posts (default `/api/lead`).
- `toolkitUrl`: link to the F.A.C.T. Toolkit PDF. Empty hides the download button.
- `toolkitByEmail`: set `true` only if an ActiveCampaign automation really emails the toolkit.
- `webinarUrl`: registration link for the Global Investing and Trading Made Simple webinar, shown after unlocking (button hidden while empty).

## 3. Lead capture (`api/lead.js`)
Environment variables on your host: `AC_API_URL`, `AC_API_KEY`, optional `AC_LIST_ID`, `AC_TAG_ID`, `ALLOWED_ORIGIN`.
It works as a Vercel/Netlify-style function, or run `npm start` (Node 20+) to serve the site and `/api/lead` together. It limits each address to 8 submissions a minute per instance, times out slow ActiveCampaign calls, and still unlocks the visitor if only the list or tag step fails.
Contact details go from the visitor's browser to your host to ActiveCampaign only.

## 4. Build and deploy
Pick ONE lead-form option.

**Option A: standard PHP hosting (cPanel, WordPress hosting, most shared hosts). Recommended.**

    npm install                                   # once (installs the build tool, esbuild)
    SITE_URL=https://www.beyondinsights.net/resource/fact/ npm run build:php
1. Upload everything inside `dist/` (including the hidden `.htaccess`) to the matching folder on the server, for example `resource/fact/`.
2. On the server, rename `lead-config.sample.php` to `lead-config.php` and fill in the ActiveCampaign values (`AC_API_URL`, `AC_API_KEY`, optional `AC_LIST_ID` and `AC_TAG_ID`). Edit it with your host's file manager. Never put these values in `config.js` or any other file visitors can download.
3. Check privacy: open `.../resource/fact/lead-config.php` in a browser. It must show a blank page or "Forbidden", never code. Opening `.../lead.php` should show `{"ok":false}`.
4. Needs PHP 7.4 or newer with the curl extension (standard on almost all hosts).
5. On nginx, `.htaccess` is ignored. Add `location ~ ^/resource/fact/lead-config { deny all; }` to the site config.

**Option B: your own Node server or a serverless host (Vercel, Netlify, Cloudflare).**

    SITE_URL=https://www.beyondinsights.net/resource/fact/ npm run build
Upload `dist/` as static files and run `api/lead.js` as a function (or `npm start`), with the environment variables from section 3. The page posts to `/api/lead`, so that address must reach the service, for example with a reverse proxy rule.

Always set `SITE_URL` to the final public address: it feeds the canonical link, share tags, structured data and sitemap, and the build warns if it is missing.

What the build does:
- Minifies and fingerprints the CSS and JavaScript (about 12 KB of JavaScript and 3.5 KB of CSS over the wire with brotli), writes pre-compressed `.br` and `.gz` copies, and keeps `config.js` separate so you can edit it after the build.
- Writes the learning guide, ratings table, asset class explainers and FAQ straight into the HTML, so search engines and visitors without JavaScript can read them. The locked sections are blurred, not removed.
- Adds title, description, canonical, Open Graph and Twitter tags, JSON-LD structured data (Organization, WebPage, WebApplication and FAQPage, built from the visible FAQ), `robots.txt`, `sitemap.xml`, a web manifest, and `_headers` (Netlify, Cloudflare Pages) and `.htaccess` (Apache) files with caching and security headers.
- Fonts (Montserrat, Roboto) are self-hosted, so there are no third-party requests. Total first load is about 120 KB.

After launch:
- If the page lives in a subfolder of the main site, `robots.txt` and `sitemap.xml` in that folder are ignored by search engines. Add the `Sitemap:` line to the site's root `robots.txt`, or submit the sitemap in Google Search Console.
- The security headers include a Content Security Policy. If you add Google Tag Manager or analytics, add their hosts to `scripts/headers.mjs` first. If the page is embedded in an iframe on a domain other than beyondinsights.net, add that domain to `FRAME_ANCESTORS`.
- Edit the FAQ and the asset class explainers in `public/content.js`. The visible FAQ and the structured data update together.
- Regenerate icons and the share image only if the brand files change: `scripts/make-assets.mjs` and `scripts/make-og.py`.

## 5. Monthly refresh
`.github/workflows/refresh-data.yml` runs on the 2nd of each month. Add the repository secret `TWELVE_DATA_API_KEY`.

## Method
- Examples per class: stocks SPY, QQQ, AAPL; government bonds IEF, TLT, SHY; currencies EUR/USD, JPY/USD, MYR/USD (shown as the value of the foreign currency in US dollars); virtual assets BTC, ETH; commodities Gold, Silver. USD/MYR drives the MYR view.
- Monthly total return = (close + dividends paid in month) / previous close - 1, dividends reinvested at month-end.
- The month in progress is dropped. A single missing dividend period is imputed from its neighbours and disclosed; longer gaps start history after the break.
- History windows are honest per asset: IEF has about 15 years of clean data, BTC about 9, so they are excluded from longer windows with a note.
- MYR view: (1 + r) x (fx_t / fx_t-1) - 1.
- Metrics: CAGR, annualised volatility, max drawdown with recovery, best and worst calendar year, share of positive months, correlation of monthly returns.

## F.A.C.T. ratings to confirm (3 = most accessible, 1 = most demanding; read from the toolkit radar charts)
| Asset | Capital | Complexity | Experience | Risk | Versatility |
|---|---|---|---|---|---|
| Government bonds | 1 | 1 | 1 | 3 | 1 |
| Stocks | 2 | 2 | 2 | 2 | 3 |
| Currencies | 3 | 1 | 1 | 1 | 1 |
| Virtual assets | 3 | 1 | 1 | 1 | 1 |
| Commodities | 1 | 1 | 1 | 1 | 1 |
Checked against the toolkit radar charts (page 5 of the PDF) and the factor pages (pages 7 to 11). Edit `RATINGS` in `public/metrics.js` if the toolkit changes.

## Tests
    npm test          # calculation tests with real fixtures, SEO, size and brand-copy checks on the built site, and the PHP lead form (needs php installed, otherwise skipped)
    npm run build && node server.mjs --dev-data   # then, in another terminal:
    node test/e2e.cjs # browser test (needs Playwright)
    node test/perf.cjs # requests, bytes, layout shift and keyboard focus on a phone profile
