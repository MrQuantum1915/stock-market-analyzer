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
import type { IndicatorDefinition } from "./types";

/**
 * Helper to define a built-in or custom indicator module cleanly.
 * Add new indicators to BUILTIN_INDICATORS (or a separate file imported here)
 * and the chart, dropdown menus, insufficient-data warnings, and Indicator Guide
 * pick them up automatically.
 */
export function defineIndicator(def: IndicatorDefinition): IndicatorDefinition {
  return def;
}

export const BUILTIN_INDICATORS: IndicatorDefinition[] = [
  defineIndicator({
    id: "sma20",
    name: "SMA (20)",
    shortName: "SMA20",
    placement: "overlay",
    category: "Trend",
    minBars: 20,
    defaultEnabled: true,
    summary:
      "Simple Moving Average of the last 20 closing prices, smoothing short-to-medium term price noise.",
    howToRead:
      "Price holding above SMA (20) signals an active short-term uptrend; crossing below often signals momentum cooling.",
    formula: "Sum(Close, 20) / 20",
    compute: (bars) => [
      {
        id: "sma20",
        label: "SMA20",
        kind: "line",
        colorLight: "#2563eb",
        colorDark: "#60a5fa",
        lineWidth: 2,
        data: computeSMA(bars, 20),
      },
    ],
  }),

  defineIndicator({
    id: "sma50",
    name: "SMA (50)",
    shortName: "SMA50",
    placement: "overlay",
    category: "Trend",
    minBars: 50,
    summary:
      "Medium-term 50-session Simple Moving Average widely tracked as institutional support or resistance.",
    howToRead:
      "A rising SMA (50) confirms medium-term accumulation. Crossovers between SMA (20) and SMA (50) signal trend shifts.",
    formula: "Sum(Close, 50) / 50",
    compute: (bars) => [
      {
        id: "sma50",
        label: "SMA50",
        kind: "line",
        colorLight: "#9333ea",
        colorDark: "#c084fc",
        lineWidth: 2,
        data: computeSMA(bars, 50),
      },
    ],
  }),

  defineIndicator({
    id: "ema9",
    name: "EMA (9)",
    shortName: "EMA9",
    placement: "overlay",
    category: "Trend",
    minBars: 9,
    summary:
      "Fast 9-session Exponential Moving Average giving higher weight to the most recent closing prices.",
    howToRead:
      "Tracks sharp swing momentum closely. In strong breakouts, price often rides above EMA (9) without touching SMA (20).",
    formula: "Close * k + PrevEMA * (1 - k), k = 2 / (9 + 1)",
    compute: (bars) => [
      {
        id: "ema9",
        label: "EMA9",
        kind: "line",
        colorLight: "#ea580c",
        colorDark: "#fb923c",
        lineWidth: 2,
        data: computeEMA(bars, 9),
      },
    ],
  }),

  defineIndicator({
    id: "ema21",
    name: "EMA (21)",
    shortName: "EMA21",
    placement: "overlay",
    category: "Trend",
    minBars: 21,
    summary:
      "Swing-trading Exponential Moving Average balancing responsiveness with trend stability.",
    howToRead:
      "EMA (9) crossing above EMA (21) flags bullish swing momentum; pullbacks to EMA (21) act as dynamic support.",
    formula: "Close * k + PrevEMA * (1 - k), k = 2 / (21 + 1)",
    compute: (bars) => [
      {
        id: "ema21",
        label: "EMA21",
        kind: "line",
        colorLight: "#db2777",
        colorDark: "#f472b6",
        lineWidth: 2,
        data: computeEMA(bars, 21),
      },
    ],
  }),

  defineIndicator({
    id: "bb",
    name: "Bollinger Bands (20, 2)",
    shortName: "BB",
    placement: "overlay",
    category: "Volatility",
    minBars: 20,
    summary:
      "A 20-period SMA framed by upper and lower bands placed 2 standard deviations away.",
    howToRead:
      "Narrowing bands ('squeeze') often precede large breakouts. Touching the upper/lower band shows stretched short-term price.",
    formula: "Middle = SMA(20); Upper/Lower = Middle ± 2 * StdDev(20)",
    compute: (bars) => {
      const bb = computeBollingerBands(bars, 20, 2);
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
        colorLight: "#ca8a04",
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
    summary:
      "Relative Strength Index (0–100) comparing recent average gains against average losses using Wilder's smoothing.",
    howToRead:
      "Readings above 70 indicate overbought momentum; below 30 indicate oversold conditions. Crossing 50 reflects trend bias.",
    formula: "100 - 100 / (1 + AvgGain(14) / AvgLoss(14))",
    compute: (bars) => [
      {
        id: "rsi",
        label: "RSI(14)",
        kind: "line",
        colorLight: "#2563eb",
        colorDark: "#60a5fa",
        lineWidth: 2,
        data: computeRSI(bars, 14),
        referenceLines: [
          { price: 70, title: "70", tone: "bear" },
          { price: 30, title: "30", tone: "bull" },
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
    summary:
      "Moving Average Convergence Divergence tracking the spread between fast (12) and slow (26) EMAs against a 9-day signal line.",
    howToRead:
      "When MACD crosses above the Signal line (positive histogram), bullish momentum is accelerating; below indicates bearish pressure.",
    formula: "MACD = EMA(12) - EMA(26); Signal = EMA(9) of MACD",
    compute: (bars, isDark) => {
      const pts = computeMACD(bars, 12, 26, 9);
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
          label: "MACD",
          kind: "line",
          colorLight: "#2563eb",
          colorDark: "#f4f4f5",
          lineWidth: 2,
          data: pts.map((d) => ({ time: d.time, value: d.macd })),
        },
        {
          id: "macd-signal",
          label: "Sig",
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
    summary:
      "Average True Range measuring daily price movement including overnight gaps from previous close.",
    howToRead:
      "Rising ATR signals expanding volatility (useful for sizing stop-losses); falling ATR signals quiet range-bound consolidation.",
    formula: "WilderEMA(max(H-L, |H-PrevC|, |L-PrevC|), 14)",
    compute: (bars) => [
      {
        id: "atr",
        label: "ATR(14)",
        kind: "line",
        colorLight: "#d97706",
        colorDark: "#fbbf24",
        lineWidth: 2,
        data: computeATR(bars, 14),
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
    id: "roc12",
    name: "Rate of Change (12)",
    shortName: "ROC",
    placement: "oscillator",
    category: "Momentum",
    minBars: 13,
    summary:
      "Measures percentage price change over the last 12 trading sessions.",
    howToRead:
      "Above 0% means price is higher than 12 sessions ago; sharp spikes often mark overextended short-term moves.",
    formula: "((Close_t - Close_{t-12}) / Close_{t-12}) * 100",
    compute: (bars) => [
      {
        id: "roc12",
        label: "ROC(12)%",
        kind: "line",
        colorLight: "#059669",
        colorDark: "#34d399",
        lineWidth: 2,
        data: computeROC(bars, 12),
        referenceLines: [{ price: 0, title: "0%", tone: "neutral" }],
      },
    ],
  }),
];
