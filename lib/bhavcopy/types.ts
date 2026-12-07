export type SecurityCategory =
  | "INDEX"
  | "NIFTY_50"
  | "NIFTY_NEXT_50"
  | "EQUITY"
  | "T2T"
  | "ETF"
  | "SME"
  | "DEBT"
  | "OTHER";

export type CandlePattern =
  | "Bullish Marubozu"
  | "Bearish Marubozu"
  | "Hammer"
  | "Inverted Hammer"
  | "Shooting Star"
  | "Hanging Man"
  | "Doji"
  | "Bullish"
  | "Bearish"
  | "Flat";

export interface SecurityRecord {
  id: string;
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
  // Derived session analytics
  change: number;
  changePct: number;
  vwap: number | null;
  vwapSpreadPct: number | null;
  intradayRangePct: number;
  ibs: number | null;
  pos52w: number | null;
  dist52wHighPct: number | null;
  avgTradeValue: number | null;
  candlePattern: CandlePattern;
  // Joined from companion PR files
  mcapCr: number | null;
  faceValue: number | null;
  issueSize: number | null;
  listingCategory: string | null;
  priceBandHit: "H" | "L" | null;
  new52wStatus: "H" | "L" | null;
  underlying: string | null;
}

export interface GainerLoserRow {
  group: "Nifty 50" | "Nifty Next 50" | "Other";
  type: "G" | "L";
  security: string;
  close: number;
  prevClose: number;
  pctChange: number;
}

export interface HighLowRow {
  security: string;
  newPrice: number;
  prevPrice: number;
  status: "H" | "L";
}

export interface PriceBandRow {
  symbol: string;
  series: string;
  security: string;
  status: "H" | "L";
}

export interface TopTradedRow {
  security: string;
  prevClose: number;
  close: number;
  qty: number;
  value: number;
  pctChange: number;
}

export interface CorpActionRow {
  series: string;
  symbol: string;
  security: string;
  recordDate: string;
  exDate: string;
  purpose: string;
}

export interface AnnouncementRow {
  company: string;
  symbol: string;
  subject: string;
  details: string;
}

export interface BoardMeetingRow {
  company: string;
  symbol: string;
  date: string;
  purpose: string;
}

export interface EtfRow {
  symbol: string;
  series: string;
  security: string;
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
  underlying: string;
}

export interface SmeRow {
  symbol: string;
  series: string;
  security: string;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  close: number;
  netTrdVal: number;
  netTrdQty: number;
  high52w: number;
  low52w: number;
}

export interface CorpBondRow {
  symbol: string;
  series: string;
  security: string;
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
}

export interface SessionSummary {
  totalSecurities: number;
  totalEquities: number;
  totalIndices: number;
  advances: number;
  declines: number;
  unchanged: number;
  totalTurnoverCr: number;
  totalVolume: number;
  totalTrades: number;
  nifty50Close: number | null;
  nifty50ChgPct: number | null;
  indiaVix: number | null;
  indiaVixChgPct: number | null;
  new52wHighs: number;
  new52wLows: number;
  upperBands: number;
  lowerBands: number;
}

export interface BhavcopySession {
  tradeDate: string; // YYYY-MM-DD
  displayDate: string; // e.g. 04 Dec 2026
  folderLabel: string;
  fileNames: string[];
  securities: SecurityRecord[];
  gainersLosers: GainerLoserRow[];
  highLow: HighLowRow[];
  priceBands: PriceBandRow[];
  topTraded: TopTradedRow[];
  corpActions: CorpActionRow[];
  announcements: AnnouncementRow[];
  boardMeetings: BoardMeetingRow[];
  etfs: EtfRow[];
  sme: SmeRow[];
  corpBonds: CorpBondRow[];
  summary: SessionSummary;
}

export interface OhlcBar {
  time: string; // YYYY-MM-DD
  label?: string; // Optional display label (e.g. "Dec 2026" or "2026")
  sessionCount?: number; // Number of trading sessions aggregated into this bar
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value?: number;
  prevClose?: number;
  vwap?: number | null;
  isIndex?: boolean;
}
