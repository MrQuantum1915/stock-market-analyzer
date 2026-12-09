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
const DELIVERY_URL_PREFIX = "https://nsearchives.nseindia.com/products/content";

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
  skipHolidayCheck?: boolean;
  skipDates?: string[];
  saveToDisk?: boolean;
  overwriteCache?: boolean;
}

export interface FetchRangeResult {
  bundles: BhavcopyBundleInput[];
  reports: FetchDateReport[];
  summary: Record<FetchDateStatus, number>;
}

interface DateArchiveSpec {
  iso: string;
  stem: string;
  prFilename: string;
  prUrl: string;
  deliveryFilename: string;
  deliveryUrl: string;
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

function buildDateSpec(iso: string): DateArchiveSpec {
  const [yyyy, mm, dd] = iso.split("-");
  const yy = yyyy.slice(2);
  const stem = `PR${dd}${mm}${yy}`;
  const prFilename = `${stem}.zip`;
  const deliveryFilename = `sec_bhavdata_full_${dd}${mm}${yyyy}.csv`;
  return {
    iso,
    stem,
    prFilename,
    prUrl: `${PR_URL_PREFIX}/${prFilename}`,
    deliveryFilename,
    deliveryUrl: `${DELIVERY_URL_PREFIX}/${deliveryFilename}`,
  };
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
    path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      "stock-market-analyzer/scripts/fetch_bhavcopy.py"
    ),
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

async function extractPrZipFiles(buf: Uint8Array): Promise<RawBhavcopyFile[]> {
  if (buf.byteLength < 64 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error("Response is not a valid ZIP archive");
  }
  const zip = await JSZip.loadAsync(buf);
  const csvEntries = Object.values(zip.files).filter(
    (entry) => !entry.dir && entry.name.toLowerCase().endsWith(".csv")
  );
  const hasPd = csvEntries.some((entry) => {
    const base = entry.name.split("/").pop()?.toLowerCase() ?? "";
    return base.startsWith("pd");
  });

  const files: RawBhavcopyFile[] = [];
  for (const entry of csvEntries) {
    const base = entry.name.split("/").pop()?.toLowerCase() ?? "";
    // Skip corporate actions (bc*) and redundant legacy pr* when pd* is present
    if (/^bc\d{8}\.csv$/.test(base)) continue;
    if (hasPd && /^pr\d{8}\.csv$/.test(base)) continue;
    const content = await entry.async("string");
    files.push({ name: entry.name, content });
  }
  if (files.length === 0) {
    throw new Error("ZIP archive does not contain Bhavcopy CSV files");
  }
  return files;
}

function decodeAndValidateDeliveryCsv(buf: Uint8Array): string {
  if (buf.byteLength < 200) {
    throw new Error("Delivery CSV response too small");
  }
  const text = new TextDecoder("utf-8").decode(buf).replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  const header = (lines[0] ?? "").toUpperCase();
  if (
    !header.includes("SYMBOL") ||
    !header.includes("DELIV_QTY") ||
    !header.includes("DELIV_PER")
  ) {
    throw new Error("Response is not a valid delivery CSV");
  }
  if (lines.length < 20) {
    throw new Error("Delivery CSV contains too few rows");
  }
  return text;
}

function parseRetryAfterMs(headerVal: string | null | undefined): number | null {
  if (!headerVal) return null;
  const secs = Number.parseFloat(headerVal.trim());
  if (!Number.isFinite(secs) || secs < 0) return null;
  return Math.round(secs * 1000);
}

const HOLIDAY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const COOKIE_CACHE_TTL_MS = 10 * 60 * 1000;

let cachedHolidays: { loadedAt: number; dates: Set<string> } | null = null;
let sharedCookies: { warmedAt: number; cookies: Map<string, string> } | null = null;

class NseFetchClient {
  private cookies = new Map<string, string>(
    sharedCookies && Date.now() - sharedCookies.warmedAt < COOKIE_CACHE_TTL_MS
      ? sharedCookies.cookies
      : []
  );
  private warmed = Boolean(
    sharedCookies && Date.now() - sharedCookies.warmedAt < COOKIE_CACHE_TTL_MS
  );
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
    if (force) {
      this.cookies.clear();
      sharedCookies = null;
    }
    try {
      await this.request(NSE_HOME_URL, {}, 7_000);
      await new Promise((r) => setTimeout(r, 150));
      await this.request(NSE_REPORTS_URL, { Referer: NSE_HOME_URL }, 7_000);
    } catch {
      if (!this.useCurl) {
        this.useCurl = true;
        try {
          await this.request(NSE_HOME_URL, {}, 7_000);
          await new Promise((r) => setTimeout(r, 150));
          await this.request(NSE_REPORTS_URL, { Referer: NSE_HOME_URL }, 7_000);
        } catch {
          // Best-effort warming
        }
      }
    }
    this.warmed = true;
    if (this.cookies.size > 0) {
      sharedCookies = { warmedAt: Date.now(), cookies: new Map(this.cookies) };
    }
  }

  async fetchHolidays(): Promise<Set<string>> {
    if (
      cachedHolidays &&
      Date.now() - cachedHolidays.loadedAt < HOLIDAY_CACHE_TTL_MS
    ) {
      return cachedHolidays.dates;
    }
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
      if (holidays.size > 0) {
        cachedHolidays = { loadedAt: Date.now(), dates: holidays };
      }
    } catch {
      // Optional optimization; ignore failures
    }
    return holidays;
  }

  async getArchive(
    url: string,
    accept = "application/zip,application/octet-stream,*/*;q=0.8"
  ): Promise<{ status: number; body: Uint8Array; error?: string }> {
    await this.warm();
    const headers = {
      Accept: accept,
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
  pending: DateArchiveSpec[],
  archiveDir: string,
  saveToDisk: boolean,
  overwriteCache: boolean,
  skipHolidayCheck: boolean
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
    await fs
      .mkdir(/*turbopackIgnore: true*/ targetDir, { recursive: true })
      .catch(() => {});
  }

  try {
    const args = [
      scriptPath,
      "--dates",
      pending.map((p) => p.iso).join(","),
      "--out",
      targetDir,
      "--kind",
      "pr_delivery",
      "--delay",
      "0.45",
      "--timeout",
      "12",
      "--retries",
      "1",
      "--json",
    ];
    if (overwriteCache) args.push("--overwrite");
    if (skipHolidayCheck) args.push("--no-holiday-check");

    const timeoutMs = Math.min(110_000, 15_000 + pending.length * 7_000);
    const { stdout } = await execFileAsync("python3", args, {
      timeout: timeoutMs,
      maxBuffer: 12 * 1024 * 1024,
    }).catch((err: { stdout?: string }) => {
      if (typeof err.stdout === "string" && err.stdout.trim().startsWith("{")) {
        return { stdout: err.stdout };
      }
      throw err;
    });

    const parsed = JSON.parse(stdout) as { results?: PythonFetchReport[] };
    if (!Array.isArray(parsed.results)) return null;

    const groupedByDate = new Map<
      string,
      { pr?: PythonFetchReport; delivery?: PythonFetchReport }
    >();
    for (const item of parsed.results) {
      const slot = groupedByDate.get(item.trade_date) ?? {};
      if (item.kind === "pr") slot.pr = item;
      else if (item.kind === "delivery") slot.delivery = item;
      groupedByDate.set(item.trade_date, slot);
    }

    const bundles: BhavcopyBundleInput[] = [];
    const reports: FetchDateReport[] = [];

    for (const spec of pending) {
      const slot = groupedByDate.get(spec.iso);
      if (!slot) continue;

      const files: RawBhavcopyFile[] = [];
      let prOk = false;
      let delivOk = false;

      if (slot.pr && (slot.pr.status === "downloaded" || slot.pr.status === "cached")) {
        const zipPath =
          slot.pr.path || path.join(/*turbopackIgnore: true*/ targetDir, spec.prFilename);
        try {
          const buf = await fs.readFile(/*turbopackIgnore: true*/ zipPath);
          files.push(...(await extractPrZipFiles(new Uint8Array(buf))));
          prOk = true;
        } catch {
          prOk = false;
        }
      }

      if (
        slot.delivery &&
        (slot.delivery.status === "downloaded" || slot.delivery.status === "cached")
      ) {
        const delivPath =
          slot.delivery.path ||
          path.join(/*turbopackIgnore: true*/ targetDir, spec.deliveryFilename);
        try {
          const buf = await fs.readFile(/*turbopackIgnore: true*/ delivPath);
          const text = decodeAndValidateDeliveryCsv(new Uint8Array(buf));
          files.push({ name: spec.deliveryFilename, content: text });
          delivOk = true;
        } catch {
          delivOk = false;
        }
      }

      if (files.length > 0) {
        bundles.push({ folderLabel: spec.stem, files });
        const anyDownloaded =
          slot.pr?.status === "downloaded" || slot.delivery?.status === "downloaded";
        const msg =
          prOk && delivOk
            ? "PR + Delivery"
            : prOk
              ? "PR only (delivery unavailable)"
              : "Delivery CSV only";
        reports.push({
          tradeDate: spec.iso,
          filename: prOk ? spec.prFilename : spec.deliveryFilename,
          status: anyDownloaded ? "downloaded" : "cached",
          message: msg,
        });
      } else {
        const primary = slot.pr ?? slot.delivery;
        reports.push({
          tradeDate: spec.iso,
          filename: spec.prFilename,
          status: primary?.status ?? "failed",
          message: primary?.message,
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

export async function fetchNseTradingHolidays(): Promise<string[]> {
  if (
    cachedHolidays &&
    Date.now() - cachedHolidays.loadedAt < HOLIDAY_CACHE_TTL_MS
  ) {
    return Array.from(cachedHolidays.dates).sort();
  }
  const client = new NseFetchClient();
  try {
    const dates = await client.fetchHolidays();
    return Array.from(dates).sort();
  } finally {
    await client.dispose();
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
  if (totalDays > 10) {
    throw new Error(
      "Single API chunk exceeds 10 calendar days."
    );
  }

  const todayIst = getTodayIstIso();
  const skipWeekends = options.skipWeekends ?? true;
  const skipHolidayCheck = options.skipHolidayCheck ?? false;
  const saveToDisk = options.saveToDisk ?? true;
  const overwriteCache = options.overwriteCache ?? false;
  const skipSet = new Set(options.skipDates ?? []);

  const archiveDir = await resolveArchiveDir();
  const bundles: BhavcopyBundleInput[] = [];
  const reports: FetchDateReport[] = [];
  const summary = emptySummary();
  const pending: DateArchiveSpec[] = [];

  const record = (r: FetchDateReport) => {
    reports.push(r);
    summary[r.status] += 1;
  };

  for (let i = 0; i < totalDays; i++) {
    const cur = new Date(startDt.getTime() + i * 86_400_000);
    const iso = cur.toISOString().slice(0, 10);
    if (iso > todayIst) continue;

    const spec = buildDateSpec(iso);

    if (skipSet.has(iso)) {
      record({
        tradeDate: iso,
        filename: spec.prFilename,
        status: "skipped_existing",
        message: "Already loaded in workspace",
      });
      continue;
    }

    const dayOfWeek = cur.getUTCDay();
    if (skipWeekends && (dayOfWeek === 0 || dayOfWeek === 6)) {
      record({
        tradeDate: iso,
        filename: spec.prFilename,
        status: "skipped_weekend",
        message: "Weekend",
      });
      continue;
    }

    if (!overwriteCache) {
      let cachedPrFiles: RawBhavcopyFile[] | null = null;
      let cachedDeliveryText: string | null = null;

      try {
        const prBuf = await fs.readFile(
          /*turbopackIgnore: true*/ path.join(
            /*turbopackIgnore: true*/ archiveDir,
            spec.prFilename
          )
        );
        cachedPrFiles = await extractPrZipFiles(new Uint8Array(prBuf));
      } catch {
        cachedPrFiles = null;
      }

      try {
        const delivBuf = await fs.readFile(
          /*turbopackIgnore: true*/ path.join(
            /*turbopackIgnore: true*/ archiveDir,
            spec.deliveryFilename
          )
        );
        cachedDeliveryText = decodeAndValidateDeliveryCsv(new Uint8Array(delivBuf));
      } catch {
        cachedDeliveryText = null;
      }

      if (cachedPrFiles && cachedDeliveryText) {
        bundles.push({
          folderLabel: spec.stem,
          files: [
            ...cachedPrFiles,
            { name: spec.deliveryFilename, content: cachedDeliveryText },
          ],
        });
        record({
          tradeDate: iso,
          filename: spec.prFilename,
          status: "cached",
          message: "PR + Delivery (cache)",
        });
        continue;
      }
    }

    pending.push(spec);
  }

  if (pending.length > 0) {
    const pyResult = await fetchPendingViaPython(
      pending,
      archiveDir,
      saveToDisk,
      overwriteCache,
      skipHolidayCheck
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
        const holidays = skipHolidayCheck
          ? new Set<string>()
          : await client.fetchHolidays();

        for (let i = 0; i < pending.length; i++) {
          const item = pending[i];
          if (holidays.has(item.iso)) {
            record({
              tradeDate: item.iso,
              filename: item.prFilename,
              status: "skipped_holiday",
              message: "NSE trading holiday",
            });
            continue;
          }

          if (abortedReason) {
            record({
              tradeDate: item.iso,
              filename: item.prFilename,
              status: "failed",
              message: abortedReason,
            });
            continue;
          }

          const files: RawBhavcopyFile[] = [];
          let prStatus: FetchDateStatus | null = null;
          let prError = "";

          // Check cache for PR zip first before hitting NSE
          const localPrPath = path.join(
            /*turbopackIgnore: true*/ archiveDir,
            item.prFilename
          );
          if (!overwriteCache) {
            try {
              const cachedPr = await fs.readFile(/*turbopackIgnore: true*/ localPrPath);
              files.push(...(await extractPrZipFiles(new Uint8Array(cachedPr))));
              prStatus = "cached";
            } catch {
              prStatus = null;
            }
          }

          if (!prStatus) {
            const prRes = await client.getArchive(item.prUrl);
            if (prRes.status === 200) {
              try {
                files.push(...(await extractPrZipFiles(prRes.body)));
                prStatus = "downloaded";
                consecutiveBlocks = 0;
                if (saveToDisk) {
                  await fs
                    .mkdir(/*turbopackIgnore: true*/ archiveDir, { recursive: true })
                    .then(() =>
                      fs.writeFile(/*turbopackIgnore: true*/ localPrPath, prRes.body)
                    )
                    .catch(() => {});
                }
              } catch (err) {
                prStatus = "failed";
                prError =
                  err instanceof Error ? err.message : "Invalid PR ZIP archive";
              }
            } else if (prRes.status === 404) {
              prStatus = "not_found";
              consecutiveBlocks = 0;
            } else {
              prStatus = "failed";
              prError = prRes.error ?? `HTTP ${prRes.status}`;
              if (
                prRes.status === 401 ||
                prRes.status === 403 ||
                prRes.status === 429
              ) {
                consecutiveBlocks += 1;
                if (consecutiveBlocks >= 2) {
                  abortedReason =
                    "Stopped early due to repeated NSE rate-limit/block responses";
                }
              }
            }
          }

          // Fetch delivery CSV if not aborted
          let delivOk = false;
          const localDelivPath = path.join(
            /*turbopackIgnore: true*/ archiveDir,
            item.deliveryFilename
          );
          if (!overwriteCache) {
            try {
              const cachedDeliv = await fs.readFile(
                /*turbopackIgnore: true*/ localDelivPath
              );
              const text = decodeAndValidateDeliveryCsv(new Uint8Array(cachedDeliv));
              files.push({ name: item.deliveryFilename, content: text });
              delivOk = true;
            } catch {
              delivOk = false;
            }
          }

          if (!delivOk && !abortedReason) {
            const delivRes = await client.getArchive(
              item.deliveryUrl,
              "text/csv,text/plain,*/*;q=0.8"
            );
            if (delivRes.status === 200) {
              try {
                const text = decodeAndValidateDeliveryCsv(delivRes.body);
                files.push({ name: item.deliveryFilename, content: text });
                delivOk = true;
                if (saveToDisk) {
                  await fs
                    .mkdir(/*turbopackIgnore: true*/ archiveDir, { recursive: true })
                    .then(() =>
                      fs.writeFile(
                        /*turbopackIgnore: true*/ localDelivPath,
                        delivRes.body
                      )
                    )
                    .catch(() => {});
                }
              } catch {
                delivOk = false;
              }
            }
          }

          if (files.length > 0) {
            bundles.push({ folderLabel: item.stem, files });
            const isDownloaded = prStatus === "downloaded" || !prStatus;
            const prOk = prStatus === "downloaded" || prStatus === "cached";
            record({
              tradeDate: item.iso,
              filename: prOk ? item.prFilename : item.deliveryFilename,
              status: isDownloaded ? "downloaded" : "cached",
              message:
                prOk && delivOk
                  ? "PR + Delivery"
                  : prOk
                    ? "PR only (delivery unavailable)"
                    : "Delivery CSV only",
            });
          } else {
            record({
              tradeDate: item.iso,
              filename: item.prFilename,
              status: prStatus ?? "failed",
              message:
                prStatus === "not_found"
                  ? "Not published (holiday or pending EOD)"
                  : prError || "Failed",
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
