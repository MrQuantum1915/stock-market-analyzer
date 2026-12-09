<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## MarketBench Project Guide

### Overview & Modular Suite Structure
- **Framework**: Next.js `16.5.0` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`), React `19.3.1`, TypeScript, Tailwind CSS v4, `pnpm`.
- **Routes**:
  - `/` (`app/page.tsx`): Suite launcher & active Bhavcopy session summary.
  - `/tools/bhavcopy` (`app/tools/bhavcopy/page.tsx`): Main Bhavcopy Analyser (`components/BhavcopyWorkspace.tsx`).
  - `/api/sample-bhavcopy` (`app/api/sample-bhavcopy/route.ts`): Reads `PR041226` CSV/TXT files on demand (uses `/*turbopackIgnore: true*/` on `fs` calls, `outputFileTracingIncludes` in `next.config.ts` for deployments, and touches `request.url` for Cache Components).
  - `/api/bhavcopy/fetch-range` (`app/api/bhavcopy/fetch-range/route.ts`): `POST` endpoint (`maxDuration = 60`) for fetching a chunk (up to 10 calendar days per call) of NSE `PRddmmyy.zip` + `sec_bhavdata_full_{ddmmyyyy}.csv` delivery archives.
  - `/api/bhavcopy/holidays` (`app/api/bhavcopy/holidays/route.ts`): `GET` endpoint returning cached NSE CM trading holidays so multi-year client chunk runs skip holidays upfront.
- **Adding a New Tool**: Create `app/tools/<slug>/page.tsx`, register it in `lib/tools-registry.ts` (`SUITE_TOOLS`), and link it in `components/SuiteHeader.tsx` (`NAV_ITEMS`).

### Core Architecture & Key Files
- **Shared App State (`components/Providers.tsx`)**:
  - Persists **Theme** (`mb-theme`: `light` | `dark`), **UI Scale** (`mb-ui-scale`: `0.85`–`1.30`, default `1.0` Medium via `document.documentElement.style.fontSize = 16 * uiScale`), and **Workspace Settings** (`mb-bhavcopy-settings`) via `useSyncExternalStore` (avoid `setState` inside `useEffect` — ESLint `react-hooks/set-state-in-effect` is active).
  - Holds uploaded `BhavcopySession[]` hydrated from `IndexedDB` (`lib/bhavcopy/storage.ts`), falling back to `/api/sample-bhavcopy` when empty, and exposes chunked `fetchRange` (1 trading day per API chunk up to 5 years, upfront holiday check, live `fetchProgress`, `cancelFetchRange`, and incremental IndexedDB saves) alongside manual `importFiles`/`importDrop`.
- **NSE PR Bhavcopy Ingestion, Auto-Fetch & Parsing**:
  - `lib/bhavcopy/types.ts`: Domain types (`SecurityRecord` with `deliveryQty` & `deliveryPct`, `BhavcopySession`, `OhlcBar` with optional `label`, `sessionCount`, `deliveryQty`, `deliveryPct`).
  - `lib/bhavcopy/ingest.ts`: Extracts multi-ZIP archives (`jszip`), folders (`webkitdirectory`), or dropped directories, keeping market CSVs (`pd*`, `sec_bhavdata_full_*`, `mcap*`, `gl*`, `hl*`, `bh*`, `tt*`, `etf*`, `sme*`, `corpbond*`; omitting `.txt` filings & `bc*.csv`) and grouping by NSE trade date into `BhavcopyBundleInput[]`.
  - `lib/bhavcopy/parser.ts`: Parses market CSVs (`pd*.csv`, `pr*.csv`, `sec_bhavdata_full_*.csv`, `mcap*.csv`, `gl*.csv`, `hl*.csv`, `bh*.csv`, `tt*.csv`, `etf*.csv`, `sme*.csv`, `corpbond*.csv`). Joins `DELIV_QTY` / `DELIV_PER` from `sec_bhavdata_full_*.csv` onto `SecurityRecord` (and supports `sec_bhavdata_full_*.csv` standalone). Note: `pd*.csv` includes indices (`mkt === "Y" && indSec === "Y" && !symbol`) whose `NET_TRDVAL`/`NET_TRDQTY` represent market-wide turnover—never compute `vwap` for index rows.
  - `lib/bhavcopy/nse-fetch.ts`: `fetchNseBhavcopyRange` skips weekends, already-loaded browser dates, and valid local `bhavcopy-zips/` cache hits, then delegates uncached dates to `scripts/fetch_bhavcopy.py --kind pr_delivery --dates ... --json` (falling back to Node `fetch` / `curl` with `Retry-After` handling and early abort on repeated `401`/`403`/`429` blocks). Filters out `.txt` filings, `bc*.csv`, and redundant `pr*.csv` when `pd*.csv` exists.
  - `lib/bhavcopy/timeframe.ts`: `ChartTimeframe` (`daily | monthly | yearly`) and `aggregateBarsByTimeframe` to resample daily `OhlcBar[]` into Monthly (`YYYY-MM`) and Yearly (`YYYY`) candles with period-weighted VWAP.
  - `components/UploadModal.tsx` & `components/DateRangePicker.tsx`: Dual-mode import modal (`Upload / Drop` + `Auto-Fetch Range` with interactive range calendar, year `<<`/`>>` steppers, loaded-date dots, `5D`/`1M`/`6M`/`1Y`/`3Y`/`5Y` presets, live chunk progress bar, and `Stop` button). Keep `Date.now()` out of initial Client Component render (`cacheComponents: true` rejects it during prerender; compute current IST dates inside event handlers).
  - `components/SuiteHeader.tsx`: Includes `<` / `>` session steppers alongside the session `SelectMenu` when multiple sessions are loaded.
- **Standalone Python Downloader (`scripts/fetch_bhavcopy.py`)**:
  - Independent CLI script supporting `--from`/`--to`, `--days`, or `--dates`, `--kind pr|delivery|pr_delivery|udiff|both` (default `pr_delivery`), `--extract`, `--json`, and `--transport auto|curl_cffi|requests|urllib|curl`.
  - Handles NSE cookie warming, CM holiday calendar skipping (`/api/holiday-master?type=trading`), ZIP magic-byte/CSV verification, atomic `.tmp` writes, `Retry-After` + exponential backoff with jitter, and early circuit-breaking after 3 consecutive `401`/`403`/`429` blocks.
- **Indicators (Extensible Registry — Real Data Only)**:
  - **No simulated/synthetic data**: If `bars.length < indicator.minBars`, `CandlestickChart.tsx` shows an honest warning banner instead of fabricating bars.
  - `lib/indicators/types.ts` & `lib/indicators/technicals.ts`: Pure TypeScript calculations (`computeSMA`, `computeEMA`, `computeBollingerBands`, `computeDailyVWAP`, `computeRSI`, `computeMACD`, `computeATR`, `computeOBV`, `computeROC`).
  - `lib/indicators/levels.ts` & `components/LevelsPanel.tsx`: Computes real-data Key Price Levels (Floor Pivots `R1–R3`/`S1–S3`/`P`, CPR `TC`/`BC` & width, ATR-clustered Swing S/R when `bars.length >= 5`, High-Delivery VWAP Anchors, 52W H/L, nearest R/S & R:R ratio) and renders toggleable price lines on `CandlestickChart.tsx` plus an interactive price ladder.
  - `lib/indicators/registry.ts`: Register new built-in or custom indicators using `defineIndicator(...)` inside `BUILTIN_INDICATORS`. `BhavcopyWorkspace`, `CandlestickChart`, dropdown menus, insufficient-data warnings, and `IndicatorGuideModal.tsx` read dynamically from `BUILTIN_INDICATORS`.
- **Charting & Interactive Drawing Tools (`lightweight-charts@^5.3.0`)**:
  - `components/BhavcopyWorkspace.tsx`: Includes the `Daily | Monthly | Yearly` timeframe switcher (Monthly/Yearly enabled when >= 2 months / >= 2 years of sessions exist for the active security).
  - `components/CandlestickChart.tsx`: Uses `createChart` + `addSeries(CandlestickSeries | LineSeries | HistogramSeries, ..., paneIndex)`. Never import `fancy-canvas` directly (use `Parameters<IPrimitivePaneRenderer["draw"]>[0]`).
  - `lib/chart-drawings/types.ts` & `lib/chart-drawings/primitive.ts`: Custom `ISeriesPrimitive` drawing engine (`trendline`, `ray`, `hline`, `rect`, `measure`, `fib`) rendered inside TradingView's canvas pass and persisted in `localStorage` (`mb-chart-drawings-v1`) keyed by `security.id` (Daily) or `${security.id}:${timeframe}` (Monthly/Yearly).
- **UI, Theme & Styling Rules**:
  - Design tokens live in `app/globals.css`. Avoid blue accents/selection in Dark Mode: `.dark` uses crisp monochrome (`--sel-bg: #ffffff`, `--sel-fg: #09090b`, `--accent: #ffffff`); Light Mode uses `--sel-bg: #111318`, `--sel-fg: #ffffff`.
  - Keep non-colliding chart overlay colors: `SMA 20` (`#2563eb`/`#60a5fa`), `SMA 50` (`#9333ea`/`#c084fc`), `EMA 9` (`#ea580c`/`#fb923c`), `EMA 21` (`#db2777`/`#f472b6`), `BB` (`#64748b`/`#9ca3af`), `VWAP` (`#b45309`/`#facc15`), and default drawings (`#111827`/`#ffffff`).
  - Use `components/SelectMenu.tsx` for dropdowns instead of native `<select>`, and `rem`-based Tailwind sizes so `uiScale` scales everything proportionally.
  - Offline/sandbox builds must not depend on `next/font/google` network fetches; system/CSS font variables are configured in `app/globals.css`.
- **Automation Reference**:
  - `docs/NSE_AUTO_FETCH_PLAN.md` documents the broader automated daily NSE ingestion architecture (DuckDB/Polars ETL, corporate-action adjustment).

### Verification Commands
Run from `stock-market-analyzer/`:
```bash
./node_modules/.bin/next typegen && ./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint . && ./node_modules/.bin/next build
```

