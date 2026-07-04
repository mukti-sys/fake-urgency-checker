# Fake Urgency Checker

Paste an online-store product URL and instantly find out whether that page is using
manufactured pressure tactics — fake countdown timers, phantom "12 people are viewing
this" counters, and unverifiable scarcity claims — to push you into buying faster.
The app fetches the page through a secure proxy, then runs a **client-side** detection
engine over the raw HTML and returns a plain-English verdict: **FAKE URGENCY DETECTED**,
**SUSPICIOUS**, or **CLEAN**.

## Why this exists

Fake urgency is one of the most common "dark patterns" in e-commerce. In their 2019 study
**["Dark Patterns at Scale: Findings from a Crawl of 11K Shopping Websites"](https://arxiv.org/abs/1907.07032)**
(Mathur et al., Princeton University & University of Chicago), researchers documented
countdown timers that reset on refresh and fabricated activity messages across thousands of
storefronts. Despite how widespread this is, there is no simple consumer tool that exposes it.
This project fills that gap.

## Demo

![Demo placeholder](docs/demo.gif)

<img width="948" height="467" alt="Screenshot 2026-07-04 210904" src="https://github.com/user-attachments/assets/aad5bee6-c137-4847-8084-a8fbf40b4f93" />
<img width="1902" height="908" alt="Screenshot 2026-07-04 221037" src="https://github.com/user-attachments/assets/bf6a2a4e-63a1-48e5-b277-7b13bf62de45" />



## Local setup (under 5 minutes)

Requirements: Node.js 18+ and npm.

```bash
git clone https://github.com/yourname/fake-urgency-checker.git
cd fake-urgency-checker

# 1. Configure environment
cp .env.example backend/.env       # then edit backend/.env if needed
cp .env.example frontend/.env      # optional; defaults work for local dev

# 2. Start the backend proxy (terminal 1)
cd backend
npm install
npm run dev                        # -> http://localhost:3001

# 3. Start the frontend (terminal 2)
cd ../frontend
npm install
npm run dev                        # -> http://localhost:5173
```

Open http://localhost:5173, paste a product URL, and press **Enter** or click **Scan**.

> On Windows PowerShell, replace `cp` with `Copy-Item`, e.g.
> `Copy-Item .env.example backend/.env`.

## Deployment

The frontend is a static Vite build; the backend is a small Express server. Deploy them
separately (or together on Railway).

**Backend (Railway or Vercel):**
1. Point the platform at the `backend/` directory.
2. Set env vars: `FRONTEND_URL` = your deployed frontend origin, `NODE_ENV=production`.
3. Start command: `npm start`.

**Frontend (Vercel or GitHub Pages):**
1. Point the platform at the `frontend/` directory. Build command: `npm run build`,
   output directory: `dist`.
2. Set `VITE_API_BASE` to the deployed backend URL (e.g. `https://your-proxy.up.railway.app`).

Because the frontend calls `${VITE_API_BASE}/api/scan`, the two can live on different hosts
as long as the backend's `FRONTEND_URL` matches the frontend origin (CORS is restricted, not `*`).

## How detection works

All detection runs **in your browser** — the backend only fetches HTML and returns it as a
raw string. It never parses, stores, or logs the page.

**1. Plugin fingerprinting** (`frontend/src/patterns.js` → `PLUGIN_FINGERPRINTS`)
The scanner collects every `src="..."` attribute and every inline `<script>` body, joins them,
and tests known dark-pattern app signatures against that text (Hurrify, Beeketing, Fomo,
Nudgify, ProveSource, useproof, Ultimate Countdown, CartBoost, PageFly). A match means the
page ships an app commonly used to fake urgency.

**2. Text-pattern matching** (`frontend/src/patterns.js` → `TEXT_PATTERNS`)
The scanner strips out `<script>`, `<style>`, and all tags to approximate visible text, then
matches phrases like "23 people are viewing this", "Only 2 left", "Sale ends in", and
"selling fast".

**3. Verdict** (`frontend/src/scanner.js`)
- Any **HIGH**-severity finding → **fake**
- Otherwise any **MEDIUM** finding → **suspicious**
- Otherwise → **clean**

## Security

The proxy is deliberately locked down:
- **SSRF protection** — URLs are validated (http/https only, no credentials, length-capped),
  the hostname is DNS-resolved, and any address in a loopback/private/link-local range
  (including the `169.254.169.254` cloud-metadata endpoint) is rejected.
- **Rate limiting** — 10 requests per IP per minute (HTTP 429 with `Retry-After`).
- **Hard fetch limits** — 10-second timeout, max 3 redirects, 5 MB response cap.
- **Helmet** security headers and **restricted CORS** (frontend origin only, never `*`).
- **No HTML rendering** — fetched HTML is only ever passed to pure regex functions; the app
  never uses `innerHTML` or iframes with untrusted content.
- **No data retention** — the proxy does not log or store URLs or page content.

## Limitations

- **JavaScript-rendered content is invisible to the scan.** Many stores inject countdowns and
  activity popups *after* initial paint. Because the proxy fetches static source only, those
  patterns will not appear. **A clean result is not a guarantee.**
- **CORS proxy dependency.** Browsers cannot fetch arbitrary cross-origin pages, so the app
  requires the backend proxy to be running/deployed.
- **Heuristic, not proof.** A matched plugin or phrase indicates a *common* fake-urgency tool
  or wording — it does not prove intent. Findings are meant to inform, not accuse.

## Contributing

New dark-pattern apps and phrasings appear constantly. Adding one is easy — no engine changes needed.

**To add a plugin fingerprint**, append an object to `PLUGIN_FINGERPRINTS` in
`frontend/src/patterns.js`:

```js
{
  id: 'exampleapp',
  label: 'Example App',
  regex: /exampleapp|example-cdn\.com/i,
  severity: 'HIGH', // HIGH | MEDIUM | LOW
  explanation: 'What this app does and why it signals fake urgency.',
}
```

**To add a text pattern**, append to `TEXT_PATTERNS` in the same file:

```js
{
  id: 'flash_deal',
  label: 'Flash-deal countdown',
  regex: /flash\s+deal\s+ends/i,
  severity: 'MEDIUM',
  explanation: 'Why this phrasing is often a manufactured deadline.',
}
```

Keep regexes case-insensitive (`/i`), test against real page source, and open a PR describing
the store where you observed the pattern. Please avoid overly broad regexes that would create
false positives on legitimate pages.

## License

[MIT](LICENSE) © Contributors
