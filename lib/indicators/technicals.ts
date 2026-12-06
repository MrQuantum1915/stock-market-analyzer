import type { OhlcBar, SecurityRecord } from "../bhavcopy/types";

export interface IndicatorPoint {
  time: string;
  value: number;
}

export interface MacdPoint {
  time: string;
  macd: number;
  signal: number | null;
  histogram: number | null;
}

export interface BollingerResult {
  upper: IndicatorPoint[];
  middle: IndicatorPoint[];
  lower: IndicatorPoint[];
}

export function computeSMA(bars: OhlcBar[], period: number): IndicatorPoint[] {
  if (bars.length < period || period <= 0) return [];
  const out: IndicatorPoint[] = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i >= period - 1) {
      out.push({ time: bars[i].time, value: Number((sum / period).toFixed(4)) });
    }
  }
  return out;
}

export function computeEMA(bars: OhlcBar[], period: number): IndicatorPoint[] {
  if (bars.length < period || period <= 0) return [];
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += bars[i].close;
  let ema = sum / period;
  const out: IndicatorPoint[] = [
    { time: bars[period - 1].time, value: Number(ema.toFixed(4)) },
  ];
  for (let i = period; i < bars.length; i++) {
    ema = bars[i].close * k + ema * (1 - k);
    out.push({ time: bars[i].time, value: Number(ema.toFixed(4)) });
  }
  return out;
}

export function computeBollingerBands(
  bars: OhlcBar[],
  period = 20,
  stdMult = 2
): BollingerResult {
  if (bars.length < period) return { upper: [], middle: [], lower: [] };
  const upper: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];

  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += bars[j].close;
    const mean = sum / period;
    let sqDiff = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = bars[j].close - mean;
      sqDiff += diff * diff;
    }
    const std = Math.sqrt(sqDiff / period);
    const time = bars[i].time;
    middle.push({ time, value: Number(mean.toFixed(4)) });
    upper.push({ time, value: Number((mean + stdMult * std).toFixed(4)) });
    lower.push({ time, value: Number((mean - stdMult * std).toFixed(4)) });
  }
  return { upper, middle, lower };
}

export function computeDailyVWAP(bars: OhlcBar[]): IndicatorPoint[] {
  const out: IndicatorPoint[] = [];
  for (const bar of bars) {
    if (bar.value && bar.value > 0 && bar.volume > 0) {
      out.push({
        time: bar.time,
        value: Number((bar.value / bar.volume).toFixed(4)),
      });
    } else if (bar.high > 0 && bar.low > 0) {
      out.push({
        time: bar.time,
        value: Number(((bar.high + bar.low + bar.close) / 3).toFixed(4)),
      });
    }
  }
  return out;
}

export function computeRSI(bars: OhlcBar[], period = 14): IndicatorPoint[] {
  if (bars.length <= period) return [];
  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const out: IndicatorPoint[] = [];

  const toRsi = (g: number, l: number) => {
    if (l === 0) return 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  out.push({
    time: bars[period].time,
    value: Number(toRsi(avgGain, avgLoss).toFixed(2)),
  });

  for (let i = period + 1; i < bars.length; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out.push({
      time: bars[i].time,
      value: Number(toRsi(avgGain, avgLoss).toFixed(2)),
    });
  }
  return out;
}

export function computeMACD(
  bars: OhlcBar[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): MacdPoint[] {
  if (bars.length < slow) return [];
  const fastEma = computeEMA(bars, fast);
  const slowEma = computeEMA(bars, slow);
  const fastByTime = new Map(fastEma.map((p) => [p.time, p.value]));

  const macdLine: IndicatorPoint[] = [];
  for (const sp of slowEma) {
    const fp = fastByTime.get(sp.time);
    if (fp !== undefined) {
      macdLine.push({
        time: sp.time,
        value: Number((fp - sp.value).toFixed(4)),
      });
    }
  }

  if (macdLine.length === 0) return [];
  const k = 2 / (signalPeriod + 1);
  const out: MacdPoint[] = [];
  let signalEma = 0;

  for (let i = 0; i < macdLine.length; i++) {
    const m = macdLine[i].value;
    if (i < signalPeriod - 1) {
      out.push({ time: macdLine[i].time, macd: m, signal: null, histogram: null });
    } else if (i === signalPeriod - 1) {
      let sum = 0;
      for (let j = 0; j < signalPeriod; j++) sum += macdLine[j].value;
      signalEma = sum / signalPeriod;
      out.push({
        time: macdLine[i].time,
        macd: m,
        signal: Number(signalEma.toFixed(4)),
        histogram: Number((m - signalEma).toFixed(4)),
      });
    } else {
      signalEma = m * k + signalEma * (1 - k);
      out.push({
        time: macdLine[i].time,
        macd: m,
        signal: Number(signalEma.toFixed(4)),
        histogram: Number((m - signalEma).toFixed(4)),
      });
    }
  }
  return out;
}

export function computeATR(bars: OhlcBar[], period = 14): IndicatorPoint[] {
  if (bars.length === 0) return [];
  const trs: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const prevC = i > 0 ? bars[i - 1].close : b.prevClose ?? b.open;
    const tr = Math.max(
      b.high - b.low,
      Math.abs(b.high - prevC),
      Math.abs(b.low - prevC)
    );
    trs.push(tr);
  }

  if (bars.length < period) {
    // Return True Range values if fewer bars than period
    return bars.map((b, idx) => ({
      time: b.time,
      value: Number(trs[idx].toFixed(4)),
    }));
  }

  let sum = 0;
  for (let i = 0; i < period; i++) sum += trs[i];
  let atr = sum / period;
  const out: IndicatorPoint[] = [
    { time: bars[period - 1].time, value: Number(atr.toFixed(4)) },
  ];

  for (let i = period; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out.push({ time: bars[i].time, value: Number(atr.toFixed(4)) });
  }
  return out;
}

export function computeOBV(bars: OhlcBar[]): IndicatorPoint[] {
  if (bars.length === 0) return [];
  let obv = 0;
  const out: IndicatorPoint[] = [{ time: bars[0].time, value: 0 }];
  for (let i = 1; i < bars.length; i++) {
    if (bars[i].close > bars[i - 1].close) obv += bars[i].volume;
    else if (bars[i].close < bars[i - 1].close) obv -= bars[i].volume;
    out.push({ time: bars[i].time, value: obv });
  }
  return out;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 1_000_000) / 1_000_000;
  };
}

function previousTradingDays(isoDate: string, count: number): string[] {
  const dates: string[] = [];
  const cur = new Date(`${isoDate}T00:00:00Z`);
  while (dates.length < count) {
    cur.setUTCDate(cur.getUTCDate() - 1);
    const day = cur.getUTCDay();
    if (day === 0 || day === 6) continue;
    dates.push(cur.toISOString().slice(0, 10));
  }
  return dates.reverse();
}

/**
 * Generates a deterministic simulated backfill strictly anchored to the
 * uploaded session's real Prev Close, OHLC, Volume, and 52-Week High/Low bounds
 * when only a single Bhavcopy date is loaded and the user enables preview mode.
 */
export function buildSimulatedHistory(
  record: SecurityRecord,
  tradeDate: string,
  days = 65
): OhlcBar[] {
  const pastDates = previousTradingDays(tradeDate, days - 1);
  const rand = createPrng(hashSeed(`${record.id}:${tradeDate}`));
  const anchorClose = record.prevClose > 0 ? record.prevClose : record.open;
  const volBase = record.netTrdQty > 0 ? record.netTrdQty : 100000;
  const dailyVol = Math.max(
    0.008,
    Math.min(0.035, record.intradayRangePct > 0 ? record.intradayRangePct / 100 : 0.018)
  );
  const minBound = record.low52w > 0 ? record.low52w * 0.98 : anchorClose * 0.65;
  const maxBound = record.high52w > 0 ? record.high52w * 1.02 : anchorClose * 1.35;

  // Walk backward from anchorClose so the day before tradeDate closes at anchorClose
  const closes: number[] = new Array(pastDates.length);
  let c = anchorClose;
  for (let i = pastDates.length - 1; i >= 0; i--) {
    closes[i] = c;
    const shock = (rand() - 0.495) * 2 * dailyVol;
    const nextPrev = c / (1 + shock);
    c = Math.max(minBound, Math.min(maxBound, nextPrev));
  }

  const bars: OhlcBar[] = [];
  for (let i = 0; i < pastDates.length; i++) {
    const close = Number(closes[i].toFixed(2));
    const prev = i > 0 ? closes[i - 1] : close * (1 + (rand() - 0.5) * 0.01);
    const gap = (rand() - 0.5) * dailyVol * 0.4;
    const open = Number((prev * (1 + gap)).toFixed(2));
    const wickUp = Math.abs(rand() * dailyVol * 0.7);
    const wickDn = Math.abs(rand() * dailyVol * 0.7);
    const high = Number((Math.max(open, close) * (1 + wickUp)).toFixed(2));
    const low = Number((Math.min(open, close) * (1 - wickDn)).toFixed(2));
    const volume = Math.round(volBase * (0.55 + rand() * 0.95));
    bars.push({
      time: pastDates[i],
      open,
      high,
      low,
      close,
      volume,
      value: volume * ((open + high + low + close) / 4),
      isSimulated: true,
    });
  }

  // Final bar is the exact authentic uploaded session
  bars.push({
    time: tradeDate,
    open: record.open,
    high: record.high,
    low: record.low,
    close: record.close,
    volume: record.netTrdQty,
    value: record.netTrdVal,
    prevClose: record.prevClose,
    isSimulated: false,
  });

  return bars;
}
