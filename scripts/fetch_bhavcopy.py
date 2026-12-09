#!/usr/bin/env python3
"""Independent NSE Bhavcopy ZIP downloader for MarketBench.

Downloads daily NSE PR Bhavcopy archives (``PRddmmyy.zip``) and/or UDiFF CM
Bhavcopies (``BhavCopy_NSE_CM_0_0_0_YYYYMMDD_F_0000.csv.zip``) across a date
range, handling NSE session-cookie warming, market holidays, ZIP integrity
checks, and idempotent retries.

Examples:
    # Download the last 10 days of PR zips into ./bhavcopy-zips
    python3 scripts/fetch_bhavcopy.py --days 10

    # Download an explicit date range and extract folders too
    python3 scripts/fetch_bhavcopy.py --from 2026-11-20 --to 2026-12-04 --extract

    # Download both PR and UDiFF CM Bhavcopies into a custom folder
    python3 scripts/fetch_bhavcopy.py --from 2026-12-01 --to 2026-12-05 --kind both --out ./archives
"""

from __future__ import annotations

import argparse
import datetime as dt
import http.cookiejar
import io
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable, Optional

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
NSE_HOME_URL = "https://www.nseindia.com"
NSE_REPORTS_URL = "https://www.nseindia.com/all-reports"
NSE_HOLIDAY_URL = "https://www.nseindia.com/api/holiday-master?type=trading"
PR_URL_TEMPLATE = "https://nsearchives.nseindia.com/archives/equities/bhavcopy/pr/PR{ddmmyy}.zip"
DELIVERY_URL_TEMPLATE = "https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_{ddmmyyyy}.csv"
UDIFF_URL_TEMPLATE = (
    "https://nsearchives.nseindia.com/content/cm/"
    "BhavCopy_NSE_CM_0_0_0_{yyyymmdd}_F_0000.csv.zip"
)

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate",
    "Connection": "keep-alive",
}


@dataclass
class FetchResult:
    trade_date: str
    kind: str
    filename: str
    url: str
    status: str  # downloaded | cached | skipped_weekend | skipped_holiday | not_found | failed
    path: Optional[str] = None
    size_bytes: int = 0
    message: str = ""


def parse_iso_date(value: str) -> dt.date:
    try:
        return dt.date.fromisoformat(value.strip())
    except ValueError as exc:
        raise argparse.ArgumentTypeError(
            f"Invalid date '{value}'. Expected YYYY-MM-DD."
        ) from exc


def iter_dates(start: dt.date, end: dt.date) -> Iterable[dt.date]:
    cur = start
    step = dt.timedelta(days=1)
    while cur <= end:
        yield cur
        cur += step


def validate_zip_bytes(data: bytes, kind: str) -> tuple[bool, str]:
    """Ensure bytes form a non-empty valid ZIP containing CSV data."""
    if len(data) < 64 or not data.startswith(b"PK"):
        preview = data[:120].decode("utf-8", errors="replace").strip().replace("\n", " ")
        return False, f"Not a valid ZIP archive (preview: {preview!r})"
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            bad = zf.testzip()
            if bad is not None:
                return False, f"Corrupt ZIP entry: {bad}"
            infos = zf.infolist()
            csv_entries = [
                info
                for info in infos
                if not info.is_dir() and info.filename.lower().endswith(".csv") and info.file_size > 0
            ]
            if not csv_entries:
                return False, "ZIP contains no non-empty CSV files"
            if kind == "pr":
                has_pd = any(
                    Path(info.filename).name.lower().startswith("pd") for info in csv_entries
                )
                if not has_pd:
                    # Some older or special PR zips may still be valid if they have pr*.csv
                    has_pr = any(
                        Path(info.filename).name.lower().startswith("pr") for info in csv_entries
                    )
                    if not has_pr:
                        return False, "PR ZIP missing pd*.csv / pr*.csv"
    except zipfile.BadZipFile as exc:
        return False, f"Bad ZIP file: {exc}"
    return True, "ok"


def validate_delivery_csv_bytes(data: bytes) -> tuple[bool, str]:
    """Ensure bytes form a non-empty NSE sec_bhavdata_full CSV."""
    if len(data) < 200:
        return False, "Delivery CSV response too small"
    head = data[:400].decode("utf-8", errors="replace").lstrip("\ufeff")
    first_line = head.splitlines()[0].upper() if head else ""
    if "SYMBOL" not in first_line or "DELIV_QTY" not in first_line or "DELIV_PER" not in first_line:
        preview = first_line[:100]
        return False, f"Not a valid delivery CSV (header: {preview!r})"
    line_count = data.count(b"\n")
    if line_count < 20:
        return False, f"Delivery CSV has too few rows ({line_count})"
    return True, "ok"


def validate_payload_bytes(data: bytes, kind: str) -> tuple[bool, str]:
    if kind == "delivery":
        return validate_delivery_csv_bytes(data)
    return validate_zip_bytes(data, kind)


def is_valid_existing_file(path: Path, kind: str) -> bool:
    if not path.is_file() or path.stat().st_size < 64:
        return False
    try:
        ok, _ = validate_payload_bytes(path.read_bytes(), kind)
        return ok
    except OSError:
        return False


def write_atomic(target: Path, data: bytes) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(tmp_name, target)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def extract_zip_file(zip_path: Path, dest_dir: Path) -> None:
    dest_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.infolist():
            if member.is_dir():
                continue
            member_name = Path(member.filename).name
            if not member_name:
                continue
            out_file = dest_dir / member_name
            with zf.open(member, "r") as src:
                write_atomic(out_file, src.read())


def parse_retry_after(headers: dict[str, str]) -> Optional[float]:
    raw = headers.get("retry-after", "").strip()
    if not raw:
        return None
    try:
        secs = float(raw)
        return max(0.0, secs) if secs >= 0 else None
    except ValueError:
        return None


class NseSession:
    """HTTP client wrapper with NSE session warming and multi-backend fallback."""

    def __init__(self, transport: str = "auto", timeout: int = 20) -> None:
        self.requested_transport = transport
        self.timeout = timeout
        self.backend = self._pick_backend(transport)
        self._warmed = False
        self._cookie_file: Optional[Path] = None
        self._client = self._init_client(self.backend)

    def _pick_backend(self, transport: str) -> str:
        if transport != "auto":
            return transport
        try:
            import curl_cffi.requests  # type: ignore # noqa: F401
            return "curl_cffi"
        except ImportError:
            pass
        try:
            import requests  # type: ignore # noqa: F401
            return "requests"
        except ImportError:
            pass
        return "urllib"

    def _init_client(self, backend: str):
        if backend == "curl_cffi":
            from curl_cffi import requests as cffi_requests  # type: ignore

            session = cffi_requests.Session(impersonate="chrome")
            session.headers.update(DEFAULT_HEADERS)
            return session

        if backend == "requests":
            import requests

            session = requests.Session()
            session.headers.update(DEFAULT_HEADERS)
            return session

        if backend == "urllib":
            jar = http.cookiejar.CookieJar()
            opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
            return opener

        if backend == "curl":
            if not shutil.which("curl"):
                raise RuntimeError("curl binary not found on PATH")
            fd, path = tempfile.mkstemp(prefix="nse_cookies_", suffix=".txt")
            os.close(fd)
            self._cookie_file = Path(path)
            return "curl"

        raise ValueError(f"Unknown transport: {backend}")

    def close(self) -> None:
        if self._cookie_file and self._cookie_file.exists():
            try:
                self._cookie_file.unlink()
            except OSError:
                pass
        if hasattr(self._client, "close"):
            try:
                self._client.close()
            except Exception:
                pass

    def _request_raw(
        self,
        url: str,
        headers: Optional[dict[str, str]] = None,
        timeout_override: Optional[int] = None,
    ) -> tuple[int, dict[str, str], bytes]:
        merged_headers = dict(DEFAULT_HEADERS)
        if headers:
            merged_headers.update(headers)
        req_timeout = timeout_override or self.timeout

        if self.backend in ("curl_cffi", "requests"):
            resp = self._client.get(url, headers=merged_headers, timeout=req_timeout)
            resp_headers = {str(k).lower(): str(v) for k, v in resp.headers.items()}
            return int(resp.status_code), resp_headers, bytes(resp.content)

        if self.backend == "urllib":
            req = urllib.request.Request(url, headers=merged_headers, method="GET")
            try:
                with self._client.open(req, timeout=req_timeout) as resp:
                    resp_headers = {str(k).lower(): str(v) for k, v in resp.headers.items()}
                    return int(resp.status), resp_headers, resp.read()
            except urllib.error.HTTPError as err:
                body = err.read() if err.fp else b""
                resp_headers = (
                    {str(k).lower(): str(v) for k, v in err.headers.items()}
                    if err.headers
                    else {}
                )
                return int(err.code), resp_headers, body

        if self.backend == "curl":
            assert self._cookie_file is not None
            with tempfile.NamedTemporaryFile(delete=False) as tmp:
                body_path = Path(tmp.name)
            with tempfile.NamedTemporaryFile(delete=False) as htmp:
                header_path = Path(htmp.name)
            try:
                cmd = [
                    "curl",
                    "-sS",
                    "-L",
                    "--compressed",
                    "--max-time",
                    str(req_timeout),
                    "-D",
                    str(header_path),
                    "-b",
                    str(self._cookie_file),
                    "-c",
                    str(self._cookie_file),
                    "-o",
                    str(body_path),
                    "-w",
                    "%{http_code}",
                    "-A",
                    merged_headers["User-Agent"],
                    "-H",
                    f"Accept: {merged_headers['Accept']}",
                    "-H",
                    f"Accept-Language: {merged_headers['Accept-Language']}",
                ]
                if "Referer" in merged_headers:
                    cmd.extend(["-H", f"Referer: {merged_headers['Referer']}"])
                cmd.append(url)
                proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
                if proc.returncode != 0:
                    raise RuntimeError(proc.stderr.strip() or f"curl exited {proc.returncode}")
                status = int(proc.stdout.strip() or "0")
                data = body_path.read_bytes() if body_path.exists() else b""
                resp_headers: dict[str, str] = {}
                if header_path.exists():
                    for line in header_path.read_text(encoding="utf-8", errors="replace").splitlines():
                        if ":" in line:
                            k, v = line.split(":", 1)
                            resp_headers[k.strip().lower()] = v.strip()
                return status, resp_headers, data
            finally:
                for p in (body_path, header_path):
                    try:
                        p.unlink()
                    except OSError:
                        pass

        raise RuntimeError(f"Unsupported backend: {self.backend}")

    def switch_to_curl(self) -> bool:
        if self.backend == "curl" or not shutil.which("curl"):
            return False
        self.close()
        self.backend = "curl"
        self._client = self._init_client("curl")
        self._warmed = False
        return True

    def warm(self, force: bool = False) -> None:
        if self._warmed and not force:
            return
        warm_timeout = min(self.timeout, 8)
        try:
            self._request_raw(NSE_HOME_URL, timeout_override=warm_timeout)
            time.sleep(0.25)
            self._request_raw(
                NSE_REPORTS_URL,
                headers={"Referer": NSE_HOME_URL},
                timeout_override=warm_timeout,
            )
        except Exception:
            # Warming is best-effort; direct archive hits may still work
            pass
        self._warmed = True

    def fetch_holidays(self) -> set[dt.date]:
        """Best-effort fetch of NSE CM trading holidays."""
        self.warm()
        try:
            status, _, body = self._request_raw(
                NSE_HOLIDAY_URL,
                headers={
                    "Accept": "application/json,text/plain,*/*",
                    "Referer": NSE_REPORTS_URL,
                },
                timeout_override=min(self.timeout, 8),
            )
            if status != 200:
                return set()
            payload = json.loads(body.decode("utf-8", errors="replace"))
            cm_rows = payload.get("CM") or payload.get("Capital Market") or []
            holidays: set[dt.date] = set()
            for row in cm_rows:
                raw_date = str(row.get("tradingDate", "")).strip()
                if not raw_date:
                    continue
                for fmt in ("%d-%b-%Y", "%d-%m-%Y", "%Y-%m-%d"):
                    try:
                        holidays.add(dt.datetime.strptime(raw_date, fmt).date())
                        break
                    except ValueError:
                        continue
            return holidays
        except Exception:
            return set()

    def get_archive(self, url: str, retries: int = 2) -> tuple[int, bytes, str]:
        self.warm()
        last_err = ""
        accept_hdr = (
            "text/csv,text/plain,*/*;q=0.8"
            if url.lower().endswith(".csv")
            else "application/zip,application/octet-stream,*/*;q=0.8"
        )
        for attempt in range(retries + 1):
            try:
                status, resp_headers, data = self._request_raw(
                    url,
                    headers={
                        "Accept": accept_hdr,
                        "Referer": NSE_REPORTS_URL,
                    },
                )
            except Exception as exc:
                last_err = str(exc)
                if attempt < retries:
                    time.sleep(0.8 * (attempt + 1) + random.uniform(0, 0.3))
                    continue
                return 0, b"", last_err

            if status == 200:
                return status, data, ""
            if status == 404:
                return 404, b"", "Not published (404)"
            if status in (401, 403):
                last_err = f"HTTP {status} (Akamai/session challenge)"
                if attempt == 0:
                    self.warm(force=True)
                    time.sleep(0.6 + random.uniform(0, 0.3))
                    continue
                if self.requested_transport == "auto" and self.switch_to_curl():
                    self.warm(force=True)
                    continue
                return status, b"", last_err
            if status == 429 or status >= 500:
                last_err = "HTTP 429 (rate limited)" if status == 429 else f"HTTP {status}"
                retry_after = parse_retry_after(resp_headers)
                if retry_after is not None and retry_after > 30:
                    return status, b"", f"{last_err}; Retry-After={int(retry_after)}s"
                if attempt < retries:
                    wait_s = (
                        retry_after
                        if retry_after is not None
                        else min(15.0, (1.5 * (2**attempt)) + random.uniform(0, 0.5))
                    )
                    time.sleep(wait_s)
                    continue
                return status, b"", last_err
            return status, data, f"HTTP {status}"
        return 0, b"", last_err or "Unknown error"


def build_archive_spec(trade_date: dt.date, kind: str) -> tuple[str, str]:
    if kind == "pr":
        ddmmyy = trade_date.strftime("%d%m%y")
        filename = f"PR{ddmmyy}.zip"
        return filename, PR_URL_TEMPLATE.format(ddmmyy=ddmmyy)
    if kind == "delivery":
        ddmmyyyy = trade_date.strftime("%d%m%Y")
        filename = f"sec_bhavdata_full_{ddmmyyyy}.csv"
        return filename, DELIVERY_URL_TEMPLATE.format(ddmmyyyy=ddmmyyyy)
    if kind == "udiff":
        yyyymmdd = trade_date.strftime("%Y%m%d")
        filename = f"BhavCopy_NSE_CM_0_0_0_{yyyymmdd}_F_0000.csv.zip"
        return filename, UDIFF_URL_TEMPLATE.format(yyyymmdd=yyyymmdd)
    raise ValueError(f"Unsupported archive kind: {kind}")


def run_download(args: argparse.Namespace) -> list[FetchResult]:
    today_ist = dt.datetime.now(IST).date()
    if args.dates:
        all_dates = sorted({parse_iso_date(d) for d in args.dates.split(",") if d.strip()})
        if not all_dates:
            raise SystemExit("Error: --dates provided with no valid YYYY-MM-DD dates.")
        start_date = all_dates[0]
        end_date = all_dates[-1]
    else:
        end_date = args.to_date or today_ist
        if args.from_date:
            start_date = args.from_date
        else:
            days = max(1, args.days)
            start_date = end_date - dt.timedelta(days=days - 1)
        if start_date > end_date:
            raise SystemExit(f"Error: start date {start_date} is after end date {end_date}.")
        all_dates = list(iter_dates(start_date, end_date))

    out_dir = Path(args.out).expanduser().resolve()
    if args.kind == "both":
        kinds = ["pr", "udiff"]
    elif args.kind == "pr_delivery":
        kinds = ["pr", "delivery"]
    else:
        kinds = [args.kind]
    log_stream = sys.stderr if args.json else sys.stdout

    def log(msg: str) -> None:
        if not args.quiet:
            print(msg, file=log_stream, flush=True)

    session = NseSession(transport=args.transport, timeout=args.timeout)
    results: list[FetchResult] = []
    holidays: set[dt.date] = set()
    current_delay = max(0.0, args.delay)
    consecutive_blocks = 0
    aborted_reason = ""

    try:
        log(f"NSE Bhavcopy Fetcher ({start_date.isoformat()} -> {end_date.isoformat()})")
        log(f"Output directory : {out_dir}")
        log(f"HTTP transport   : {session.backend}")

        if not args.no_holiday_check:
            holidays = session.fetch_holidays()
            if holidays:
                log(f"Holiday calendar : loaded {len(holidays)} NSE CM holidays")

        for idx, day in enumerate(all_dates):
            iso_day = day.isoformat()

            if day > today_ist:
                continue

            if not args.include_weekends and day.weekday() >= 5:
                for kind in kinds:
                    fname, url = build_archive_spec(day, kind)
                    results.append(
                        FetchResult(
                            trade_date=iso_day,
                            kind=kind,
                            filename=fname,
                            url=url,
                            status="skipped_weekend",
                            message="Weekend",
                        )
                    )
                continue

            if day in holidays:
                for kind in kinds:
                    fname, url = build_archive_spec(day, kind)
                    results.append(
                        FetchResult(
                            trade_date=iso_day,
                            kind=kind,
                            filename=fname,
                            url=url,
                            status="skipped_holiday",
                            message="NSE trading holiday",
                        )
                    )
                log(f"  [{iso_day}] skipped (NSE holiday)")
                continue

            for kind in kinds:
                fname, url = build_archive_spec(day, kind)
                dest_zip = out_dir / fname

                if not args.overwrite and is_valid_existing_file(dest_zip, kind):
                    if args.extract and dest_zip.suffix.lower() == ".zip":
                        extract_zip_file(dest_zip, out_dir / dest_zip.stem)
                    size = dest_zip.stat().st_size
                    results.append(
                        FetchResult(
                            trade_date=iso_day,
                            kind=kind,
                            filename=fname,
                            url=url,
                            status="cached",
                            path=str(dest_zip),
                            size_bytes=size,
                            message="Already exists locally",
                        )
                    )
                    log(f"  [{iso_day}] {fname} -> cached ({size:,} bytes)")
                    continue

                if aborted_reason:
                    results.append(
                        FetchResult(
                            trade_date=iso_day,
                            kind=kind,
                            filename=fname,
                            url=url,
                            status="failed",
                            message=aborted_reason,
                        )
                    )
                    continue

                status_code, payload, err_msg = session.get_archive(url, retries=args.retries)
                if status_code == 200:
                    ok, reason = validate_payload_bytes(payload, kind)
                    if ok:
                        consecutive_blocks = 0
                        current_delay = max(0.0, args.delay)
                        write_atomic(dest_zip, payload)
                        if args.extract and dest_zip.suffix.lower() == ".zip":
                            extract_zip_file(dest_zip, out_dir / dest_zip.stem)
                        results.append(
                            FetchResult(
                                trade_date=iso_day,
                                kind=kind,
                                filename=fname,
                                url=url,
                                status="downloaded",
                                path=str(dest_zip),
                                size_bytes=len(payload),
                                message="Downloaded & verified",
                            )
                        )
                        log(f"  [{iso_day}] {fname} -> downloaded ({len(payload):,} bytes)")
                    else:
                        results.append(
                            FetchResult(
                                trade_date=iso_day,
                                kind=kind,
                                filename=fname,
                                url=url,
                                status="failed",
                                message=reason,
                            )
                        )
                        log(f"  [{iso_day}] {fname} -> invalid payload ({reason})")
                elif status_code == 404:
                    consecutive_blocks = 0
                    results.append(
                        FetchResult(
                            trade_date=iso_day,
                            kind=kind,
                            filename=fname,
                            url=url,
                            status="not_found",
                            message="Archive not published (holiday or pending EOD)",
                        )
                    )
                    log(f"  [{iso_day}] {fname} -> not found (404)")
                else:
                    if status_code in (401, 403, 429):
                        consecutive_blocks += 1
                        current_delay = min(4.0, max(1.0, current_delay * 2.0))
                        if consecutive_blocks >= 3:
                            aborted_reason = "Aborted early due to repeated NSE rate-limit/block responses"
                    results.append(
                        FetchResult(
                            trade_date=iso_day,
                            kind=kind,
                            filename=fname,
                            url=url,
                            status="failed",
                            message=err_msg or f"HTTP {status_code}",
                        )
                    )
                    log(f"  [{iso_day}] {fname} -> failed ({err_msg or status_code})")

                if idx < len(all_dates) - 1 and current_delay > 0 and not aborted_reason:
                    jitter = random.uniform(0, min(0.3, current_delay * 0.3))
                    time.sleep(current_delay + jitter)
    finally:
        session.close()

    return results


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Download a range of NSE PR / UDiFF Bhavcopy ZIP archives.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "--from",
        dest="from_date",
        type=parse_iso_date,
        help="Start date (YYYY-MM-DD). If omitted, uses --days back from --to.",
    )
    parser.add_argument(
        "--to",
        dest="to_date",
        type=parse_iso_date,
        help="End date (YYYY-MM-DD). Defaults to today (IST).",
    )
    parser.add_argument(
        "--dates",
        help="Comma-separated YYYY-MM-DD dates to fetch instead of --from/--to.",
    )
    parser.add_argument(
        "--days",
        type=int,
        default=7,
        help="Number of calendar days back from --to when --from is omitted (default: 7).",
    )
    parser.add_argument(
        "-o",
        "--out",
        default="./bhavcopy-zips",
        help="Destination directory for downloaded ZIPs (default: ./bhavcopy-zips).",
    )
    parser.add_argument(
        "--kind",
        choices=("pr", "delivery", "pr_delivery", "udiff", "both"),
        default="pr_delivery",
        help=(
            "Archive type: 'pr' (PRddmmyy.zip), 'delivery' (sec_bhavdata_full_*.csv), "
            "'pr_delivery' (both PR zip and delivery CSV, default), 'udiff', or 'both' (pr+udiff)."
        ),
    )
    parser.add_argument(
        "--extract",
        action="store_true",
        help="Also extract each valid ZIP into a subfolder (<out>/<zip_stem>/).",
    )
    parser.add_argument(
        "--include-weekends",
        action="store_true",
        help="Attempt Saturday/Sunday downloads too (e.g. Muhurat/special trading sessions).",
    )
    parser.add_argument(
        "--no-holiday-check",
        action="store_true",
        help="Skip fetching NSE's trading holiday calendar before downloading.",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Re-download files even if a valid ZIP already exists locally.",
    )
    parser.add_argument(
        "--delay",
        type=float,
        default=0.6,
        help="Delay in seconds between archive requests (default: 0.6).",
    )
    parser.add_argument(
        "--retries",
        type=int,
        default=2,
        help="Retry attempts on transient errors or session expiry (default: 2).",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=20,
        help="HTTP timeout in seconds per request (default: 20).",
    )
    parser.add_argument(
        "--transport",
        choices=("auto", "curl_cffi", "requests", "urllib", "curl"),
        default="auto",
        help="HTTP client backend (default: auto).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print structured JSON summary to stdout.",
    )
    parser.add_argument(
        "-q",
        "--quiet",
        action="store_true",
        help="Suppress progress logs.",
    )
    return parser


def main(argv: Optional[list[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    results = run_download(args)

    counts: dict[str, int] = {}
    for item in results:
        counts[item.status] = counts.get(item.status, 0) + 1

    if args.json:
        print(
            json.dumps(
                {
                    "summary": counts,
                    "results": [asdict(r) for r in results],
                },
                indent=2,
            )
        )
    elif not args.quiet:
        print(
            "\nSummary: "
            f"downloaded={counts.get('downloaded', 0)}, "
            f"cached={counts.get('cached', 0)}, "
            f"not_found={counts.get('not_found', 0)}, "
            f"skipped_holiday={counts.get('skipped_holiday', 0)}, "
            f"skipped_weekend={counts.get('skipped_weekend', 0)}, "
            f"failed={counts.get('failed', 0)}"
        )

    has_usable = (counts.get("downloaded", 0) + counts.get("cached", 0)) > 0
    has_failures = counts.get("failed", 0) > 0
    return 1 if (has_failures and not has_usable) else 0


if __name__ == "__main__":
    raise SystemExit(main())
