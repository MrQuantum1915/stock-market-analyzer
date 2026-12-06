"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import {
  ArrowUpRight,
  Eraser,
  GitCommitHorizontal,
  Minus,
  MousePointer2,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
} from "lucide-react";
import type { OhlcBar, SecurityRecord } from "@/lib/bhavcopy/types";
import {
  computeATR,
  computeBollingerBands,
  computeDailyVWAP,
  computeEMA,
  computeMACD,
  computeOBV,
  computeRSI,
  computeSMA,
} from "@/lib/indicators/technicals";
import {
  coordinateToAnchor,
  findDrawingAtPoint,
  loadDrawingsForSecurity,
  saveDrawingsForSecurity,
  type ChartDrawing,
  type DrawingToolType,
} from "@/lib/chart-drawings/types";
import { ChartDrawingsPrimitive } from "@/lib/chart-drawings/primitive";
import { fmtCompactQty, fmtPrice } from "@/lib/format";
import { useAppContext } from "./Providers";

export type OverlayKey =
  | "sma20"
  | "sma50"
  | "ema9"
  | "ema21"
  | "bb"
  | "vwap"
  | "volume"
  | "levels52w";

export type OscillatorType = "none" | "rsi" | "macd" | "atr" | "obv";

interface CandlestickChartProps {
  security: SecurityRecord;
  bars: OhlcBar[];
  overlays: Record<OverlayKey, boolean>;
  oscillator: OscillatorType;
  isDemoHistory: boolean;
}

interface CrosshairLegend {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20?: number;
  sma50?: number;
  ema9?: number;
  ema21?: number;
  vwap?: number;
  rsi?: number;
  macd?: number;
  macdSignal?: number;
  atr?: number;
  obv?: number;
}

const DRAWING_TOOLS: {
  id: DrawingToolType;
  label: string;
  icon: typeof MousePointer2;
}[] = [
  { id: "cursor", label: "Cursor / Select", icon: MousePointer2 },
  { id: "trendline", label: "Trendline", icon: GitCommitHorizontal },
  { id: "ray", label: "Extended Ray", icon: ArrowUpRight },
  { id: "hline", label: "Horizontal Line", icon: Minus },
  { id: "rect", label: "Rectangle Zone", icon: Square },
  { id: "measure", label: "Price Range Measure", icon: Ruler },
  { id: "fib", label: "Fib Retracement", icon: SlidersHorizontal },
];

export function CandlestickChart({
  security,
  bars,
  overlays,
  oscillator,
  isDemoHistory,
}: CandlestickChartProps) {
  const { theme, uiScale } = useAppContext();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const primitiveRef = useRef<ChartDrawingsPrimitive | null>(null);

  const [activeTool, setActiveTool] = useState<DrawingToolType>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() =>
    loadDrawingsForSecurity(security.id)
  );
  const [draft, setDraft] = useState<ChartDrawing | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(
    null
  );
  const [prevSecurityId, setPrevSecurityId] = useState(security.id);

  // Sync drawings state when switching security without useEffect setState
  if (prevSecurityId !== security.id) {
    setPrevSecurityId(security.id);
    setDrawings(loadDrawingsForSecurity(security.id));
    setDraft(null);
    setSelectedDrawingId(null);
  }

  const dragStateRef = useRef<{
    drawingId: string;
    handle: "p1" | "p2";
  } | null>(null);

  const commitDrawings = useCallback(
    (updater: (prev: ChartDrawing[]) => ChartDrawing[]) => {
      setDrawings((prev) => {
        const next = updater(prev);
        saveDrawingsForSecurity(security.id, next);
        return next;
      });
    },
    [security.id]
  );

  const computed = useMemo(() => {
    const sma20 = overlays.sma20 ? computeSMA(bars, 20) : [];
    const sma50 = overlays.sma50 ? computeSMA(bars, 50) : [];
    const ema9 = overlays.ema9 ? computeEMA(bars, 9) : [];
    const ema21 = overlays.ema21 ? computeEMA(bars, 21) : [];
    const bb = overlays.bb
      ? computeBollingerBands(bars, 20, 2)
      : { upper: [], middle: [], lower: [] };
    const vwap = overlays.vwap ? computeDailyVWAP(bars) : [];
    const rsi = oscillator === "rsi" ? computeRSI(bars, 14) : [];
    const macd = oscillator === "macd" ? computeMACD(bars, 12, 26, 9) : [];
    const atr = oscillator === "atr" ? computeATR(bars, 14) : [];
    const obv = oscillator === "obv" ? computeOBV(bars) : [];

    return { sma20, sma50, ema9, ema21, bb, vwap, rsi, macd, atr, obv };
  }, [bars, overlays, oscillator]);

  const latestLegend = useMemo<CrosshairLegend | null>(() => {
    if (bars.length === 0) return null;
    const last = bars[bars.length - 1];
    const t = last.time;
    const pick = (arr: { time: string; value: number }[]) =>
      arr.find((x) => x.time === t)?.value;
    const m = computed.macd.find((x) => x.time === t);

    return {
      time: t,
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
      volume: last.volume,
      sma20: pick(computed.sma20),
      sma50: pick(computed.sma50),
      ema9: pick(computed.ema9),
      ema21: pick(computed.ema21),
      vwap: pick(computed.vwap),
      rsi: pick(computed.rsi),
      macd: m?.macd,
      macdSignal: m?.signal ?? undefined,
      atr: pick(computed.atr),
      obv: pick(computed.obv),
    };
  }, [bars, computed]);

  const [hovered, setHovered] = useState<CrosshairLegend | null>(null);
  const legend = hovered ?? latestLegend;

  // Build / rebuild chart
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === "dark";
    const bg = isDark ? "#111114" : "#ffffff";
    const textColor = isDark ? "#c4c4cc" : "#4b5563";
    const gridColor = isDark ? "#1c1c22" : "#f0f2f5";
    const borderColor = isDark ? "#27272f" : "#e2e5ea";
    const upColor = isDark ? "#22c55e" : "#15803d";
    const downColor = isDark ? "#ef4444" : "#dc2626";
    const primaryLineColor = isDark ? "#f4f4f5" : "#2563eb";

    const hasSubPane =
      (oscillator === "rsi" && computed.rsi.length > 0) ||
      (oscillator === "macd" && computed.macd.length > 0) ||
      (oscillator === "atr" && computed.atr.length > 0) ||
      (oscillator === "obv" && computed.obv.length > 0);

    const initialW = Math.max(280, el.clientWidth);
    const initialH = Math.max(260, el.clientHeight || (hasSubPane ? 420 : 340));

    const chart = createChart(el, {
      width: initialW,
      height: initialH,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor,
        fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
        fontSize: Math.round(12 * uiScale),
      },
      grid: {
        vertLines: { color: gridColor },
        horzLines: { color: gridColor },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? "#4b5563" : "#9ca3af",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? "#1f2937" : "#374151",
        },
        horzLine: {
          color: isDark ? "#4b5563" : "#9ca3af",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? "#1f2937" : "#374151",
        },
      },
      rightPriceScale: {
        borderColor,
        scaleMargins: {
          top: 0.08,
          bottom: overlays.volume ? 0.2 : 0.08,
        },
      },
      timeScale: {
        borderColor,
        rightOffset: bars.length <= 5 ? 6 : 3,
        barSpacing: bars.length === 1 ? 44 : bars.length <= 10 ? 28 : 9,
        minBarSpacing: 3,
        timeVisible: false,
      },
    });

    chartRef.current = chart;

    const candleSeries = chart.addSeries(
      CandlestickSeries,
      {
        upColor,
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
      },
      0
    );

    candleSeries.setData(
      bars.map((b) => ({
        time: b.time as Time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    candleSeriesRef.current = candleSeries as unknown as ISeriesApi<SeriesType, Time>;

    const primitive = new ChartDrawingsPrimitive();
    candleSeries.attachPrimitive(primitive);
    primitiveRef.current = primitive;

    if (security.prevClose > 0) {
      candleSeries.createPriceLine({
        price: security.prevClose,
        color: isDark ? "#6b7280" : "#9ca3af",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Prev C",
      });
    }

    if (security.vwap && overlays.vwap && bars.length <= 3) {
      candleSeries.createPriceLine({
        price: security.vwap,
        color: "#d97706",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "VWAP",
      });
    }

    if (overlays.levels52w) {
      if (security.high52w > 0) {
        candleSeries.createPriceLine({
          price: security.high52w,
          color: upColor,
          lineWidth: 1,
          lineStyle: LineStyle.LargeDashed,
          axisLabelVisible: true,
          title: "52W H",
        });
      }
      if (security.low52w > 0) {
        candleSeries.createPriceLine({
          price: security.low52w,
          color: downColor,
          lineWidth: 1,
          lineStyle: LineStyle.LargeDashed,
          axisLabelVisible: true,
          title: "52W L",
        });
      }
    }

    if (overlays.volume && bars.some((b) => b.volume > 0)) {
      const volSeries = chart.addSeries(
        HistogramSeries,
        {
          priceFormat: { type: "volume" },
          priceScaleId: "volume",
        },
        0
      );
      chart.priceScale("volume", 0).applyOptions({
        scaleMargins: {
          top: 0.82,
          bottom: 0,
        },
      });
      volSeries.setData(
        bars.map((b) => ({
          time: b.time as Time,
          value: b.volume,
          color:
            b.close >= b.open
              ? isDark
                ? "rgba(16, 185, 129, 0.28)"
                : "rgba(21, 128, 61, 0.22)"
              : isDark
                ? "rgba(239, 68, 68, 0.28)"
                : "rgba(220, 38, 38, 0.22)",
        }))
      );
    }

    const addLineOverlay = (
      data: { time: string; value: number }[],
      color: string,
      lineStyle = LineStyle.Solid,
      lineWidth: 1 | 2 = 1
    ) => {
      if (data.length === 0) return;
      const s = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth,
          lineStyle,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: true,
        },
        0
      );
      s.setData(data.map((d) => ({ time: d.time as Time, value: d.value })));
    };

    if (overlays.sma20) addLineOverlay(computed.sma20, primaryLineColor, LineStyle.Solid, 2);
    if (overlays.sma50) addLineOverlay(computed.sma50, "#9333ea", LineStyle.Solid, 2);
    if (overlays.ema9) addLineOverlay(computed.ema9, "#d97706", LineStyle.Solid, 1);
    if (overlays.ema21) addLineOverlay(computed.ema21, "#db2777", LineStyle.Solid, 1);
    if (overlays.vwap && bars.length > 1)
      addLineOverlay(computed.vwap, "#ca8a04", LineStyle.Dotted, 2);
    if (overlays.bb && computed.bb.upper.length > 0) {
      addLineOverlay(computed.bb.upper, "#64748b", LineStyle.Dashed, 1);
      addLineOverlay(computed.bb.middle, "#94a3b8", LineStyle.Dotted, 1);
      addLineOverlay(computed.bb.lower, "#64748b", LineStyle.Dashed, 1);
    }

    if (oscillator === "rsi" && computed.rsi.length > 0) {
      const rsiSeries = chart.addSeries(
        LineSeries,
        { color: primaryLineColor, lineWidth: 2, priceLineVisible: false },
        1
      );
      rsiSeries.setData(
        computed.rsi.map((d) => ({ time: d.time as Time, value: d.value }))
      );
      rsiSeries.createPriceLine({
        price: 70,
        color: downColor,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "70",
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: upColor,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "30",
      });
    } else if (oscillator === "macd" && computed.macd.length > 0) {
      const macdHist = chart.addSeries(
        HistogramSeries,
        { priceLineVisible: false },
        1
      );
      macdHist.setData(
        computed.macd
          .filter((d) => d.histogram !== null)
          .map((d) => ({
            time: d.time as Time,
            value: d.histogram as number,
            color:
              (d.histogram ?? 0) >= 0
                ? isDark
                  ? "rgba(16, 185, 129, 0.55)"
                  : "rgba(21, 128, 61, 0.5)"
                : isDark
                  ? "rgba(239, 68, 68, 0.55)"
                  : "rgba(220, 38, 38, 0.5)",
          }))
      );
      const macdLine = chart.addSeries(
        LineSeries,
        { color: primaryLineColor, lineWidth: 2, priceLineVisible: false },
        1
      );
      macdLine.setData(
        computed.macd.map((d) => ({ time: d.time as Time, value: d.macd }))
      );
      const signalLine = chart.addSeries(
        LineSeries,
        { color: "#d97706", lineWidth: 1, priceLineVisible: false },
        1
      );
      signalLine.setData(
        computed.macd
          .filter((d) => d.signal !== null)
          .map((d) => ({ time: d.time as Time, value: d.signal as number }))
      );
    } else if (oscillator === "atr" && computed.atr.length > 0) {
      const atrSeries = chart.addSeries(
        LineSeries,
        { color: "#d97706", lineWidth: 2, priceLineVisible: false },
        1
      );
      atrSeries.setData(
        computed.atr.map((d) => ({ time: d.time as Time, value: d.value }))
      );
    } else if (oscillator === "obv" && computed.obv.length > 0) {
      const obvSeries = chart.addSeries(
        LineSeries,
        { color: "#0891b2", lineWidth: 2, priceLineVisible: false },
        1
      );
      obvSeries.setData(
        computed.obv.map((d) => ({ time: d.time as Time, value: d.value }))
      );
    }

    if (hasSubPane && chart.panes().length > 1) {
      chart.panes()[1].setHeight(Math.min(130, Math.floor(initialH * 0.28)));
    }

    if (bars.length > 1) {
      chart.timeScale().fitContent();
    }

    const barByTime = new Map(bars.map((b) => [b.time, b]));
    const valMap = (arr: { time: string; value: number }[]) =>
      new Map(arr.map((x) => [x.time, x.value]));
    const sma20Map = valMap(computed.sma20);
    const sma50Map = valMap(computed.sma50);
    const ema9Map = valMap(computed.ema9);
    const ema21Map = valMap(computed.ema21);
    const vwapMap = valMap(computed.vwap);
    const rsiMap = valMap(computed.rsi);
    const atrMap = valMap(computed.atr);
    const obvMap = valMap(computed.obv);
    const macdMap = new Map(computed.macd.map((m) => [m.time, m]));

    chart.subscribeCrosshairMove((param: MouseEventParams<Time>) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      const timeStr = String(param.time);
      const bar = barByTime.get(timeStr);
      if (!bar) {
        setHovered(null);
        return;
      }
      const m = macdMap.get(timeStr);
      setHovered({
        time: timeStr,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        sma20: sma20Map.get(timeStr),
        sma50: sma50Map.get(timeStr),
        ema9: ema9Map.get(timeStr),
        ema21: ema21Map.get(timeStr),
        vwap: vwapMap.get(timeStr),
        rsi: rsiMap.get(timeStr),
        macd: m?.macd,
        macdSignal: m?.signal ?? undefined,
        atr: atrMap.get(timeStr),
        obv: obvMap.get(timeStr),
      });
    });

    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        chart.applyOptions({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      setHovered(null);
      primitiveRef.current = null;
      candleSeriesRef.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, computed, oscillator, overlays, security, theme, uiScale]);

  // Push drawing state updates into primitive without recreating chart
  useEffect(() => {
    primitiveRef.current?.setState({
      drawings,
      draft,
      selectedId: selectedDrawingId,
      bars,
      isDark: theme === "dark",
      uiScale,
    });
  }, [drawings, draft, selectedDrawingId, bars, theme, uiScale]);

  // Toggle pan/zoom lock while actively placing or dragging drawings
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const lock = activeTool !== "cursor";
    chart.applyOptions({
      handleScroll: !lock,
      handleScale: !lock,
    });
  }, [activeTool]);

  // Keyboard shortcuts: Esc, Delete/Backspace, Undo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Escape") {
        setDraft(null);
        setActiveTool("cursor");
        setSelectedDrawingId(null);
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedDrawingId
      ) {
        e.preventDefault();
        commitDrawings((prev) => prev.filter((d) => d.id !== selectedDrawingId));
        setSelectedDrawingId(null);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        commitDrawings((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedDrawingId, commitDrawings]);

  const barTimeSet = useMemo(() => new Set(bars.map((b) => b.time)), [bars]);

  const getLocalCoords = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const coords = getLocalCoords(e);
    if (!chart || !series || !coords) return;

    const paneSize = chart.paneSize(0);
    if (coords.x > paneSize.width || coords.y > paneSize.height) return;

    if (activeTool === "cursor") {
      const hit = findDrawingAtPoint(
        coords.x,
        coords.y,
        drawings,
        chart,
        series,
        barTimeSet
      );
      if (hit) {
        setSelectedDrawingId(hit.drawing.id);
        if (hit.handle) {
          dragStateRef.current = {
            drawingId: hit.drawing.id,
            handle: hit.handle,
          };
          chart.applyOptions({ handleScroll: false, handleScale: false });
        }
      } else {
        setSelectedDrawingId(null);
      }
      return;
    }

    const anchor = coordinateToAnchor(chart, series, coords.x, coords.y, bars);
    if (!anchor) return;

    if (activeTool === "hline") {
      const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      commitDrawings((prev) => [
        ...prev,
        { id, type: "hline", p1: anchor },
      ]);
      setSelectedDrawingId(id);
      if (!e.shiftKey) setActiveTool("cursor");
      return;
    }

    if (!draft) {
      const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setDraft({
        id,
        type: activeTool,
        p1: anchor,
        p2: anchor,
      });
    } else {
      const committed: ChartDrawing = {
        ...draft,
        p2: anchor,
      };
      commitDrawings((prev) => [...prev, committed]);
      setSelectedDrawingId(committed.id);
      setDraft(null);
      if (!e.shiftKey) setActiveTool("cursor");
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const coords = getLocalCoords(e);
    if (!chart || !series || !coords) return;

    if (dragStateRef.current) {
      const anchor = coordinateToAnchor(chart, series, coords.x, coords.y, bars);
      if (!anchor) return;
      const { drawingId, handle } = dragStateRef.current;
      commitDrawings((prev) =>
        prev.map((d) => {
          if (d.id !== drawingId) return d;
          if (handle === "p1") return { ...d, p1: anchor };
          return { ...d, p2: anchor };
        })
      );
      return;
    }

    if (draft) {
      const anchor = coordinateToAnchor(chart, series, coords.x, coords.y, bars);
      if (!anchor) return;
      setDraft((prev) => (prev ? { ...prev, p2: anchor } : null));
    }
  };

  const handleMouseUp = () => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      if (activeTool === "cursor") {
        chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
      }
    }
  };

  const isSingleSession = bars.length === 1;
  const barDirUp = legend ? legend.close >= legend.open : true;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg-surface)]">
      {/* Compact OHLCV Legend */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2 font-mono text-xs tabular-nums">
        {legend ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-[var(--text-muted)]">{legend.time}</span>
            <span>
              <span className="text-[var(--text-muted)]">O </span>
              <span className={barDirUp ? "text-[var(--bull)]" : "text-[var(--bear)]"}>
                {fmtPrice(legend.open)}
              </span>
            </span>
            <span>
              <span className="text-[var(--text-muted)]">H </span>
              <span className={barDirUp ? "text-[var(--bull)]" : "text-[var(--bear)]"}>
                {fmtPrice(legend.high)}
              </span>
            </span>
            <span>
              <span className="text-[var(--text-muted)]">L </span>
              <span className={barDirUp ? "text-[var(--bull)]" : "text-[var(--bear)]"}>
                {fmtPrice(legend.low)}
              </span>
            </span>
            <span>
              <span className="text-[var(--text-muted)]">C </span>
              <span className={barDirUp ? "text-[var(--bull)]" : "text-[var(--bear)]"}>
                {fmtPrice(legend.close)}
              </span>
            </span>
            {legend.volume > 0 && (
              <span>
                <span className="text-[var(--text-muted)]">Vol </span>
                <span className="text-[var(--text-primary)]">
                  {fmtCompactQty(legend.volume)}
                </span>
              </span>
            )}
            {legend.sma20 !== undefined && (
              <span className="text-blue-600 dark:text-white">
                SMA20 {fmtPrice(legend.sma20)}
              </span>
            )}
            {legend.sma50 !== undefined && (
              <span className="text-purple-600 dark:text-purple-400">
                SMA50 {fmtPrice(legend.sma50)}
              </span>
            )}
            {legend.ema9 !== undefined && (
              <span className="text-amber-600 dark:text-amber-400">
                EMA9 {fmtPrice(legend.ema9)}
              </span>
            )}
            {legend.ema21 !== undefined && (
              <span className="text-pink-600 dark:text-pink-400">
                EMA21 {fmtPrice(legend.ema21)}
              </span>
            )}
            {legend.vwap !== undefined && (
              <span className="text-yellow-700 dark:text-yellow-400">
                VWAP {fmtPrice(legend.vwap)}
              </span>
            )}
            {legend.rsi !== undefined && (
              <span className="text-blue-600 dark:text-white">
                RSI {legend.rsi.toFixed(1)}
              </span>
            )}
            {legend.macd !== undefined && (
              <span className="text-blue-600 dark:text-white">
                MACD {legend.macd.toFixed(2)}
                {legend.macdSignal !== undefined
                  ? ` / ${legend.macdSignal.toFixed(2)}`
                  : ""}
              </span>
            )}
            {legend.atr !== undefined && (
              <span className="text-amber-600 dark:text-amber-400">
                {bars.length < 14 ? "TR" : "ATR"} {fmtPrice(legend.atr)}
              </span>
            )}
            {legend.obv !== undefined && (
              <span className="text-cyan-700 dark:text-cyan-400">
                OBV {fmtCompactQty(Math.abs(legend.obv))}
                {legend.obv < 0 ? " (-)" : ""}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[var(--text-muted)]">No OHLC bars</span>
        )}

        <div className="flex items-center gap-2 text-[0.6875rem]">
          {activeTool !== "cursor" && (
            <span className="rounded bg-[var(--sel-bg)] px-1.5 py-0.5 font-medium text-[var(--sel-fg)]">
              {draft
                ? "Click second point (Esc to cancel)"
                : activeTool === "hline"
                  ? "Click price level"
                  : "Click start point"}
            </span>
          )}
          {isDemoHistory && (
            <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
              60D Simulated Backfill
            </span>
          )}
          {!isDemoHistory && isSingleSession && activeTool === "cursor" && (
            <span className="text-[var(--text-muted)]">
              1 session · Import additional dates for multi-day series
            </span>
          )}
        </div>
      </div>

      {/* Left Drawing Tool Rail + Chart Canvas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-10 shrink-0 flex-col items-center gap-1 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2">
          {DRAWING_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                title={tool.label}
                aria-label={tool.label}
                onClick={() => {
                  setDraft(null);
                  setActiveTool(tool.id);
                }}
                className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                  active
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}

          <div className="my-1 h-px w-6 bg-[var(--border-subtle)]" />

          <button
            type="button"
            title="Undo Last Drawing (Ctrl+Z)"
            aria-label="Undo Last Drawing"
            disabled={drawings.length === 0}
            onClick={() => {
              commitDrawings((prev) => prev.slice(0, -1));
              setSelectedDrawingId(null);
            }}
            className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Delete Selected (Del)"
            aria-label="Delete Selected Drawing"
            disabled={!selectedDrawingId}
            onClick={() => {
              if (!selectedDrawingId) return;
              commitDrawings((prev) =>
                prev.filter((d) => d.id !== selectedDrawingId)
              );
              setSelectedDrawingId(null);
            }}
            className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--bear)] disabled:opacity-30"
          >
            <Trash2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Clear All Drawings"
            aria-label="Clear All Drawings"
            disabled={drawings.length === 0}
            onClick={() => {
              commitDrawings(() => []);
              setSelectedDrawingId(null);
              setDraft(null);
            }}
            className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--bear)] disabled:opacity-30"
          >
            <Eraser className="h-4 w-4" />
          </button>
        </div>

        <div
          ref={containerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          className={`relative min-h-[260px] flex-1 ${
            activeTool !== "cursor" ? "cursor-crosshair" : ""
          }`}
        />
      </div>
    </div>
  );
}
