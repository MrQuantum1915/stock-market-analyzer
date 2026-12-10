import type { OhlcBar } from "../bhavcopy/types";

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
  if (bars.length < period || period <= 0 || stdMult <= 0)
    return { upper: [], middle: [], lower: [] };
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
    if (bar.isIndex) continue;
    if (bar.vwap && bar.vwap > 0) {
      out.push({
        time: bar.time,
        value: Number(bar.vwap.toFixed(4)),
      });
    } else if (bar.value && bar.value > 0 && bar.volume > 0) {
      const ratio = bar.value / bar.volume;
      if (bar.low > 0 && bar.high > 0 && ratio >= bar.low * 0.5 && ratio <= bar.high * 2) {
        out.push({
          time: bar.time,
          value: Number(ratio.toFixed(4)),
        });
      }
    }
  }
  return out;
}

export function computeRSI(bars: OhlcBar[], period = 14): IndicatorPoint[] {
  if (bars.length <= period || period <= 0) return [];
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
  if (bars.length < slow || fast <= 0 || slow <= fast || signalPeriod <= 0) return [];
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
  if (bars.length < period || period <= 0) return [];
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
  if (bars.length < 2) return [];
  let obv = 0;
  const out: IndicatorPoint[] = [{ time: bars[0].time, value: 0 }];
  for (let i = 1; i < bars.length; i++) {
    if (bars[i].close > bars[i - 1].close) obv += bars[i].volume;
    else if (bars[i].close < bars[i - 1].close) obv -= bars[i].volume;
    out.push({ time: bars[i].time, value: obv });
  }
  return out;
}

export function computeROC(bars: OhlcBar[], period = 12): IndicatorPoint[] {
  if (bars.length <= period || period <= 0) return [];
  const out: IndicatorPoint[] = [];
  for (let i = period; i < bars.length; i++) {
    const prev = bars[i - period].close;
    const pct = prev > 0 ? ((bars[i].close - prev) / prev) * 100 : 0;
    out.push({ time: bars[i].time, value: Number(pct.toFixed(2)) });
  }
  return out;
}
