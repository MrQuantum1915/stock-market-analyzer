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
  type IPriceLine,
  type ISeriesApi,
  type MouseEventParams,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import {
  AlertTriangle,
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
  X,
} from "lucide-react";
import type { OhlcBar, SecurityRecord } from "@/lib/bhavcopy/types";
import type { ChartTimeframe } from "@/lib/bhavcopy/timeframe";
import type { PriceLevel } from "@/lib/indicators/levels";
import {
  getIndicatorColorPair,
  getIndicatorMinBars,
  getIndicatorName,
} from "@/lib/indicators/registry";
import type {
  IndicatorDefinition,
  IndicatorSeriesOutput,
  OverlayInstance,
} from "@/lib/indicators/types";
import {
  coordinateToAnchor,
  findDrawingAtPoint,
  loadDrawingsForSecurity,
  saveDrawingsForSecurity,
  type ChartDrawing,
  type DrawingToolType,
} from "@/lib/chart-drawings/types";
import { ChartDrawingsPrimitive } from "@/lib/chart-drawings/primitive";
import {
  IndicatorLabelsPrimitive,
  type IndicatorLabelHoverState,
  type IndicatorLabelLineInfo,
} from "@/lib/indicators/labels-primitive";
import { fmtCompactQty, fmtPrice } from "@/lib/format";
import { IndicatorParamsEditor } from "./IndicatorParamsEditor";
import { useAppContext } from "./Providers";

interface CandlestickChartProps {
  security: SecurityRecord;
  bars: OhlcBar[];
  timeframe?: ChartTimeframe;
  indicators: IndicatorDefinition[];
  overlayInstances: OverlayInstance[];
  activeOscillatorId: string;
  levelLines?: PriceLevel[];
  showVolume: boolean;
  show52wLines: boolean;
}

interface LegendIndicatorItem {
  id: string;
  indicatorId?: string;
  instanceId?: string;
  label: string;
  value: number;
  color: string;
}

interface InsufficientIndicatorInfo {
  id: string;
  name: string;
  minBars: number;
}

interface CrosshairLegend {
  time: string;
  label?: string;
  sessionCount?: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  deliveryQty?: number | null;
  deliveryPct?: number | null;
  indicators: LegendIndicatorItem[];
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

function toLineStyle(style?: "solid" | "dashed" | "dotted"): LineStyle {
  if (style === "dashed") return LineStyle.Dashed;
  if (style === "dotted") return LineStyle.Dotted;
  return LineStyle.Solid;
}

export function CandlestickChart({
  security,
  bars,
  timeframe = "daily",
  indicators,
  overlayInstances,
  activeOscillatorId,
  levelLines = [],
  showVolume,
  show52wLines,
}: CandlestickChartProps) {
  const {
    theme,
    uiScale,
    setUploadOpen,
    indicatorParamsMap,
    setIndicatorParams,
    resetIndicatorParams,
    updateOverlayInstanceParams,
    resetOverlayInstanceParams,
    removeOverlayInstance,
  } = useAppContext();
  const isDark = theme === "dark";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const primitiveRef = useRef<ChartDrawingsPrimitive | null>(null);
  const pane0LabelsPrimitiveRef = useRef<IndicatorLabelsPrimitive | null>(null);
  const pane1LabelsPrimitiveRef = useRef<IndicatorLabelsPrimitive | null>(null);
  const labelHoverRef = useRef<IndicatorLabelHoverState | null>(null);
  const indicatorSeriesApisRef = useRef<ISeriesApi<SeriesType, Time>[]>([]);
  const vwapPriceLineRef = useRef<IPriceLine | null>(null);
  const legendEditRef = useRef<HTMLDivElement | null>(null);
  const [editingLegendKey, setEditingLegendKey] = useState<string | null>(null);

  const drawingStorageKey =
    timeframe === "daily" ? security.id : `${security.id}:${timeframe}`;

  const [activeTool, setActiveTool] = useState<DrawingToolType>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() =>
    loadDrawingsForSecurity(drawingStorageKey)
  );
  const [draft, setDraft] = useState<ChartDrawing | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(
    null
  );
  const [prevDrawingKey, setPrevDrawingKey] = useState(drawingStorageKey);

  if (prevDrawingKey !== drawingStorageKey) {
    setPrevDrawingKey(drawingStorageKey);
    setDrawings(loadDrawingsForSecurity(drawingStorageKey));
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
        saveDrawingsForSecurity(drawingStorageKey, next);
        return next;
      });
    },
    [drawingStorageKey]
  );

  // Compute active indicators via registry using user-configured parameters
  const {
    overlaySeries,
    oscillatorSeries,
    insufficientIndicators,
    seriesOwnerMap,
  } = useMemo(() => {
    const activeOsc =
      activeOscillatorId !== "none"
        ? indicators.find(
          (ind) =>
            ind.placement === "oscillator" && ind.id === activeOscillatorId
        ) ?? null
        : null;

    const insufficient: InsufficientIndicatorInfo[] = [];
    const oSeries: IndicatorSeriesOutput[] = [];
    const oscSeries: IndicatorSeriesOutput[] = [];
    const ownerMap = new Map<
      string,
      { indicatorId: string; instanceId?: string }
    >();

    for (const inst of overlayInstances) {
      const ind = indicators.find(
        (item) => item.id === inst.indicatorId && item.placement === "overlay"
      );
      if (!ind) continue;
      const minBars = getIndicatorMinBars(ind, inst.params);
      if (bars.length < minBars) {
        insufficient.push({
          id: inst.instanceId,
          name: getIndicatorName(ind, inst.params),
          minBars,
        });
      } else {
        const computed = ind.compute(bars, isDark, inst.params, {
          seriesId: inst.instanceId,
          color: getIndicatorColorPair(ind, inst.colorIndex),
        });
        for (const s of computed) {
          ownerMap.set(s.id, {
            indicatorId: ind.id,
            instanceId: inst.instanceId,
          });
        }
        oSeries.push(...computed);
      }
    }

    if (activeOsc) {
      const params = indicatorParamsMap[activeOsc.id] ?? {};
      const minBars = getIndicatorMinBars(activeOsc, params);
      if (bars.length < minBars) {
        insufficient.push({
          id: activeOsc.id,
          name: getIndicatorName(activeOsc, params),
          minBars,
        });
      } else {
        const computed = activeOsc.compute(bars, isDark, params);
        for (const s of computed) {
          ownerMap.set(s.id, { indicatorId: activeOsc.id });
        }
        oscSeries.push(...computed);
      }
    }

    return {
      overlaySeries: oSeries,
      oscillatorSeries: oscSeries,
      insufficientIndicators: insufficient,
      seriesOwnerMap: ownerMap,
    };
  }, [
    indicators,
    overlayInstances,
    activeOscillatorId,
    indicatorParamsMap,
    bars,
    isDark,
  ]);

  // Index computed series by time for fast crosshair readout
  const seriesTimeMaps = useMemo(() => {
    const all = [...overlaySeries, ...oscillatorSeries].filter(
      (s) => s.showInLegend !== false && s.data.length > 0
    );
    return all.map((s) => {
      const owner = seriesOwnerMap.get(s.id);
      return {
        id: s.id,
        indicatorId: owner?.indicatorId,
        instanceId: owner?.instanceId,
        label: s.label,
        color: isDark ? s.colorDark : s.colorLight,
        byTime: new Map(s.data.map((pt) => [pt.time, pt.value])),
      };
    });
  }, [overlaySeries, oscillatorSeries, seriesOwnerMap, isDark]);

  const seriesTimeMapsRef = useRef(seriesTimeMaps);
  useEffect(() => {
    seriesTimeMapsRef.current = seriesTimeMaps;
  }, [seriesTimeMaps]);

  const latestLegend = useMemo<CrosshairLegend | null>(() => {
    if (bars.length === 0) return null;
    const last = bars[bars.length - 1];
    const items: LegendIndicatorItem[] = [];
    for (const s of seriesTimeMaps) {
      const val = s.byTime.get(last.time);
      if (val !== undefined) {
        items.push({
          id: s.id,
          indicatorId: s.indicatorId,
          instanceId: s.instanceId,
          label: s.label,
          value: val,
          color: s.color,
        });
      }
    }
    return {
      time: last.time,
      label: last.label,
      sessionCount: last.sessionCount,
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
      volume: last.volume,
      deliveryQty: last.deliveryQty,
      deliveryPct: last.deliveryPct,
      indicators: items,
    };
  }, [bars, seriesTimeMaps]);

  const [hovered, setHovered] = useState<CrosshairLegend | null>(null);
  const legend = hovered ?? latestLegend;

  // Build / rebuild chart
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const bg = isDark ? "#111114" : "#ffffff";
    const textColor = isDark ? "#c4c4cc" : "#4b5563";
    const gridColor = isDark ? "#1c1c22" : "#f0f2f5";
    const borderColor = isDark ? "#27272f" : "#e2e5ea";
    const upColor = isDark ? "#22c55e" : "#15803d";
    const downColor = isDark ? "#ef4444" : "#dc2626";
    const neutralRefColor = isDark ? "#71717a" : "#9ca3af";

    const initialW = Math.max(280, el.clientWidth);
    const initialH = Math.max(260, el.clientHeight || 380);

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
          bottom: showVolume ? 0.2 : 0.08,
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

    candleSeriesRef.current = candleSeries as unknown as ISeriesApi<
      SeriesType,
      Time
    >;

    const primitive = new ChartDrawingsPrimitive();
    candleSeries.attachPrimitive(primitive);
    primitiveRef.current = primitive;

    const pane0Labels = new IndicatorLabelsPrimitive(0);
    candleSeries.attachPrimitive(pane0Labels);
    pane0LabelsPrimitiveRef.current = pane0Labels;

    if (timeframe === "daily" && security.prevClose > 0) {
      candleSeries.createPriceLine({
        price: security.prevClose,
        color: neutralRefColor,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Prev C",
      });
    }

    if (show52wLines) {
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

    for (const lvl of levelLines) {
      let color = neutralRefColor;
      let lineStyle = LineStyle.Dashed;
      let lineWidth: 1 | 2 = 1;

      switch (lvl.kind) {
        case "swing_r":
          color = downColor;
          lineStyle = LineStyle.Dashed;
          lineWidth = lvl.shortLabel === "SR1" ? 2 : 1;
          break;
        case "swing_s":
          color = upColor;
          lineStyle = LineStyle.Dashed;
          lineWidth = lvl.shortLabel === "SS1" ? 2 : 1;
          break;
        case "pivot_r":
          color = downColor;
          lineStyle = LineStyle.Dotted;
          break;
        case "pivot_s":
          color = upColor;
          lineStyle = LineStyle.Dotted;
          break;
        case "cpr":
          color = isDark ? "#a78bfa" : "#7c3aed";
          lineStyle = LineStyle.Dotted;
          break;
        case "delivery":
          color = isDark ? "#fb923c" : "#ea580c";
          lineStyle = LineStyle.LargeDashed;
          break;
        case "pivot":
        default:
          color = isDark ? "#a1a1aa" : "#4b5563";
          lineStyle = LineStyle.Dotted;
          break;
      }

      const title =
        lvl.touches && lvl.touches > 1
          ? `${lvl.shortLabel} (${lvl.touches}x)`
          : lvl.shortLabel;

      candleSeries.createPriceLine({
        price: lvl.price,
        color,
        lineWidth,
        lineStyle,
        axisLabelVisible: true,
        title,
      });
    }

    if (showVolume && bars.some((b) => b.volume > 0)) {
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
                ? "rgba(34, 197, 94, 0.28)"
                : "rgba(21, 128, 61, 0.22)"
              : isDark
                ? "rgba(239, 68, 68, 0.28)"
                : "rgba(220, 38, 38, 0.22)",
        }))
      );
    }

    if (bars.length > 1) {
      chart.timeScale().fitContent();
    }

    const barByTime = new Map(bars.map((b) => [b.time, b]));
    chart.subscribeCrosshairMove((param: MouseEventParams<Time>) => {
      if (!param.point) {
        labelHoverRef.current = null;
        pane0LabelsPrimitiveRef.current?.setHover(null);
        pane1LabelsPrimitiveRef.current?.setHover(null);
      } else {
        const nextHover: IndicatorLabelHoverState = {
          pointX: param.point.x,
          pointY: param.point.y,
          paneIndex: param.paneIndex ?? 0,
          time: param.time ? String(param.time) : undefined,
          logical:
            param.logical !== undefined ? Number(param.logical) : undefined,
        };
        labelHoverRef.current = nextHover;
        pane0LabelsPrimitiveRef.current?.setHover(nextHover);
        pane1LabelsPrimitiveRef.current?.setHover(nextHover);
      }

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
      const items: LegendIndicatorItem[] = [];
      for (const s of seriesTimeMapsRef.current) {
        const val = s.byTime.get(timeStr);
        if (val !== undefined) {
          items.push({
            id: s.id,
            indicatorId: s.indicatorId,
            instanceId: s.instanceId,
            label: s.label,
            value: val,
            color: s.color,
          });
        }
      }
      setHovered({
        time: timeStr,
        label: bar.label,
        sessionCount: bar.sessionCount,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        deliveryQty: bar.deliveryQty,
        deliveryPct: bar.deliveryPct,
        indicators: items,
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
      vwapPriceLineRef.current = null;
      indicatorSeriesApisRef.current = [];
      pane1LabelsPrimitiveRef.current = null;
      pane0LabelsPrimitiveRef.current = null;
      labelHoverRef.current = null;
      primitiveRef.current = null;
      candleSeriesRef.current = null;
      chart.remove();
      chartRef.current = null;
    };
  }, [
    bars,
    timeframe,
    levelLines,
    showVolume,
    show52wLines,
    security,
    isDark,
    uiScale,
  ]);

  // Sync indicator series without rebuilding the base chart or losing pan/zoom
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart) return;

    if (vwapPriceLineRef.current && candleSeries) {
      try {
        candleSeries.removePriceLine(vwapPriceLineRef.current);
      } catch {
        // Ignore if series was already disposed
      }
      vwapPriceLineRef.current = null;
    }

    for (const api of indicatorSeriesApisRef.current) {
      try {
        chart.removeSeries(api);
      } catch {
        // Ignore if chart instance was already disposed
      }
    }
    indicatorSeriesApisRef.current = [];
    pane1LabelsPrimitiveRef.current = null;

    const upColor = isDark ? "#22c55e" : "#15803d";
    const downColor = isDark ? "#ef4444" : "#dc2626";
    const neutralRefColor = isDark ? "#71717a" : "#9ca3af";

    const renderIndicatorSeries = (
      seriesList: IndicatorSeriesOutput[],
      paneIdx: number
    ): IndicatorLabelLineInfo[] => {
      const labelLines: IndicatorLabelLineInfo[] = [];

      for (const s of seriesList) {
        if (s.data.length === 0) continue;

        const color = isDark ? s.colorDark : s.colorLight;

        // Render 1-point VWAP as a horizontal price line on the candle series
        if (s.id === "vwap" && s.data.length === 1 && candleSeries) {
          vwapPriceLineRef.current = candleSeries.createPriceLine({
            price: s.data[0].value,
            color,
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "VWAP",
          });
          labelLines.push({
            id: s.id,
            label: s.label,
            color,
            series: candleSeries,
            byTime: new Map(s.data.map((d) => [d.time, d.value])),
          });
          continue;
        }
        if (s.kind === "histogram") {
          const hist = chart.addSeries(
            HistogramSeries,
            { priceLineVisible: false },
            paneIdx
          );
          hist.setData(
            s.data.map((d) => ({
              time: d.time as Time,
              value: d.value,
              color: d.color ?? color,
            }))
          );
          indicatorSeriesApisRef.current.push(
            hist as unknown as ISeriesApi<SeriesType, Time>
          );
        } else {
          const line = chart.addSeries(
            LineSeries,
            {
              color,
              lineWidth: s.lineWidth ?? 2,
              lineStyle: toLineStyle(s.lineStyle),
              priceLineVisible: false,
              lastValueVisible: paneIdx === 0,
              crosshairMarkerVisible: true,
            },
            paneIdx
          );
          line.setData(
            s.data.map((d) => ({ time: d.time as Time, value: d.value }))
          );
          if (s.referenceLines) {
            for (const ref of s.referenceLines) {
              line.createPriceLine({
                price: ref.price,
                color:
                  ref.tone === "bull"
                    ? upColor
                    : ref.tone === "bear"
                      ? downColor
                      : neutralRefColor,
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: ref.title,
              });
            }
          }
          const lineApi = line as unknown as ISeriesApi<SeriesType, Time>;
          indicatorSeriesApisRef.current.push(lineApi);
          labelLines.push({
            id: s.id,
            label: s.label,
            color,
            series: lineApi,
            byTime: new Map(s.data.map((d) => [d.time, d.value])),
          });
        }
      }

      return labelLines;
    };

    const pane0Lines = renderIndicatorSeries(overlaySeries, 0);
    pane0LabelsPrimitiveRef.current?.setLines({
      lines: pane0Lines,
      bars,
      isDark,
      uiScale,
      hover: labelHoverRef.current,
    });

    const hasSubPane = oscillatorSeries.some((s) => s.data.length > 0);
    if (hasSubPane) {
      const pane1Lines = renderIndicatorSeries(oscillatorSeries, 1);
      if (chart.panes().length > 1) {
        const hostH = containerRef.current?.clientHeight || 380;
        chart.panes()[1].setHeight(Math.min(130, Math.floor(hostH * 0.28)));
      }
      if (pane1Lines.length > 0) {
        const pane1Labels = new IndicatorLabelsPrimitive(1);
        pane1Lines[0].series.attachPrimitive(pane1Labels);
        pane1LabelsPrimitiveRef.current = pane1Labels;
        pane1Labels.setLines({
          lines: pane1Lines,
          bars,
          isDark,
          uiScale,
          hover: labelHoverRef.current,
        });
      }
    } else if (chart.panes().length > 1) {
      chart.removePane(1);
    }
  }, [
    bars,
    timeframe,
    levelLines,
    showVolume,
    show52wLines,
    security,
    uiScale,
    overlaySeries,
    oscillatorSeries,
    isDark,
  ]);

  // Push drawing state updates without recreating chart
  useEffect(() => {
    primitiveRef.current?.setState({
      drawings,
      draft,
      selectedId: selectedDrawingId,
      bars,
      isDark,
      uiScale,
    });
  }, [drawings, draft, selectedDrawingId, bars, isDark, uiScale]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const lock = activeTool !== "cursor";
    chart.applyOptions({
      handleScroll: !lock,
      handleScale: !lock,
    });
  }, [activeTool]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Escape") {
        if (editingLegendKey) {
          setEditingLegendKey(null);
          return;
        }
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
  }, [selectedDrawingId, commitDrawings, editingLegendKey]);

  useEffect(() => {
    if (!editingLegendKey) return;
    const onOutside = (e: MouseEvent) => {
      if (
        legendEditRef.current &&
        !legendEditRef.current.contains(e.target as Node)
      ) {
        setEditingLegendKey(null);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [editingLegendKey]);

  useEffect(() => {
    const onWindowMouseUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        if (activeTool === "cursor") {
          chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
        }
      }
    };
    window.addEventListener("mouseup", onWindowMouseUp);
    return () => window.removeEventListener("mouseup", onWindowMouseUp);
  }, [activeTool]);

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
      commitDrawings((prev) => [...prev, { id, type: "hline", p1: anchor }]);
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

  const handleMouseLeave = () => {
    labelHoverRef.current = null;
    pane0LabelsPrimitiveRef.current?.setHover(null);
    pane1LabelsPrimitiveRef.current?.setHover(null);
    setHovered(null);
  };

  const barDirUp = legend ? legend.close >= legend.open : true;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-surface)]">
      {/* Compact OHLCV + Indicator Legend */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2 font-mono text-xs tabular-nums">
        {legend ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-[var(--text-muted)]">
              {legend.label ?? legend.time}
              {legend.sessionCount ? ` (${legend.sessionCount}d)` : ""}
            </span>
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
            {legend.deliveryPct != null && (
              <span>
                <span className="text-[var(--text-muted)]">Del </span>
                <span className="text-[var(--text-primary)]">
                  {legend.deliveryQty != null
                    ? `${fmtCompactQty(legend.deliveryQty)} (${legend.deliveryPct.toFixed(1)}%)`
                    : `${legend.deliveryPct.toFixed(1)}%`}
                </span>
              </span>
            )}
            {legend.indicators.map((ind) => {
              const owner = ind.indicatorId
                ? indicators.find((item) => item.id === ind.indicatorId)
                : undefined;
              const overlayInst = ind.instanceId
                ? overlayInstances.find(
                  (item) => item.instanceId === ind.instanceId
                )
                : undefined;
              const canEdit = Boolean(owner?.params?.length);
              const editKey = ind.instanceId ?? ind.id;
              const isEditing =
                canEdit && owner && editingLegendKey === editKey;
              const valueStr =
                ind.id === "obv"
                  ? `${fmtCompactQty(Math.abs(ind.value))}${ind.value < 0 ? " (-)" : ""}`
                  : fmtPrice(ind.value);

              if (!canEdit || !owner) {
                return (
                  <span key={ind.id} style={{ color: ind.color }}>
                    {ind.label} {valueStr}
                  </span>
                );
              }

              const ownerParams = overlayInst
                ? overlayInst.params
                : indicatorParamsMap[owner.id] ?? {};
              const barUnit =
                timeframe === "monthly"
                  ? "m"
                  : timeframe === "yearly"
                    ? "y"
                    : "d";

              return (
                <div
                  key={ind.id}
                  ref={isEditing ? legendEditRef : undefined}
                  className="relative inline-flex items-center"
                >
                  <button
                    type="button"
                    title={`Adjust ${getIndicatorName(owner, ownerParams)} parameters`}
                    onClick={() =>
                      setEditingLegendKey((cur) =>
                        cur === editKey ? null : editKey
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-[var(--bg-hover)] ${isEditing ? "bg-[var(--bg-hover)]" : ""
                      }`}
                    style={{ color: ind.color }}
                  >
                    <span>
                      {ind.label} {valueStr}
                    </span>
                    <SlidersHorizontal className="h-2.5 w-2.5 opacity-65" />
                  </button>

                  {isEditing && (
                    <div className="absolute top-6 left-0 z-40 w-64 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-sans shadow-xl">
                      <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          {getIndicatorName(owner, ownerParams)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[0.6875rem] text-[var(--text-muted)]">
                            Parameters
                          </span>
                          {overlayInst && (
                            <button
                              type="button"
                              title={`Remove ${getIndicatorName(owner, ownerParams)}`}
                              aria-label={`Remove ${getIndicatorName(owner, ownerParams)}`}
                              onClick={() => {
                                setEditingLegendKey(null);
                                removeOverlayInstance(overlayInst.instanceId);
                              }}
                              className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bear-bg)] hover:text-[var(--bear)]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <IndicatorParamsEditor
                        indicator={owner}
                        params={ownerParams}
                        availableBars={bars.length}
                        barUnit={barUnit}
                        onChange={(next) => {
                          if (overlayInst) {
                            updateOverlayInstanceParams(
                              overlayInst.instanceId,
                              next
                            );
                          } else {
                            setIndicatorParams(owner.id, next);
                          }
                        }}
                        onReset={() => {
                          if (overlayInst) {
                            resetOverlayInstanceParams(overlayInst.instanceId);
                          } else {
                            resetIndicatorParams(owner.id);
                          }
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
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
          {activeTool === "cursor" && (
            <span className="text-[var(--text-muted)]">
              {bars.length}{" "}
              {timeframe === "monthly"
                ? bars.length === 1
                  ? "month"
                  : "months"
                : timeframe === "yearly"
                  ? bars.length === 1
                    ? "year"
                    : "years"
                  : bars.length === 1
                    ? "session"
                    : "sessions"}{" "}
              loaded
            </span>
          )}
        </div>
      </div>

      {/* Honest Warning Banner when real data is insufficient for selected indicators */}
      {insufficientIndicators.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-1.5 text-xs text-[var(--warn)]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Insufficient{" "}
              {timeframe === "daily"
                ? "sessions"
                : timeframe === "monthly"
                  ? "monthly bars"
                  : "yearly bars"}{" "}
              for{" "}
              {insufficientIndicators
                .map((ind) => `${ind.name} (${bars.length}/${ind.minBars})`)
                .join(", ")}
              . Import more NSE trading dates to compute them.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="shrink-0 font-medium underline hover:opacity-80"
          >
            Import Dates
          </button>
        </div>
      )}

      {/* Left Drawing Tool Rail + Chart Canvas */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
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
                className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${active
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
          onMouseLeave={handleMouseLeave}
          className={`relative min-h-[260px] min-w-0 flex-1 overflow-hidden ${activeTool !== "cursor" ? "cursor-crosshair" : ""
            }`}
        />
      </div>
    </div>
  );
}
