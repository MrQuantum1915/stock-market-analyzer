# Automated Daily NSE Bhavcopy Fetching — Architecture Plan

> Status: **Design / Architecture Plan only (not implemented yet).**

## 1. Constraints & Realities of NSE Endpoints
1. **CORS & Akamai Bot Protection**
   - Browsers cannot fetch `nseindia.com` or `nsearchives.nseindia.com` directly due to CORS and Akamai session/TLS checks.
   - Bare `curl` / `requests` calls without warm session cookies and browser-grade TLS/HTTP2 fingerprints frequently receive HTTP `401`/`403` or Akamai interstitials.
2. **Release Schedule & Market Holidays**
   - Daily PR archives (`PRddmmyy.zip`) and UDiFF CM Bhavcopies (`BhavCopy_NSE_CM_0_0_0_YYYYMMDD_F_0000.csv.zip`) are typically published between **17:30 and 18:45 IST** on trading days.
   - Weekend and exchange-holiday runs must be skipped cleanly (except special sessions such as Muhurat trading).
3. **Unadjusted Prices & Symbol Changes**
   - As documented in NSE's `readme.txt`, `PR` prices and 52-week highs/lows are **not adjusted** for Bonus, Split, or Rights actions (`bc*.csv`).
   - Symbols can change or migrate across series (`EQ`, `BE`, `BZ`), so **ISIN** (available in UDiFF CM Bhavcopy) is the safest canonical primary key for multi-year price series.

---

## 2. Target Architecture

```
  [Cron / Systemd / GitHub Actions @ 18:15 IST Mon-Fri]
                          │
                          ▼
            [Python Ingestion Worker]
       1. Check NSE Holiday Master / Calendar
       2. Warm session (curl_cffi -> fallback Playwright)
       3. Download PRddmmyy.zip + UDiFF CM Bhavcopy
       4. Verify ZIP magic bytes + non-empty CSVs
                          │
                          ▼
         [ETL & Normalization (Polars / DuckDB)]
       - Store raw immutable archives (S3 / R2 / local disk)
       - Upsert daily OHLCV, Mcap, Filings, Corp Actions
       - Compute adjustment factors from bc*.csv / splits
                          │
                          ▼
        [FastAPI / Next.js Route Handlers]
       - GET /api/bhavcopy/dates
       - GET /api/bhavcopy/session?date=YYYY-MM-DD
       - GET /api/bhavcopy/history?symbol=AXISBANK&adj=1
                          │
                          ▼
         [MarketBench Frontend (Next.js)]
```

---

## 3. Step-by-Step Ingestion Pipeline

### Step 1 — Holiday & Retry Gate
- Fetch NSE trading holiday master (`/api/holiday-master?type=trading`) weekly and cache locally.
- On weekdays, trigger first run at **18:15 IST**.
- If the archive returns `404` (delayed EOD generation), retry at **18:30, 18:45, 19:15, 20:00 IST** before alerting.

### Step 2 — Session Acquisition & Download
- Primary client: Python `curl_cffi` (`impersonate="chrome"`) with a shared `Session`:
  1. `GET https://www.nseindia.com` (collect `nsit`, `nseappid`, `_abck`, `bm_sz` cookies).
  2. `GET https://www.nseindia.com/all-reports` with standard `Accept` and `Referer` headers.
  3. Download:
     - **PR Archive**: `https://nsearchives.nseindia.com/archives/equities/bhavcopy/pr/PR{ddmmyy}.zip`
     - **UDiFF CM Bhavcopy**: `https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_{YYYYMMDD}_F_0000.csv.zip`
- Fallback client: Headless Playwright/Chromium context triggered only if `curl_cffi` gets `403` after 2 attempts.

### Step 3 — Integrity Verification
- Verify response `Content-Length > 10KB` and ZIP magic header (`b"PK\x03\x04"`).
- Extract in memory and assert presence of `pd{ddmmyyyy}.csv` (with `> 1,000` rows) and `mcap{ddmmyyyy}.csv`.
- Compute SHA-256 of the raw ZIP and record ingestion metadata (`fetched_at`, `source_url`, `row_count`, `status`) in a `sync_runs` log table so re-runs are idempotent.

### Step 4 — Database Schema (DuckDB / PostgreSQL)
- `daily_ohlcv` (partitioned by `trade_date`): `trade_date`, `isin`, `symbol`, `series`, `prev_close`, `open`, `high`, `low`, `close`, `net_trdval`, `net_trdqty`, `trades`, `high_52w`, `low_52w`, `mcap_rs`.
- `corporate_actions`: `ex_date`, `record_date`, `symbol`, `series`, `purpose`, `parsed_type` (`SPLIT`, `BONUS`, `DIVIDEND`, `RIGHTS`), `adj_factor`.
- `session_filings`: `trade_date`, `symbol`, `kind` (`AN`, `BM`, `BC`), `subject`, `details`.
- Materialized view / query-time adjustment: multiply historical prices prior to `ex_date` by cumulative `adj_factor` when `adj=1` is requested by the chart.

### Step 5 — Historical Backfill
- Run a throttled backfill worker (`1–2 requests/sec`, jittered) walking backward across NSE trading dates to populate 3–5 years of `PRddmmyy.zip` and UDiFF CM Bhavcopies.
- Once backfilled, daily increments add ~3,800 rows/day (~150 KB compressed Parquet/day).

---

## 4. Integration with Current Frontend
No UI rewrite is required:
- `Providers.tsx` currently hydrates `BhavcopySession[]` from `IndexedDB` and `/api/sample-bhavcopy`.
- Adding a remote sync source only requires fetching `/api/bhavcopy/dates` on mount and hydrating `OhlcBar[]` from `/api/bhavcopy/history?symbol=...` on symbol selection, keeping manual `.zip`/folder upload functional alongside auto-synced dates.
