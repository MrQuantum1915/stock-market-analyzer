import {
  computeATR,
  computeBollingerBands,
  computeDailyVWAP,
  computeEMA,
  computeMACD,
  computeOBV,
  computeROC,
  computeRSI,
  computeSMA,
} from "./technicals";
import type {
  IndicatorColorPair,
  IndicatorDefinition,
  IndicatorParamSpec,
  IndicatorParamValues,
} from "./types";

/**
 * Helper to define a built-in or custom indicator module cleanly.
 * Add new indicators to BUILTIN_INDICATORS (or a separate file imported here)
 * and the chart, dropdown menus, insufficient-data warnings, and Indicator Guide
 * pick them up automatically.
 */
export function defineIndicator(def: IndicatorDefinition): IndicatorDefinition {
  return def;
}

export function clampIndicatorParamValue(
  spec: IndicatorParamSpec,
  raw: number
): number {
  if (!Number.isFinite(raw)) return spec.defaultValue;
  const step = spec.step ?? 1;
  const clamped = Math.max(spec.min, Math.min(spec.max, raw));
  const snapped =
    Math.round((clamped - spec.min) / step) * step + spec.min;
  return Number(Math.max(spec.min, Math.min(spec.max, snapped)).toFixed(4));
}

export function resolveIndicatorParams(
  ind: IndicatorDefinition,
  overrides?: IndicatorParamValues
): IndicatorParamValues {
  if (!ind.params || ind.params.length === 0) return {};
  const resolved: IndicatorParamValues = {};
  for (const spec of ind.params) {
    const raw = overrides?.[spec.key];
    resolved[spec.key] =
      typeof raw === "number"
        ? clampIndicatorParamValue(spec, raw)
        : spec.defaultValue;
  }
  return ind.validateParams ? ind.validateParams(resolved) : resolved;
}

export function areIndicatorParamsModified(
  ind: IndicatorDefinition,
  resolved: IndicatorParamValues
): boolean {
  if (!ind.params || ind.params.length === 0) return false;
  return ind.params.some((spec) => resolved[spec.key] !== spec.defaultValue);
}

export function getIndicatorName(
  ind: IndicatorDefinition,
  params: IndicatorParamValues
): string {
  return ind.getName ? ind.getName(params) : ind.name;
}

export function getIndicatorShortName(
  ind: IndicatorDefinition,
  params: IndicatorParamValues
): string {
  return ind.getShortName ? ind.getShortName(params) : ind.shortName;
}

export function getIndicatorMinBars(
  ind: IndicatorDefinition,
  params: IndicatorParamValues
): number {
  return ind.getMinBars ? ind.getMinBars(params) : ind.minBars;
}

export function getIndicatorFormula(
  ind: IndicatorDefinition,
  params: IndicatorParamValues
): string {
  return ind.getFormula ? ind.getFormula(params) : ind.formula;
}

export function getIndicatorColorPair(
  ind: IndicatorDefinition,
  colorIndex = 0
): IndicatorColorPair | undefined {
  if (ind.palette && ind.palette.length > 0) {
    return ind.palette[((colorIndex % ind.palette.length) + ind.palette.length) % ind.palette.length];
  }
  if (ind.swatchLight && ind.swatchDark) {
    return { light: ind.swatchLight, dark: ind.swatchDark };
  }
  return undefined;
}

export function getIndicatorSwatch(
  ind: IndicatorDefinition,
  isDark: boolean,
  colorIndex = 0
): string | undefined {
  const pair = getIndicatorColorPair(ind, colorIndex);
  return pair ? (isDark ? pair.dark : pair.light) : undefined;
}

export function getNextOverlaySequenceParams(
  ind: IndicatorDefinition,
  activeParamsList: IndicatorParamValues[]
): IndicatorParamValues {
  if (ind.defaultSequence && ind.defaultSequence.length > 0) {
    const unusedSeq = ind.defaultSequence.find((seq) => {
      const resolvedSeq = resolveIndicatorParams(ind, seq);
      return !activeParamsList.some((active) =>
        Object.keys(resolvedSeq).every((k) => active[k] === resolvedSeq[k])
      );
    });
    if (unusedSeq) {
      return resolveIndicatorParams(ind, unusedSeq);
    }
  }
  return resolveIndicatorParams(ind);
}

const SMA_PALETTE: IndicatorColorPair[] = [
  { light: "#2563eb", dark: "#60a5fa" },
  { light: "#9333ea", dark: "#c084fc" },
  { light: "#0d9488", dark: "#2dd4bf" },
  { light: "#4f46e5", dark: "#818cf8" },
];

const EMA_PALETTE: IndicatorColorPair[] = [
  { light: "#ea580c", dark: "#fb923c" },
  { light: "#db2777", dark: "#f472b6" },
  { light: "#0891b2", dark: "#22d3ee" },
  { light: "#65a30d", dark: "#a3e635" },
];

export const BUILTIN_INDICATORS: IndicatorDefinition[] = [
  defineIndicator({
    id: "sma",
    name: "SMA",
    shortName: "SMA",
    placement: "overlay",
    category: "Trend",
    minBars: 20,
    swatchLight: SMA_PALETTE[0].light,
    swatchDark: SMA_PALETTE[0].dark,
    palette: SMA_PALETTE,
    allowMultiple: true,
    maxInstances: 4,
    defaultEnabled: true,
    defaultSequence: [
      { period: 20 },
      { period: 50 },
      { period: 100 },
      { period: 200 },
    ],
    params: [
      {
        key: "period",
        label: "Period",
        shortLabel: "Len",
        defaultValue: 20,
        min: 2,
        max: 250,
        step: 1,
        unit: "bars",
      },
    ],
    presets: [
      { label: "10", values: { period: 10 } },
      { label: "20", values: { period: 20 } },
      { label: "50", values: { period: 50 } },
      { label: "200", values: { period: 200 } },
    ],
    getName: (p) => `SMA (${p.period})`,
    getShortName: (p) => `SMA${p.period}`,
    getMinBars: (p) => p.period,
    getFormula: (p) => `Sum(Close, ${p.period}) / ${p.period}`,
    summary:
      "Simple Moving Average of closing prices over a configurable lookback window. Add multiple instances (e.g., 20 + 50) to spot trend crossovers.",
    howToRead:
      "Price holding above the SMA signals an active trend; faster SMAs crossing above slower SMAs confirm bullish momentum shifts.",
    formula: "Sum(Close, N) / N",
    compute: (bars, _isDark, params, ctx) => {
      const color = ctx?.color ?? SMA_PALETTE[0];
      return [
        {
          id: ctx?.seriesId ?? "sma",
          label: `SMA${params.period}`,
          kind: "line",
          colorLight: color.light,
          colorDark: color.dark,
          lineWidth: 2,
          data: computeSMA(bars, params.period),
        },
      ];
    },
  }),

  defineIndicator({
    id: "ema",
    name: "EMA",
    shortName: "EMA",
    placement: "overlay",
    category: "Trend",
    minBars: 9,
    swatchLight: EMA_PALETTE[0].light,
    swatchDark: EMA_PALETTE[0].dark,
    palette: EMA_PALETTE,
    allowMultiple: true,
    maxInstances: 4,
    defaultSequence: [
      { period: 9 },
      { period: 21 },
      { period: 50 },
      { period: 200 },
    ],
    params: [
      {
        key: "period",
        label: "Period",
        shortLabel: "Len",
        defaultValue: 9,
        min: 2,
        max: 250,
        step: 1,
        unit: "bars",
      },
    ],
    presets: [
      { label: "9", values: { period: 9 } },
      { label: "21", values: { period: 21 } },
      { label: "50", values: { period: 50 } },
      { label: "200", values: { period: 200 } },
    ],
    getName: (p) => `EMA (${p.period})`,
    getShortName: (p) => `EMA${p.period}`,
    getMinBars: (p) => p.period,
    getFormula: (p) => `Close * k + PrevEMA * (1 - k), k = 2 / (${p.period} + 1)`,
    summary:
      "Exponential Moving Average giving higher weight to recent closes. Add multiple instances (e.g., 9 + 21) to track swing crossovers.",
    howToRead:
      "Responds faster than SMA. Fast EMA crossing above a slower EMA flags swing momentum; pullbacks often act as dynamic support.",
    formula: "Close * k + PrevEMA * (1 - k), k = 2 / (N + 1)",
    compute: (bars, _isDark, params, ctx) => {
      const color = ctx?.color ?? EMA_PALETTE[0];
      return [
        {
          id: ctx?.seriesId ?? "ema",
          label: `EMA${params.period}`,
          kind: "line",
          colorLight: color.light,
          colorDark: color.dark,
          lineWidth: 2,
          data: computeEMA(bars, params.period),
        },
      ];
    },
  }),

  defineIndicator({
    id: "bb",
    name: "Bollinger Bands (20, 2)",
    shortName: "BB",
    placement: "overlay",
    category: "Volatility",
    minBars: 20,
    swatchLight: "#64748b",
    swatchDark: "#9ca3af",
    params: [
      {
        key: "period",
        label: "Length",
        shortLabel: "Len",
        defaultValue: 20,
        min: 2,
        max: 200,
        step: 1,
        unit: "bars",
      },
      {
        key: "stdMult",
        label: "StdDev",
        shortLabel: "σ",
        defaultValue: 2,
        min: 0.5,
        max: 5,
        step: 0.5,
      },
    ],
    presets: [
      { label: "20, 2", values: { period: 20, stdMult: 2 } },
      { label: "20, 2.5", values: { period: 20, stdMult: 2.5 } },
      { label: "10, 1.5", values: { period: 10, stdMult: 1.5 } },
    ],
    getName: (p) => `Bollinger Bands (${p.period}, ${p.stdMult})`,
    getMinBars: (p) => p.period,
    getFormula: (p) =>
      `Middle = SMA(${p.period}); Upper/Lower = Middle ± ${p.stdMult} * StdDev(${p.period})`,
    summary:
      "A moving average framed by upper and lower bands placed a configurable number of standard deviations away.",
    howToRead:
      "Narrowing bands ('squeeze') often precede large breakouts. Touching the upper/lower band shows stretched short-term price.",
    formula: "Middle = SMA(N); Upper/Lower = Middle ± k * StdDev(N)",
    compute: (bars, _isDark, params) => {
      const bb = computeBollingerBands(bars, params.period, params.stdMult);
      return [
        {
          id: "bb-upper",
          label: "BB Upper",
          kind: "line",
          colorLight: "#64748b",
          colorDark: "#9ca3af",
          lineStyle: "dashed",
          lineWidth: 1,
          showInLegend: false,
          data: bb.upper,
        },
        {
          id: "bb-mid",
          label: "BB Mid",
          kind: "line",
          colorLight: "#94a3b8",
          colorDark: "#71717a",
          lineStyle: "dotted",
          lineWidth: 1,
          showInLegend: false,
          data: bb.middle,
        },
        {
          id: "bb-lower",
          label: "BB Lower",
          kind: "line",
          colorLight: "#64748b",
          colorDark: "#9ca3af",
          lineStyle: "dashed",
          lineWidth: 1,
          showInLegend: false,
          data: bb.lower,
        },
      ];
    },
  }),

  defineIndicator({
    id: "vwap",
    name: "Session VWAP",
    shortName: "VWAP",
    placement: "overlay",
    category: "Volume",
    minBars: 1,
    swatchLight: "#b45309",
    swatchDark: "#facc15",
    defaultEnabled: true,
    summary:
      "Daily Volume-Weighted Average Price computed directly from NSE Bhavcopy Net Traded Value divided by Net Traded Quantity.",
    howToRead:
      "Represents the true average price paid per share during the day. Closing above VWAP suggests buyers controlled the session.",
    formula: "NET_TRDVAL / NET_TRDQTY",
    compute: (bars) => [
      {
        id: "vwap",
        label: "VWAP",
        kind: "line",
        colorLight: "#b45309",
        colorDark: "#facc15",
        lineStyle: "dotted",
        lineWidth: 2,
        data: computeDailyVWAP(bars),
      },
    ],
  }),

  defineIndicator({
    id: "rsi",
    name: "RSI (14)",
    shortName: "RSI",
    placement: "oscillator",
    category: "Momentum",
    minBars: 15,
    swatchLight: "#2563eb",
    swatchDark: "#60a5fa",
    params: [
      {
        key: "period",
        label: "Length",
        shortLabel: "Len",
        defaultValue: 14,
        min: 2,
        max: 100,
        step: 1,
        unit: "bars",
      },
      {
        key: "overbought",
        label: "Overbought",
        shortLabel: "OB",
        defaultValue: 70,
        min: 50,
        max: 95,
        step: 1,
      },
      {
        key: "oversold",
        label: "Oversold",
        shortLabel: "OS",
        defaultValue: 30,
        min: 5,
        max: 50,
        step: 1,
      },
    ],
    presets: [
      { label: "7 (Fast)", values: { period: 7, overbought: 70, oversold: 30 } },
      { label: "14 (Std)", values: { period: 14, overbought: 70, oversold: 30 } },
      { label: "21 (Slow)", values: { period: 21, overbought: 70, oversold: 30 } },
    ],
    validateParams: (next) => {
      const ob = Math.max(51, Math.min(95, next.overbought ?? 70));
      const os = Math.max(5, Math.min(ob - 1, next.oversold ?? 30));
      return { ...next, overbought: ob, oversold: os };
    },
    getName: (p) => `RSI (${p.period})`,
    getShortName: (p) => `RSI(${p.period})`,
    getMinBars: (p) => p.period + 1,
    getFormula: (p) =>
      `100 - 100 / (1 + AvgGain(${p.period}) / AvgLoss(${p.period}))`,
    summary:
      "Relative Strength Index (0–100) comparing recent average gains against average losses using Wilder's smoothing.",
    howToRead:
      "Readings above Overbought signal stretched bullish momentum; below Oversold indicate oversold conditions. Crossing 50 reflects trend bias.",
    formula: "100 - 100 / (1 + AvgGain(N) / AvgLoss(N))",
    compute: (bars, _isDark, params) => [
      {
        id: "rsi",
        label: `RSI(${params.period})`,
        kind: "line",
        colorLight: "#2563eb",
        colorDark: "#60a5fa",
        lineWidth: 2,
        data: computeRSI(bars, params.period),
        referenceLines: [
          {
            price: params.overbought,
            title: String(params.overbought),
            tone: "bear",
          },
          {
            price: params.oversold,
            title: String(params.oversold),
            tone: "bull",
          },
        ],
      },
    ],
  }),

  defineIndicator({
    id: "macd",
    name: "MACD (12, 26, 9)",
    shortName: "MACD",
    placement: "oscillator",
    category: "Momentum",
    minBars: 26,
    swatchLight: "#2563eb",
    swatchDark: "#f4f4f5",
    params: [
      {
        key: "fast",
        label: "Fast EMA",
        shortLabel: "Fast",
        defaultValue: 12,
        min: 2,
        max: 100,
        step: 1,
      },
      {
        key: "slow",
        label: "Slow EMA",
        shortLabel: "Slow",
        defaultValue: 26,
        min: 3,
        max: 200,
        step: 1,
      },
      {
        key: "signal",
        label: "Signal",
        shortLabel: "Sig",
        defaultValue: 9,
        min: 2,
        max: 100,
        step: 1,
      },
    ],
    presets: [
      { label: "12, 26, 9", values: { fast: 12, slow: 26, signal: 9 } },
      { label: "8, 17, 9", values: { fast: 8, slow: 17, signal: 9 } },
      { label: "5, 35, 5", values: { fast: 5, slow: 35, signal: 5 } },
    ],
    validateParams: (next) => {
      const fast = Math.max(2, Math.min(199, next.fast ?? 12));
      const slow = Math.max(fast + 1, Math.min(200, next.slow ?? 26));
      const signal = Math.max(2, Math.min(100, next.signal ?? 9));
      return { fast, slow, signal };
    },
    getName: (p) => `MACD (${p.fast}, ${p.slow}, ${p.signal})`,
    getMinBars: (p) => p.slow,
    getFormula: (p) =>
      `MACD = EMA(${p.fast}) - EMA(${p.slow}); Signal = EMA(${p.signal}) of MACD`,
    summary:
      "Moving Average Convergence Divergence tracking the spread between fast and slow EMAs against a signal line.",
    howToRead:
      "When MACD crosses above the Signal line (positive histogram), bullish momentum is accelerating; below indicates bearish pressure.",
    formula: "MACD = EMA(Fast) - EMA(Slow); Signal = EMA(Sig) of MACD",
    compute: (bars, isDark, params) => {
      const pts = computeMACD(bars, params.fast, params.slow, params.signal);
      return [
        {
          id: "macd-hist",
          label: "Hist",
          kind: "histogram",
          colorLight: "#15803d",
          colorDark: "#22c55e",
          showInLegend: false,
          data: pts
            .filter((d) => d.histogram !== null)
            .map((d) => ({
              time: d.time,
              value: d.histogram as number,
              color:
                (d.histogram ?? 0) >= 0
                  ? isDark
                    ? "rgba(34, 197, 94, 0.55)"
                    : "rgba(21, 128, 61, 0.5)"
                  : isDark
                    ? "rgba(239, 68, 68, 0.55)"
                    : "rgba(220, 38, 38, 0.5)",
            })),
        },
        {
          id: "macd-line",
          label: `MACD(${params.fast},${params.slow})`,
          kind: "line",
          colorLight: "#2563eb",
          colorDark: "#f4f4f5",
          lineWidth: 2,
          data: pts.map((d) => ({ time: d.time, value: d.macd })),
        },
        {
          id: "macd-signal",
          label: `Sig(${params.signal})`,
          kind: "line",
          colorLight: "#d97706",
          colorDark: "#fbbf24",
          lineWidth: 1,
          data: pts
            .filter((d) => d.signal !== null)
            .map((d) => ({ time: d.time, value: d.signal as number })),
        },
      ];
    },
  }),

  defineIndicator({
    id: "atr",
    name: "ATR (14)",
    shortName: "ATR",
    placement: "oscillator",
    category: "Volatility",
    minBars: 14,
    swatchLight: "#d97706",
    swatchDark: "#fbbf24",
    params: [
      {
        key: "period",
        label: "Length",
        shortLabel: "Len",
        defaultValue: 14,
        min: 2,
        max: 100,
        step: 1,
        unit: "bars",
      },
    ],
    presets: [
      { label: "7", values: { period: 7 } },
      { label: "14", values: { period: 14 } },
      { label: "21", values: { period: 21 } },
    ],
    getName: (p) => `ATR (${p.period})`,
    getShortName: (p) => `ATR(${p.period})`,
    getMinBars: (p) => p.period,
    getFormula: (p) =>
      `WilderEMA(max(H-L, |H-PrevC|, |L-PrevC|), ${p.period})`,
    summary:
      "Average True Range measuring daily price movement including overnight gaps from previous close.",
    howToRead:
      "Rising ATR signals expanding volatility (useful for sizing stop-losses); falling ATR signals quiet range-bound consolidation.",
    formula: "WilderEMA(max(H-L, |H-PrevC|, |L-PrevC|), N)",
    compute: (bars, _isDark, params) => [
      {
        id: "atr",
        label: `ATR(${params.period})`,
        kind: "line",
        colorLight: "#d97706",
        colorDark: "#fbbf24",
        lineWidth: 2,
        data: computeATR(bars, params.period),
      },
    ],
  }),

  defineIndicator({
    id: "obv",
    name: "On-Balance Volume (OBV)",
    shortName: "OBV",
    placement: "oscillator",
    category: "Volume",
    minBars: 2,
    swatchLight: "#0891b2",
    swatchDark: "#22d3ee",
    summary:
      "Cumulative running total of volume: adds volume on up-close sessions and subtracts it on down-close sessions.",
    howToRead:
      "Look for divergences: if OBV makes new highs while price is flat, smart-money accumulation may be underway.",
    formula: "OBV_t = OBV_{t-1} + sign(Close_t - Close_{t-1}) * Volume_t",
    compute: (bars) => [
      {
        id: "obv",
        label: "OBV",
        kind: "line",
        colorLight: "#0891b2",
        colorDark: "#22d3ee",
        lineWidth: 2,
        data: computeOBV(bars),
      },
    ],
  }),

  defineIndicator({
    id: "roc",
    name: "Rate of Change (12)",
    shortName: "ROC",
    placement: "oscillator",
    category: "Momentum",
    minBars: 13,
    swatchLight: "#059669",
    swatchDark: "#34d399",
    params: [
      {
        key: "period",
        label: "Length",
        shortLabel: "Len",
        defaultValue: 12,
        min: 1,
        max: 200,
        step: 1,
        unit: "bars",
      },
    ],
    presets: [
      { label: "9", values: { period: 9 } },
      { label: "12", values: { period: 12 } },
      { label: "21", values: { period: 21 } },
    ],
    getName: (p) => `Rate of Change (${p.period})`,
    getShortName: (p) => `ROC(${p.period})`,
    getMinBars: (p) => p.period + 1,
    getFormula: (p) =>
      `((Close_t - Close_{t-${p.period}}) / Close_{t-${p.period}}) * 100`,
    summary:
      "Measures percentage price change over the configured number of trading sessions.",
    howToRead:
      "Above 0% means price is higher than N sessions ago; sharp spikes often mark overextended short-term moves.",
    formula: "((Close_t - Close_{t-N}) / Close_{t-N}) * 100",
    compute: (bars, _isDark, params) => [
      {
        id: "roc",
        label: `ROC(${params.period})%`,
        kind: "line",
        colorLight: "#059669",
        colorDark: "#34d399",
        lineWidth: 2,
        data: computeROC(bars, params.period),
        referenceLines: [{ price: 0, title: "0%", tone: "neutral" }],
      },
    ],
  }),
];
