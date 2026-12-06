import type { IChartApi, ISeriesApi, Logical, SeriesType, Time } from "lightweight-charts";
import type { OhlcBar } from "@/lib/bhavcopy/types";

export type DrawingToolType =
  | "cursor"
  | "trendline"
  | "ray"
  | "hline"
  | "rect"
  | "measure"
  | "fib";

export interface ChartAnchor {
  time?: string;
  logical: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  type: Exclude<DrawingToolType, "cursor">;
  p1: ChartAnchor;
  p2?: ChartAnchor;
  color?: string;
}

const STORAGE_KEY = "mb-chart-drawings-v1";

export function loadDrawingsForSecurity(securityId: string): ChartDrawing[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, ChartDrawing[]>;
    return parsed[securityId] ?? [];
  } catch {
    return [];
  }
}

export function saveDrawingsForSecurity(
  securityId: string,
  drawings: ChartDrawing[]
): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, ChartDrawing[]>) : {};
    if (drawings.length === 0) {
      delete parsed[securityId];
    } else {
      parsed[securityId] = drawings;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

export function resolveAnchorPoint(
  chart: IChartApi,
  series: ISeriesApi<SeriesType, Time>,
  anchor: ChartAnchor,
  barTimeSet: Set<string>
): { x: number; y: number } | null {
  const y = series.priceToCoordinate(anchor.price);
  if (y === null) return null;

  let x: number | null = null;
  if (anchor.time && barTimeSet.has(anchor.time)) {
    x = chart.timeScale().timeToCoordinate(anchor.time as Time);
  }
  if (x === null) {
    x = chart.timeScale().logicalToCoordinate(anchor.logical as Logical);
  }
  if (x === null) return null;
  return { x, y };
}

export function coordinateToAnchor(
  chart: IChartApi,
  series: ISeriesApi<SeriesType, Time>,
  x: number,
  y: number,
  bars: OhlcBar[]
): ChartAnchor | null {
  const price = series.coordinateToPrice(y);
  const logical = chart.timeScale().coordinateToLogical(x);
  if (price === null || logical === null) return null;
  const idx = Math.round(logical);
  const time = idx >= 0 && idx < bars.length ? bars[idx].time : undefined;
  return {
    time,
    logical,
    price: Number(price),
  };
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToRay(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, ((px - x1) * dx + (py - y1) * dy) / lenSq);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function findDrawingAtPoint(
  px: number,
  py: number,
  drawings: ChartDrawing[],
  chart: IChartApi,
  series: ISeriesApi<SeriesType, Time>,
  barTimeSet: Set<string>
): { drawing: ChartDrawing; handle?: "p1" | "p2" } | null {
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    const p1 = resolveAnchorPoint(chart, series, d.p1, barTimeSet);
    if (!p1) continue;

    if (d.type === "hline") {
      if (Math.abs(py - p1.y) <= 7) {
        return { drawing: d, handle: "p1" };
      }
      continue;
    }

    if (!d.p2) continue;
    const p2 = resolveAnchorPoint(chart, series, d.p2, barTimeSet);
    if (!p2) continue;

    if (Math.hypot(px - p1.x, py - p1.y) <= 8) {
      return { drawing: d, handle: "p1" };
    }
    if (Math.hypot(px - p2.x, py - p2.y) <= 8) {
      return { drawing: d, handle: "p2" };
    }

    if (d.type === "trendline") {
      if (distToSegment(px, py, p1.x, p1.y, p2.x, p2.y) <= 7) {
        return { drawing: d };
      }
    } else if (d.type === "ray") {
      if (distToRay(px, py, p1.x, p1.y, p2.x, p2.y) <= 7) {
        return { drawing: d };
      }
    } else if (d.type === "rect" || d.type === "measure") {
      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y);
      const maxY = Math.max(p1.y, p2.y);
      if (px >= minX - 5 && px <= maxX + 5 && py >= minY - 5 && py <= maxY + 5) {
        return { drawing: d };
      }
    } else if (d.type === "fib") {
      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      if (px >= minX - 6 && px <= maxX + 6) {
        const minY = Math.min(p1.y, p2.y);
        const maxY = Math.max(p1.y, p2.y);
        for (const lvl of FIB_LEVELS) {
          const ly = p1.y + (p2.y - p1.y) * lvl;
          if (Math.abs(py - ly) <= 6) return { drawing: d };
        }
        if (py >= minY && py <= maxY) return { drawing: d };
      }
    }
  }
  return null;
}
