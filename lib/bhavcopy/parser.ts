import type {
  BhavcopySession,
  CandlePattern,
  CorpBondRow,
  EtfRow,
  GainerLoserRow,
  HighLowRow,
  PriceBandRow,
  SecurityCategory,
  SecurityRecord,
  SmeRow,
  TopTradedRow,
} from "./types";

export interface RawBhavcopyFile {
  name: string;
  content: string;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function nullableNum(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.trim().replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned.toUpperCase() === "NA") return null;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function num(val: string | undefined): number {
  if (!val) return 0;
  const cleaned = val.trim().replace(/,/g, "");
  if (!cleaned) return 0;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function splitLines(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
}

function detectDateFromFilename(names: string[]): {
  iso: string;
  display: string;
} | null {
  for (const rawName of names) {
    const base = rawName.split("/").pop()?.toLowerCase() ?? "";
    const match8 = base.match(/(?:sec_bhavdata_full_?|pd|pr|gl|hl|bh|tt|etf|sme|mcap|corpbond)(\d{2})(\d{2})(\d{4})\./);
    if (match8) {
      const [, dd, mm, yyyy] = match8;
      const monthIdx = Number.parseInt(mm, 10) - 1;
      const mLabel = MONTHS[monthIdx] ?? mm;
      return {
        iso: `${yyyy}-${mm}-${dd}`,
        display: `${dd} ${mLabel} ${yyyy}`,
      };
    }
    const match6 = base.match(/pr(\d{2})(\d{2})(\d{2})/);
    if (match6) {
      const [, dd, mm, yy] = match6;
      const yyyy = `20${yy}`;
      const monthIdx = Number.parseInt(mm, 10) - 1;
      const mLabel = MONTHS[monthIdx] ?? mm;
      return {
        iso: `${yyyy}-${mm}-${dd}`,
        display: `${dd} ${mLabel} ${yyyy}`,
      };
    }
  }
  return null;
}

function detectDateFromMcap(content: string): {
  iso: string;
  display: string;
} | null {
  const lines = splitLines(content);
  for (let i = 1; i < Math.min(lines.length, 10); i++) {
    const cols = parseCsvLine(lines[i]);
    const dateStr = cols[0];
    const m = dateStr?.match(/^(\d{2})\s+([A-Z]{3})\s+(\d{4})$/i);
    if (m) {
      const [, dd, monStr, yyyy] = m;
      const mIdx = MONTHS.findIndex(
        (x) => x.toUpperCase() === monStr.toUpperCase()
      );
      if (mIdx >= 0) {
        const mm = String(mIdx + 1).padStart(2, "0");
        return {
          iso: `${yyyy}-${mm}-${dd}`,
          display: `${dd} ${MONTHS[mIdx]} ${yyyy}`,
        };
      }
    }
  }
  return null;
}

function classifyCandle(
  open: number,
  high: number,
  low: number,
  close: number
): CandlePattern {
  const range = high - low;
  if (range <= 0) return "Flat";
  const body = Math.abs(close - open);
  const bodyRatio = body / range;
  const upperWick = high - Math.max(open, close);
  const lowerWick = Math.min(open, close) - low;
  const isBullish = close >= open;

  if (bodyRatio <= 0.08) return "Doji";
  if (bodyRatio >= 0.85) {
    return isBullish ? "Bullish Marubozu" : "Bearish Marubozu";
  }
  if (lowerWick >= body * 2 && upperWick <= body * 0.4) {
    return isBullish ? "Hammer" : "Hanging Man";
  }
  if (upperWick >= body * 2 && lowerWick <= body * 0.4) {
    return isBullish ? "Inverted Hammer" : "Shooting Star";
  }
  return isBullish ? "Bullish" : "Bearish";
}

function normalizeSecurityKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

function makeRecord(params: {
  symbol: string;
  series: string;
  security: string;
  mkt: string;
  isIndex: boolean;
  section: SecurityCategory;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  close: number;
  netTrdVal: number;
  netTrdQty: number;
  trades: number;
  high52w: number;
  low52w: number;
  corpInd: string;
}): SecurityRecord {
  const {
    symbol,
    series,
    security,
    mkt,
    isIndex,
    section,
    prevClose,
    open,
    high,
    low,
    close,
    netTrdVal,
    netTrdQty,
    trades,
    high52w,
    low52w,
    corpInd,
  } = params;

  const cleanSymbol = symbol || security.toUpperCase().replace(/\s+/g, "_");
  const cleanSeries = series || (isIndex ? "IDX" : "EQ");
  const change = prevClose > 0 ? close - prevClose : close - open;
  const changePct =
    prevClose > 0 ? (change / prevClose) * 100 : open > 0 ? ((close - open) / open) * 100 : 0;
  const vwap = !isIndex && netTrdQty > 0 && netTrdVal > 0 ? netTrdVal / netTrdQty : null;
  const vwapSpreadPct = vwap && vwap > 0 ? ((close - vwap) / vwap) * 100 : null;
  const intradayRangePct = low > 0 ? ((high - low) / low) * 100 : 0;
  const ibs = high > low ? (close - low) / (high - low) : null;
  const pos52w =
    high52w > low52w && low52w > 0 ? (close - low52w) / (high52w - low52w) : null;
  const dist52wHighPct = high52w > 0 ? ((close - high52w) / high52w) * 100 : null;
  const avgTradeValue = trades > 0 && netTrdVal > 0 ? netTrdVal / trades : null;

  return {
    id: `${cleanSymbol}::${cleanSeries}`,
    symbol: cleanSymbol,
    series: cleanSeries,
    security,
    mkt,
    isIndex,
    section,
    prevClose,
    open,
    high,
    low,
    close,
    netTrdVal,
    netTrdQty,
    trades,
    high52w,
    low52w,
    corpInd,
    change,
    changePct,
    vwap,
    vwapSpreadPct,
    intradayRangePct,
    ibs,
    pos52w,
    dist52wHighPct,
    avgTradeValue,
    candlePattern: classifyCandle(open, high, low, close),
    mcapCr: null,
    faceValue: null,
    issueSize: null,
    listingCategory: null,
    priceBandHit: null,
    new52wStatus: null,
    underlying: null,
    deliveryQty: null,
    deliveryPct: null,
  };
}

function parsePdCsv(content: string): SecurityRecord[] {
  const lines = splitLines(content);
  const records: SecurityRecord[] = [];
  let currentSection: SecurityCategory = "INDEX";

  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || !raw.trim()) continue;
    const cols = parseCsvLine(raw);
    if (cols.length < 10) continue;

    const mkt = cols[0] ?? "";
    const series = cols[1] ?? "";
    const symbol = cols[2] ?? "";
    const security = cols[3] ?? "";

    // Section marker line
    if (!mkt && !series && !symbol && security) {
      const upper = security.toUpperCase();
      if (upper.includes("NIFTY 50")) currentSection = "NIFTY_50";
      else if (upper.includes("NIFTY NEXT 50")) currentSection = "NIFTY_NEXT_50";
      else if (upper.includes("TRADE FOR TRADE")) currentSection = "T2T";
      else if (upper.includes("EXCHANGE TRADED")) currentSection = "ETF";
      else if (upper.includes("OTHER SECURITIES") || upper.includes("LIMITED PHYSICAL"))
        currentSection = "DEBT";
      else if (upper.includes("COMPULSORY ROLLING")) currentSection = "EQUITY";
      continue;
    }

    if (!mkt && !security) continue;

    const prevClose = num(cols[4]);
    const open = num(cols[5]);
    const high = num(cols[6]);
    const low = num(cols[7]);
    const close = num(cols[8]);
    const netTrdVal = num(cols[9]);
    const netTrdQty = num(cols[10]);
    const indSec = cols[11] ?? "";
    const corpInd = cols[12] ?? "";
    const trades = num(cols[13]);
    const high52w = num(cols[14]);
    const low52w = num(cols[15]);

    if (close <= 0 && open <= 0) continue;

    const isIndex = mkt === "Y" && indSec === "Y" && !symbol;
    let section: SecurityCategory = currentSection;
    if (isIndex) {
      section = "INDEX";
    } else if (series === "SM" || series === "ST") {
      section = "SME";
    } else if (
      series === "GB" ||
      series === "GS" ||
      /^N[0-9A-Z]$/.test(series) ||
      /^U[0-9A-Z]$/.test(series)
    ) {
      section = "DEBT";
    } else if (series === "BE" || series === "BZ") {
      section = "T2T";
    }

    records.push(
      makeRecord({
        symbol: isIndex ? security : symbol,
        series: isIndex ? "IDX" : series,
        security,
        mkt,
        isIndex,
        section,
        prevClose,
        open,
        high,
        low,
        close,
        netTrdVal,
        netTrdQty,
        trades,
        high52w,
        low52w,
        corpInd,
      })
    );
  }
  return records;
}

function parsePrCsvFallback(content: string): SecurityRecord[] {
  const lines = splitLines(content);
  const records: SecurityRecord[] = [];
  let currentSection: SecurityCategory = "INDEX";

  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || !raw.trim()) continue;
    const cols = parseCsvLine(raw);
    if (cols.length < 10) continue;
    const mkt = cols[0] ?? "";
    const security = cols[1] ?? "";
    if (!mkt && security) {
      const upper = security.toUpperCase();
      if (upper.includes("NIFTY 50")) currentSection = "NIFTY_50";
      else if (upper.includes("NIFTY NEXT 50")) currentSection = "NIFTY_NEXT_50";
      else if (upper.includes("TRADE FOR TRADE")) currentSection = "T2T";
      else if (upper.includes("EXCHANGE TRADED")) currentSection = "ETF";
      else if (upper.includes("OTHER SECURITIES")) currentSection = "DEBT";
      else if (upper.includes("COMPULSORY ROLLING")) currentSection = "EQUITY";
      continue;
    }
    if (!mkt) continue;
    const prevClose = num(cols[2]);
    const open = num(cols[3]);
    const high = num(cols[4]);
    const low = num(cols[5]);
    const close = num(cols[6]);
    const netTrdVal = num(cols[7]);
    const netTrdQty = num(cols[8]);
    const indSec = cols[9] ?? "";
    const corpInd = cols[10] ?? "";
    const trades = num(cols[11]);
    const high52w = num(cols[12]);
    const low52w = num(cols[13]);
    if (close <= 0 && open <= 0) continue;
    const isIndex = mkt === "Y" && indSec === "Y";
    records.push(
      makeRecord({
        symbol: security,
        series: isIndex ? "IDX" : "EQ",
        security,
        mkt,
        isIndex,
        section: isIndex ? "INDEX" : currentSection,
        prevClose,
        open,
        high,
        low,
        close,
        netTrdVal,
        netTrdQty,
        trades,
        high52w,
        low52w,
        corpInd,
      })
    );
  }
  return records;
}

function parseMcapCsv(
  content: string
): Map<
  string,
  { mcapCr: number; faceValue: number; issueSize: number; category: string }
> {
  const map = new Map<
    string,
    { mcapCr: number; faceValue: number; issueSize: number; category: string }
  >();
  const lines = splitLines(content);
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 10) continue;
    const symbol = cols[1];
    const series = cols[2];
    const category = cols[4];
    const faceValue = num(cols[6]);
    const issueSize = num(cols[7]);
    const mcapRs = num(cols[9]);
    if (!symbol || mcapRs <= 0) continue;
    const key = `${symbol}::${series}`;
    const entry = {
      mcapCr: mcapRs / 1e7,
      faceValue,
      issueSize,
      category,
    };
    map.set(key, entry);
    if (!map.has(symbol)) map.set(symbol, entry);
  }
  return map;
}

function parseGlCsv(content: string): GainerLoserRow[] {
  const lines = splitLines(content);
  const rows: GainerLoserRow[] = [];
  let group: GainerLoserRow["group"] = "Nifty 50";

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 2) continue;
    const type = cols[0];
    const security = cols[1];
    if (!type && security) {
      const upper = security.toUpperCase();
      if (upper.includes("NIFTY NEXT 50")) group = "Nifty Next 50";
      else if (upper.includes("NIFTY 50")) group = "Nifty 50";
      else if (upper.includes("OTHER")) group = "Other";
      continue;
    }
    if (type !== "G" && type !== "L") continue;
    rows.push({
      group,
      type,
      security,
      close: num(cols[2]),
      prevClose: num(cols[3]),
      pctChange: num(cols[4]),
    });
  }
  return rows;
}

function parseHlCsv(content: string): HighLowRow[] {
  const lines = splitLines(content);
  const rows: HighLowRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 4 || !cols[0]) continue;
    const status = cols[3] === "L" ? "L" : "H";
    rows.push({
      security: cols[0],
      newPrice: num(cols[1]),
      prevPrice: num(cols[2]),
      status,
    });
  }
  return rows;
}

function parseBhCsv(content: string): PriceBandRow[] {
  const lines = splitLines(content);
  const rows: PriceBandRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 4 || !cols[0]) continue;
    rows.push({
      symbol: cols[0],
      series: cols[1],
      security: cols[2],
      status: cols[3] === "L" ? "L" : "H",
    });
  }
  return rows;
}

function parseTtCsv(content: string): TopTradedRow[] {
  const lines = splitLines(content);
  const rows: TopTradedRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 5 || !cols[0]) continue;
    const prevClose = num(cols[1]);
    const close = num(cols[2]);
    const qty = num(cols[3]);
    const value = num(cols[4]);
    const pctChange = prevClose > 0 ? ((close - prevClose) / prevClose) * 100 : 0;
    rows.push({
      security: cols[0],
      prevClose,
      close,
      qty,
      value,
      pctChange,
    });
  }
  return rows;
}

interface SecBhavdataRow {
  symbol: string;
  series: string;
  date1: string;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  close: number;
  avgPrice: number;
  netTrdQty: number;
  netTrdVal: number;
  trades: number;
  deliveryQty: number | null;
  deliveryPct: number | null;
}

function parseSecBhavdataCsv(content: string): {
  rows: SecBhavdataRow[];
  byKey: Map<string, SecBhavdataRow>;
  detectedDate: { iso: string; display: string } | null;
} {
  const lines = splitLines(content);
  const rows: SecBhavdataRow[] = [];
  const byKey = new Map<string, SecBhavdataRow>();
  let detectedDate: { iso: string; display: string } | null = null;

  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || !raw.trim()) continue;
    const cols = parseCsvLine(raw);
    if (cols.length < 13) continue;
    const symbol = (cols[0] ?? "").trim();
    const series = (cols[1] ?? "").trim() || "EQ";
    if (!symbol) continue;

    const date1 = (cols[2] ?? "").trim();
    if (!detectedDate && date1) {
      const m = date1.match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
      if (m) {
        const [, dd, monStr, yyyy] = m;
        const mIdx = MONTHS.findIndex(
          (x) => x.toUpperCase() === monStr.toUpperCase()
        );
        if (mIdx >= 0) {
          const mm = String(mIdx + 1).padStart(2, "0");
          detectedDate = {
            iso: `${yyyy}-${mm}-${dd}`,
            display: `${dd} ${MONTHS[mIdx]} ${yyyy}`,
          };
        }
      }
    }

    const prevClose = num(cols[3]);
    const open = num(cols[4]);
    const high = num(cols[5]);
    const low = num(cols[6]);
    const close = num(cols[8]) || num(cols[7]);
    const avgPrice = num(cols[9]);
    const netTrdQty = num(cols[10]);
    const turnoverLacs = num(cols[11]);
    const trades = num(cols[12]);
    const deliveryQty = nullableNum(cols[13]);
    const deliveryPct = nullableNum(cols[14]);

    if (close <= 0 && open <= 0) continue;

    const row: SecBhavdataRow = {
      symbol,
      series,
      date1,
      prevClose,
      open,
      high,
      low,
      close,
      avgPrice,
      netTrdQty,
      netTrdVal: turnoverLacs * 100_000,
      trades,
      deliveryQty,
      deliveryPct,
    };
    rows.push(row);
    byKey.set(`${symbol.toUpperCase()}::${series.toUpperCase()}`, row);
    if (!byKey.has(symbol.toUpperCase())) {
      byKey.set(symbol.toUpperCase(), row);
    }
  }

  return { rows, byKey, detectedDate };
}

function classifySeriesSection(series: string): SecurityCategory {
  if (series === "SM" || series === "ST") return "SME";
  if (
    series === "GB" ||
    series === "GS" ||
    /^N[0-9A-Z]$/.test(series) ||
    /^U[0-9A-Z]$/.test(series)
  ) {
    return "DEBT";
  }
  if (series === "BE" || series === "BZ") return "T2T";
  return "EQUITY";
}

function parseEtfCsv(content: string): EtfRow[] {
  const lines = splitLines(content);
  const rows: EtfRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 14 || !cols[2]) continue;
    rows.push({
      series: cols[1],
      symbol: cols[2],
      security: cols[3],
      prevClose: num(cols[4]),
      open: num(cols[5]),
      high: num(cols[6]),
      low: num(cols[7]),
      close: num(cols[8]),
      netTrdVal: num(cols[9]),
      netTrdQty: num(cols[10]),
      trades: num(cols[11]),
      high52w: num(cols[12]),
      low52w: num(cols[13]),
      underlying: cols[14] ?? "",
    });
  }
  return rows;
}

function parseSmeCsv(content: string): SmeRow[] {
  const lines = splitLines(content);
  const rows: SmeRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 14 || !cols[2]) continue;
    rows.push({
      series: cols[1],
      symbol: cols[2],
      security: cols[3],
      prevClose: num(cols[4]),
      open: num(cols[5]),
      high: num(cols[6]),
      low: num(cols[7]),
      close: num(cols[8]),
      netTrdVal: num(cols[9]),
      netTrdQty: num(cols[10]),
      high52w: num(cols[12]),
      low52w: num(cols[13]),
    });
  }
  return rows;
}

function parseCorpBondCsv(content: string): CorpBondRow[] {
  const lines = splitLines(content);
  const rows: CorpBondRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 14 || !cols[2]) continue;
    rows.push({
      series: cols[1],
      symbol: cols[2],
      security: cols[3],
      prevClose: num(cols[4]),
      open: num(cols[5]),
      high: num(cols[6]),
      low: num(cols[7]),
      close: num(cols[8]),
      netTrdVal: num(cols[9]),
      netTrdQty: num(cols[10]),
      trades: num(cols[12]),
      high52w: num(cols[13]),
      low52w: num(cols[14]),
    });
  }
  return rows;
}

export function parseBhavcopyBundle(
  files: RawBhavcopyFile[],
  folderLabel = "NSE Bhavcopy"
): BhavcopySession {
  const byName = new Map<string, RawBhavcopyFile>();
  for (const f of files) {
    const base = f.name.split("/").pop()?.toLowerCase() ?? f.name.toLowerCase();
    byName.set(base, f);
  }

  const findFile = (prefix: string, ext: string) => {
    for (const [base, file] of byName.entries()) {
      if (base.startsWith(prefix) && base.endsWith(ext)) return file;
    }
    return null;
  };

  const pdFile = findFile("pd", ".csv");
  const prFile = findFile("pr", ".csv");
  const secBhavdataFile = findFile("sec_bhavdata_full", ".csv");
  const mcapFile = findFile("mcap", ".csv");
  const glFile = findFile("gl", ".csv");
  const hlFile = findFile("hl", ".csv");
  const bhFile = findFile("bh", ".csv");
  const ttFile = findFile("tt", ".csv");
  const etfFile = findFile("etf", ".csv");
  const smeFile = findFile("sme", ".csv");
  const corpbondFile = findFile("corpbond", ".csv");

  const secBhavdata = secBhavdataFile
    ? parseSecBhavdataCsv(secBhavdataFile.content)
    : null;

  let securities: SecurityRecord[] = [];
  if (pdFile) {
    securities = parsePdCsv(pdFile.content);
  } else if (prFile) {
    securities = parsePrCsvFallback(prFile.content);
  } else if (secBhavdata && secBhavdata.rows.length > 0) {
    securities = secBhavdata.rows.map((r) => {
      const rec = makeRecord({
        symbol: r.symbol,
        series: r.series,
        security: r.symbol,
        mkt: "N",
        isIndex: false,
        section: classifySeriesSection(r.series),
        prevClose: r.prevClose,
        open: r.open,
        high: r.high,
        low: r.low,
        close: r.close,
        netTrdVal: r.netTrdVal,
        netTrdQty: r.netTrdQty,
        trades: r.trades,
        high52w: 0,
        low52w: 0,
        corpInd: "",
      });
      rec.deliveryQty = r.deliveryQty;
      rec.deliveryPct = r.deliveryPct;
      if (r.avgPrice > 0) rec.vwap = r.avgPrice;
      return rec;
    });
  } else if (etfFile) {
    // Allow standalone ETF/SME file upload
    const etfRows = parseEtfCsv(etfFile.content);
    securities = etfRows.map((r) =>
      makeRecord({
        ...r,
        mkt: "N",
        isIndex: false,
        section: "ETF",
        corpInd: "",
      })
    );
  } else if (smeFile) {
    const smeRows = parseSmeCsv(smeFile.content);
    securities = smeRows.map((r) =>
      makeRecord({
        ...r,
        mkt: "N",
        isIndex: false,
        section: "SME",
        trades: 0,
        corpInd: "",
      })
    );
  }

  if (securities.length === 0) {
    throw new Error(
      "No recognizable NSE Bhavcopy market data found (expected pd*.csv, pr*.csv, sec_bhavdata_full*.csv, etf*.csv, or sme*.csv)."
    );
  }

  const mcapMap = mcapFile ? parseMcapCsv(mcapFile.content) : new Map();
  const gainersLosers = glFile ? parseGlCsv(glFile.content) : [];
  const highLow = hlFile ? parseHlCsv(hlFile.content) : [];
  const priceBands = bhFile ? parseBhCsv(bhFile.content) : [];
  const topTraded = ttFile ? parseTtCsv(ttFile.content) : [];
  const etfs = etfFile ? parseEtfCsv(etfFile.content) : [];
  const sme = smeFile ? parseSmeCsv(smeFile.content) : [];
  const corpBonds = corpbondFile ? parseCorpBondCsv(corpbondFile.content) : [];

  // Enrich securities with joined lookups
  const bhMap = new Map<string, "H" | "L">();
  for (const row of priceBands) {
    bhMap.set(`${row.symbol}::${row.series}`, row.status);
  }

  const hlMap = new Map<string, "H" | "L">();
  for (const row of highLow) {
    hlMap.set(normalizeSecurityKey(row.security), row.status);
  }

  const etfMap = new Map<string, string>();
  for (const row of etfs) {
    etfMap.set(`${row.symbol}::${row.series}`, row.underlying);
  }

  for (const sec of securities) {
    const mcap = mcapMap.get(sec.id) ?? mcapMap.get(sec.symbol);
    if (mcap) {
      sec.mcapCr = mcap.mcapCr;
      sec.faceValue = mcap.faceValue;
      sec.issueSize = mcap.issueSize;
      sec.listingCategory = mcap.category;
    }
    sec.priceBandHit = bhMap.get(sec.id) ?? null;
    sec.new52wStatus = hlMap.get(normalizeSecurityKey(sec.security)) ?? null;
    sec.underlying = etfMap.get(sec.id) ?? null;
    if (secBhavdata && !sec.isIndex) {
      const deliv =
        secBhavdata.byKey.get(sec.id.toUpperCase()) ??
        secBhavdata.byKey.get(sec.symbol.toUpperCase());
      if (deliv) {
        sec.deliveryQty = deliv.deliveryQty;
        sec.deliveryPct = deliv.deliveryPct;
      }
    }
  }

  const detected =
    detectDateFromFilename(files.map((f) => f.name)) ??
    secBhavdata?.detectedDate ??
    (mcapFile ? detectDateFromMcap(mcapFile.content) : null) ?? {
      iso: new Date().toISOString().slice(0, 10),
      display: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
    };

  const equities = securities.filter((s) => !s.isIndex);
  const indices = securities.filter((s) => s.isIndex);
  let advances = 0;
  let declines = 0;
  let unchanged = 0;
  let totalTurnoverRs = 0;
  let totalVolume = 0;
  let totalTrades = 0;

  for (const eq of equities) {
    if (eq.change > 0.0001) advances++;
    else if (eq.change < -0.0001) declines++;
    else unchanged++;
    totalTurnoverRs += eq.netTrdVal;
    totalVolume += eq.netTrdQty;
    totalTrades += eq.trades;
  }

  const nifty50 = indices.find(
    (i) => i.security.trim().toUpperCase() === "NIFTY 50"
  );
  const vix = indices.find(
    (i) => i.security.trim().toUpperCase() === "INDIA VIX"
  );

  return {
    tradeDate: detected.iso,
    displayDate: detected.display,
    folderLabel,
    fileNames: files.map((f) => f.name.split("/").pop() ?? f.name).sort(),
    securities,
    gainersLosers,
    highLow,
    priceBands,
    topTraded,
    etfs,
    sme,
    corpBonds,
    summary: {
      totalSecurities: securities.length,
      totalEquities: equities.length,
      totalIndices: indices.length,
      advances,
      declines,
      unchanged,
      totalTurnoverCr: totalTurnoverRs / 1e7,
      totalVolume,
      totalTrades,
      nifty50Close: nifty50?.close ?? null,
      nifty50ChgPct: nifty50?.changePct ?? null,
      indiaVix: vix?.close ?? null,
      indiaVixChgPct: vix?.changePct ?? null,
      new52wHighs: highLow.filter((x) => x.status === "H").length,
      new52wLows: highLow.filter((x) => x.status === "L").length,
      upperBands: priceBands.filter((x) => x.status === "H").length,
      lowerBands: priceBands.filter((x) => x.status === "L").length,
    },
  };
}
