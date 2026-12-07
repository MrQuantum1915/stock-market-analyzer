import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import JSZip from "jszip";
import type { BhavcopyBundleInput } from "./ingest";
import type { RawBhavcopyFile } from "./parser";

const execFileAsync = promisify(execFile);

const NSE_HOME_URL = "https://www.nseindia.com";
const NSE_REPORTS_URL = "https://www.nseindia.com/all-reports";
const NSE_HOLIDAY_URL = "https://www.nseindia.com/api/holiday-master?type=trading";
const PR_URL_PREFIX = "https://nsearchives.nseindia.com/archives/equities/bhavcopy/pr";

const CHROME_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MONTH_ABBR: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export type FetchDateStatus =
  | "downloaded"
  | "cached"
  | "skipped_weekend"
  | "skipped_holiday"
  | "skipped_existing"
  | "not_found"
  | "failed";

export interface FetchDateReport {
  tradeDate: string;
  filename: string;
  status: FetchDateStatus;
  message?: string;
}

export interface FetchRangeOptions {
  startDate: string;
  endDate: string;
  skipWeekends?: boolean;
  skipDates?: string[];
  saveToDisk?: boolean;
  overwriteCache?: boolean;
}

export interface FetchRangeResult {
  bundles: BhavcopyBundleInput[];
  reports: FetchDateReport[];
  summary: Record<FetchDateStatus, number>;
}

interface PendingDateSpec {
  iso: string;
  stem: string;
  filename: string;
  url: string;
}

interface PythonFetchReport {
  trade_date: string;
  kind: string;
  filename: string;
  status: FetchDateStatus;
  path?: string | null;
  message?: string;
}

function getTodayIstIso(): string {
  const istMs = Date.now() + (5 * 60 + 30) * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function parseIsoUtcDate(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) throw new Error(`Invalid date "${iso}". Expected YYYY-MM-DD.`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new Error(`Invalid calendar date "${iso}".`);
  }
  return dt;
}

function formatPrFilename(iso: string): { stem: string; filename: string; url: string } {
  const [yyyy, mm, dd] = iso.split("-");
  const yy = yyyy.slice(2);
  const stem = `PR${dd}${mm}${yy}`;
  const filename = `${stem}.zip`;
  return { stem, filename, url: `${PR_URL_PREFIX}/${filename}` };
}

function parseNseHolidayDate(raw: string): string | null {
  const trimmed = raw.trim();
  const dMonY = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(trimmed);
  if (dMonY) {
    const dd = dMonY[1].padStart(2, "0");
    const mm = MONTH_ABBR[dMonY[2].toLowerCase()];
    if (mm) return `${dMonY[3]}-${mm}-${dd}`;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) return trimmed;
  return null;
}

async function resolveArchiveDir(): Promise<string> {
  const candidates = [
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "bhavcopy-zips"),
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "../bhavcopy-zips"),
  ];
  for (const dir of candidates) {
    try {
      const st = await fs.stat(/*turbopackIgnore: true*/ dir);
      if (st.isDirectory()) return dir;
    } catch {
      // ignore missing
    }
  }
  return candidates[0];
}

async function resolvePythonScript(): Promise<string | null> {
  const candidates = [
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "scripts/fetch_bhavcopy.py"),
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), "stock-market-analyzer/scripts/fetch_bhavcopy.py"),
  ];
  for (const scriptPath of candidates) {
    try {
      const st = await fs.stat(/*turbopackIgnore: true*/ scriptPath);
      if (st.isFile()) return scriptPath;
    } catch {
      // ignore missing
    }
  }
  return null;
}

async function extractPrZip(
  buf: Uint8Array,
  stem: string
): Promise<BhavcopyBundleInput> {
  if (buf.byteLength < 64 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error("Response is not a valid ZIP archive");
  }
  const zip = await JSZip.loadAsync(buf);
  const files: RawBhavcopyFile[] = [];
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".txt")) continue;
    const content = await entry.async("string");
    files.push({ name: entry.name, content });
  }
  const hasCsv = files.some((f) => f.name.toLowerCase().endsWith(".csv"));
  if (!hasCsv) {
    throw new Error("ZIP archive does not contain Bhavcopy CSV files");
  }
  return { folderLabel: stem, files };
}

function parseRetryAfterMs(headerVal: string | null | undefined): number | null {
  if (!headerVal) return null;
  const secs = Number.parseFloat(headerVal.trim());
  if (!Number.isFinite(secs) || secs < 0) return null;
  return Math.round(secs * 1000);
}

class NseFetchClient {
  private cookies = new Map<string, string>();
  private warmed = false;
  private useCurl = false;
  private curlCookieFile: string | null = null;

  private absorbSetCookies(headers: Headers): void {
    const getSetCookie = (
      headers as Headers & { getSetCookie?: () => string[] }
    ).getSetCookie;
    const rawList =
      typeof getSetCookie === "function"
        ? getSetCookie.call(headers)
        : headers.get("set-cookie")
          ? [headers.get("set-cookie") as string]
          : [];

    for (const raw of rawList) {
      const firstPart = raw.split(";")[0];
      const eq = firstPart.indexOf("=");
      if (eq > 0) {
        const name = firstPart.slice(0, eq).trim();
        const val = firstPart.slice(eq + 1).trim();
        if (name) this.cookies.set(name, val);
      }
    }
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  private async fetchViaNode(
    url: string,
    extraHeaders: Record<string, string> = {},
    timeoutMs = 10_000
  ): Promise<{ status: number; retryAfter: string | null; body: Uint8Array }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        "User-Agent": CHROME_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept-Encoding": "gzip, deflate",
        ...extraHeaders,
      };
      const cookie = this.cookieHeader();
      if (cookie) headers.Cookie = cookie;

      const res = await fetch(url, {
        method: "GET",
        headers,
        redirect: "follow",
        signal: controller.signal,
      });
      this.absorbSetCookies(res.headers);
      const ab = await res.arrayBuffer();
      return {
        status: res.status,
        retryAfter: res.headers.get("retry-after"),
        body: new Uint8Array(ab),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureCurlCookieFile(): Promise<string> {
    if (!this.curlCookieFile) {
      this.curlCookieFile = path.join(
        os.tmpdir(),
        `mb-nse-cookies-${process.pid}-${Date.now()}.txt`
      );
    }
    return this.curlCookieFile;
  }

  private async fetchViaCurl(
    url: string,
    extraHeaders: Record<string, string> = {},
    timeoutSec = 10
  ): Promise<{ status: number; retryAfter: string | null; body: Uint8Array }> {
    const cookiePath = await this.ensureCurlCookieFile();
    const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const outPath = path.join(os.tmpdir(), `mb-nse-body-${suffix}.bin`);
    const headerPath = path.join(os.tmpdir(), `mb-nse-hdr-${suffix}.txt`);
    try {
      const args = [
        "-sS",
        "-L",
        "--compressed",
        "--max-time",
        String(timeoutSec),
        "-D",
        headerPath,
        "-b",
        cookiePath,
        "-c",
        cookiePath,
        "-o",
        outPath,
        "-w",
        "%{http_code}",
        "-A",
        CHROME_UA,
        "-H",
        "Accept-Language: en-US,en;q=0.9",
      ];
      for (const [k, v] of Object.entries(extraHeaders)) {
        args.push("-H", `${k}: ${v}`);
      }
      args.push(url);

      const { stdout } = await execFileAsync("curl", args, {
        timeout: (timeoutSec + 2) * 1000,
      });
      const status = Number.parseInt(stdout.trim(), 10) || 0;
      const body = await fs
        .readFile(/*turbopackIgnore: true*/ outPath)
        .catch(() => Buffer.alloc(0));
      const hdrText = await fs
        .readFile(/*turbopackIgnore: true*/ headerPath, "utf-8")
        .catch(() => "");
      const retryMatch = /^retry-after:\s*(.+)$/im.exec(hdrText);
      return {
        status,
        retryAfter: retryMatch ? retryMatch[1].trim() : null,
        body: new Uint8Array(body),
      };
    } finally {
      await fs.unlink(/*turbopackIgnore: true*/ outPath).catch(() => {});
      await fs.unlink(/*turbopackIgnore: true*/ headerPath).catch(() => {});
    }
  }

  private async request(
    url: string,
    extraHeaders: Record<string, string> = {},
    timeoutMs = 10_000
  ): Promise<{ status: number; retryAfter: string | null; body: Uint8Array }> {
    if (this.useCurl) {
      return this.fetchViaCurl(
        url,
        extraHeaders,
        Math.max(4, Math.ceil(timeoutMs / 1000))
      );
    }
    return this.fetchViaNode(url, extraHeaders, timeoutMs);
  }

  async warm(force = false): Promise<void> {
    if (this.warmed && !force) return;
    try {
      await this.request(NSE_HOME_URL, {}, 7_000);
      await new Promise((r) => setTimeout(r, 200));
      await this.request(NSE_REPORTS_URL, { Referer: NSE_HOME_URL }, 7_000);
    } catch {
      if (!this.useCurl) {
        this.useCurl = true;
        try {
          await this.request(NSE_HOME_URL, {}, 7_000);
          await new Promise((r) => setTimeout(r, 200));
          await this.request(NSE_REPORTS_URL, { Referer: NSE_HOME_URL }, 7_000);
        } catch {
          // Best-effort warming
        }
      }
    }
    this.warmed = true;
  }

  async fetchHolidays(): Promise<Set<string>> {
    await this.warm();
    const holidays = new Set<string>();
    try {
      const res = await this.request(
        NSE_HOLIDAY_URL,
        {
          Accept: "application/json,text/plain,*/*",
          Referer: NSE_REPORTS_URL,
        },
        7_000
      );
      if (res.status !== 200) return holidays;
      const text = new TextDecoder().decode(res.body);
      const parsed = JSON.parse(text) as Record<
        string,
        Array<{ tradingDate?: string }>
      >;
      const rows = parsed.CM ?? parsed["Capital Market"] ?? [];
      for (const row of rows) {
        if (!row.tradingDate) continue;
        const iso = parseNseHolidayDate(row.tradingDate);
        if (iso) holidays.add(iso);
      }
    } catch {
      // Optional optimization; ignore failures
    }
    return holidays;
  }

  async getZip(
    url: string
  ): Promise<{ status: number; body: Uint8Array; error?: string }> {
    await this.warm();
    const headers = {
      Accept: "application/zip,application/octet-stream,*/*;q=0.8",
      Referer: NSE_REPORTS_URL,
    };

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await this.request(url, headers, 12_000);
        if (res.status === 200 || res.status === 404) {
          return res;
        }
        if (res.status === 401 || res.status === 403) {
          if (!this.useCurl) {
            this.useCurl = true;
            this.warmed = false;
            await this.warm(true);
            continue;
          }
          if (attempt === 0) {
            await this.warm(true);
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          return {
            status: res.status,
            body: res.body,
            error: `HTTP ${res.status} (blocked by NSE protection)`,
          };
        }
        if (res.status === 429 || res.status >= 500) {
          const retryMs = parseRetryAfterMs(res.retryAfter);
          if (retryMs !== null && retryMs > 20_000) {
            return {
              status: res.status,
              body: res.body,
              error: `HTTP ${res.status} (rate limited; retry after ${Math.ceil(retryMs / 1000)}s)`,
            };
          }
          if (attempt === 0) {
            const waitMs = retryMs ?? 1500 + Math.floor(Math.random() * 500);
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
          return {
            status: res.status,
            body: res.body,
            error:
              res.status === 429
                ? "HTTP 429 (rate limited by NSE)"
                : `HTTP ${res.status}`,
          };
        }
        return { status: res.status, body: res.body, error: `HTTP ${res.status}` };
      } catch (err) {
        if (!this.useCurl) {
          this.useCurl = true;
          this.warmed = false;
          await this.warm(true);
          continue;
        }
        return {
          status: 0,
          body: new Uint8Array(0),
          error: err instanceof Error ? err.message : "Network error",
        };
      }
    }

    return { status: 0, body: new Uint8Array(0), error: "Request failed" };
  }

  async dispose(): Promise<void> {
    if (this.curlCookieFile) {
      await fs
        .unlink(/*turbopackIgnore: true*/ this.curlCookieFile)
        .catch(() => {});
      this.curlCookieFile = null;
    }
  }
}

function emptySummary(): Record<FetchDateStatus, number> {
  return {
    downloaded: 0,
    cached: 0,
    skipped_weekend: 0,
    skipped_holiday: 0,
    skipped_existing: 0,
    not_found: 0,
    failed: 0,
  };
}

async function fetchPendingViaPython(
  pending: PendingDateSpec[],
  archiveDir: string,
  saveToDisk: boolean,
  overwriteCache: boolean
): Promise<{
  bundles: BhavcopyBundleInput[];
  reports: FetchDateReport[];
} | null> {
  const scriptPath = await resolvePythonScript();
  if (!scriptPath) return null;

  let targetDir = archiveDir;
  let tempDir: string | null = null;
  if (!saveToDisk) {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "mb-bhavcopy-"));
    targetDir = tempDir;
  } else {
    await fs.mkdir(/*turbopackIgnore: true*/ targetDir, { recursive: true }).catch(() => {});
  }

  try {
    const args = [
      scriptPath,
      "--dates",
      pending.map((p) => p.iso).join(","),
      "--out",
      targetDir,
      "--kind",
      "pr",
      "--delay",
      "0.45",
      "--timeout",
      "12",
      "--retries",
      "1",
      "--json",
    ];
    if (overwriteCache) args.push("--overwrite");

    const timeoutMs = Math.min(90_000, 15_000 + pending.length * 5_000);
    const { stdout } = await execFileAsync("python3", args, {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    }).catch((err: { stdout?: string; code?: string | number }) => {
      // fetch_bhavcopy.py exits 1 when all attempted downloads fail, but still emits valid JSON on stdout
      if (typeof err.stdout === "string" && err.stdout.trim().startsWith("{")) {
        return { stdout: err.stdout };
      }
      throw err;
    });

    const parsed = JSON.parse(stdout) as { results?: PythonFetchReport[] };
    if (!Array.isArray(parsed.results)) return null;

    const byDate = new Map(pending.map((p) => [p.iso, p]));
    const bundles: BhavcopyBundleInput[] = [];
    const reports: FetchDateReport[] = [];

    for (const item of parsed.results) {
      const spec = byDate.get(item.trade_date);
      if (!spec) continue;
      if (item.status === "downloaded" || item.status === "cached") {
        const zipPath =
          item.path || path.join(/*turbopackIgnore: true*/ targetDir, spec.filename);
        try {
          const buf = await fs.readFile(/*turbopackIgnore: true*/ zipPath);
          const bundle = await extractPrZip(new Uint8Array(buf), spec.stem);
          bundles.push(bundle);
          reports.push({
            tradeDate: spec.iso,
            filename: spec.filename,
            status: item.status,
            message: `${bundle.files.length} files`,
          });
        } catch (err) {
          reports.push({
            tradeDate: spec.iso,
            filename: spec.filename,
            status: "failed",
            message:
              err instanceof Error ? err.message : "Failed to extract archive",
          });
        }
      } else {
        reports.push({
          tradeDate: spec.iso,
          filename: spec.filename,
          status: item.status,
          message: item.message,
        });
      }
    }

    return { bundles, reports };
  } catch {
    return null;
  } finally {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export async function fetchNseBhavcopyRange(
  options: FetchRangeOptions
): Promise<FetchRangeResult> {
  const startDt = parseIsoUtcDate(options.startDate);
  const endDt = parseIsoUtcDate(options.endDate);
  if (startDt > endDt) {
    throw new Error("Start date must be on or before end date.");
  }

  const totalDays =
    Math.floor((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1;
  if (totalDays > 60) {
    throw new Error(
      "Range exceeds 60 calendar days per request. Please fetch in smaller date ranges."
    );
  }

  const todayIst = getTodayIstIso();
  const skipWeekends = options.skipWeekends ?? true;
  const saveToDisk = options.saveToDisk ?? true;
  const overwriteCache = options.overwriteCache ?? false;
  const skipSet = new Set(options.skipDates ?? []);

  const archiveDir = await resolveArchiveDir();
  const bundles: BhavcopyBundleInput[] = [];
  const reports: FetchDateReport[] = [];
  const summary = emptySummary();
  const pending: PendingDateSpec[] = [];

  const record = (r: FetchDateReport) => {
    reports.push(r);
    summary[r.status] += 1;
  };

  for (let i = 0; i < totalDays; i++) {
    const cur = new Date(startDt.getTime() + i * 86_400_000);
    const iso = cur.toISOString().slice(0, 10);
    if (iso > todayIst) continue;

    const { stem, filename, url } = formatPrFilename(iso);

    if (skipSet.has(iso)) {
      record({
        tradeDate: iso,
        filename,
        status: "skipped_existing",
        message: "Already loaded in workspace",
      });
      continue;
    }

    const dayOfWeek = cur.getUTCDay();
    if (skipWeekends && (dayOfWeek === 0 || dayOfWeek === 6)) {
      record({
        tradeDate: iso,
        filename,
        status: "skipped_weekend",
        message: "Weekend",
      });
      continue;
    }

    const localZipPath = path.join(/*turbopackIgnore: true*/ archiveDir, filename);
    if (!overwriteCache) {
      try {
        const cachedBuf = await fs.readFile(/*turbopackIgnore: true*/ localZipPath);
        const bundle = await extractPrZip(new Uint8Array(cachedBuf), stem);
        bundles.push(bundle);
        record({
          tradeDate: iso,
          filename,
          status: "cached",
          message: "Loaded from local archive cache",
        });
        continue;
      } catch {
        // Not cached locally or invalid — queue for remote fetch
      }
    }

    pending.push({ iso, stem, filename, url });
  }

  if (pending.length > 0) {
    const pyResult = await fetchPendingViaPython(
      pending,
      archiveDir,
      saveToDisk,
      overwriteCache
    );

    if (pyResult) {
      bundles.push(...pyResult.bundles);
      for (const r of pyResult.reports) {
        record(r);
      }
    } else {
      const client = new NseFetchClient();
      let consecutiveBlocks = 0;
      let abortedReason = "";

      try {
        const holidays = await client.fetchHolidays();

        for (let i = 0; i < pending.length; i++) {
          const item = pending[i];
          if (holidays.has(item.iso)) {
            record({
              tradeDate: item.iso,
              filename: item.filename,
              status: "skipped_holiday",
              message: "NSE trading holiday",
            });
            continue;
          }

          if (abortedReason) {
            record({
              tradeDate: item.iso,
              filename: item.filename,
              status: "failed",
              message: abortedReason,
            });
            continue;
          }

          const res = await client.getZip(item.url);
          if (res.status === 200) {
            try {
              const bundle = await extractPrZip(res.body, item.stem);
              consecutiveBlocks = 0;
              bundles.push(bundle);
              if (saveToDisk) {
                const localZipPath = path.join(
                  /*turbopackIgnore: true*/ archiveDir,
                  item.filename
                );
                await fs
                  .mkdir(/*turbopackIgnore: true*/ archiveDir, { recursive: true })
                  .then(() =>
                    fs.writeFile(/*turbopackIgnore: true*/ localZipPath, res.body)
                  )
                  .catch(() => {});
              }
              record({
                tradeDate: item.iso,
                filename: item.filename,
                status: "downloaded",
                message: `${bundle.files.length} files`,
              });
            } catch (err) {
              record({
                tradeDate: item.iso,
                filename: item.filename,
                status: "failed",
                message:
                  err instanceof Error ? err.message : "Invalid ZIP archive",
              });
            }
          } else if (res.status === 404) {
            consecutiveBlocks = 0;
            record({
              tradeDate: item.iso,
              filename: item.filename,
              status: "not_found",
              message: "Not published (holiday or pending EOD)",
            });
          } else {
            if (res.status === 401 || res.status === 403 || res.status === 429) {
              consecutiveBlocks += 1;
              if (consecutiveBlocks >= 2) {
                abortedReason =
                  "Stopped early due to repeated NSE rate-limit/block responses";
              }
            }
            record({
              tradeDate: item.iso,
              filename: item.filename,
              status: "failed",
              message: res.error ?? `HTTP ${res.status}`,
            });
          }

          if (i < pending.length - 1 && !abortedReason) {
            const delayMs = 450 + Math.floor(Math.random() * 200);
            await new Promise((r) => setTimeout(r, delayMs));
          }
        }
      } finally {
        await client.dispose();
      }
    }
  }

  reports.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  return { bundles, reports, summary };
}
