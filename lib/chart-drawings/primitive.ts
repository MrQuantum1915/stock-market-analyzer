import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { OhlcBar } from "@/lib/bhavcopy/types";

type CanvasRenderingTarget2D = Parameters<IPrimitivePaneRenderer["draw"]>[0];
import { fmtPrice } from "@/lib/format";
import {
  FIB_LEVELS,
  resolveAnchorPoint,
  type ChartDrawing,
} from "./types";

class DrawingsPaneRenderer implements IPrimitivePaneRenderer {
  private drawings: ChartDrawing[];
  private draft: ChartDrawing | null;
  private selectedId: string | null;
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType, Time>;
  private barTimeSet: Set<string>;
  private isDark: boolean;
  private uiScale: number;

  constructor(params: {
    drawings: ChartDrawing[];
    draft: ChartDrawing | null;
    selectedId: string | null;
    chart: IChartApi;
    series: ISeriesApi<SeriesType, Time>;
    barTimeSet: Set<string>;
    isDark: boolean;
    uiScale: number;
  }) {
    this.drawings = params.drawings;
    this.draft = params.draft;
    this.selectedId = params.selectedId;
    this.chart = params.chart;
    this.series = params.series;
    this.barTimeSet = params.barTimeSet;
    this.isDark = params.isDark;
    this.uiScale = params.uiScale;
  }

  draw(target: CanvasRenderingTarget2D): void {
    target.useMediaCoordinateSpace((scope) => {
      const { context: ctx, mediaSize } = scope;
      const items = this.draft ? [...this.drawings, this.draft] : this.drawings;
      if (items.length === 0) return;

      ctx.save();
      const fontPx = Math.round(11 * this.uiScale);
      ctx.font =
        `${fontPx}px var(--font-geist-mono), ui-monospace, SFMono-Regular, monospace`;

      for (const item of items) {
        const isDraft = this.draft?.id === item.id;
        const isSelected = item.id === this.selectedId;
        const p1 = resolveAnchorPoint(
          this.chart,
          this.series,
          item.p1,
          this.barTimeSet
        );
        if (!p1) continue;

        const strokeColor =
          item.color ?? (this.isDark ? "#f4f4f5" : "#2563eb");
        const badgeTextColor = this.isDark && !item.color ? "#09090b" : "#ffffff";

        if (item.type === "hline") {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isSelected ? 2 : 1.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(0, p1.y);
          ctx.lineTo(mediaSize.width, p1.y);
          ctx.stroke();
          ctx.setLineDash([]);

          const label = fmtPrice(item.p1.price);
          const padX = 6;
          const tw = ctx.measureText(label).width + padX * 2;
          const boxX = Math.max(4, mediaSize.width - tw - 8);
          const boxY = Math.max(4, p1.y - 18);
          ctx.fillStyle = strokeColor;
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, tw, 16, 3);
          ctx.fill();
          ctx.fillStyle = badgeTextColor;
          ctx.fillText(label, boxX + padX, boxY + 11.5);
          ctx.restore();
          continue;
        }

        if (!item.p2) continue;
        const p2 = resolveAnchorPoint(
          this.chart,
          this.series,
          item.p2,
          this.barTimeSet
        );
        if (!p2) continue;

        if (item.type === "trendline") {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isSelected ? 2 : 1.5;
          if (isDraft) ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.restore();
        } else if (item.type === "ray") {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isSelected ? 2 : 1.5;
          if (isDraft) ctx.setLineDash([4, 3]);
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          let endX = p2.x;
          let endY = p2.y;
          const len = Math.hypot(dx, dy);
          if (len > 1) {
            const scale = (mediaSize.width + mediaSize.height) * 2 / len;
            endX = p1.x + dx * scale;
            endY = p1.y + dy * scale;
          }
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(endX, endY);
          ctx.stroke();
          ctx.restore();
        } else if (item.type === "rect") {
          const rx = Math.min(p1.x, p2.x);
          const ry = Math.min(p1.y, p2.y);
          const rw = Math.abs(p2.x - p1.x);
          const rh = Math.abs(p2.y - p1.y);
          ctx.save();
          ctx.fillStyle = this.isDark
            ? "rgba(255, 255, 255, 0.08)"
            : "rgba(37, 99, 235, 0.10)";
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isSelected ? 1.8 : 1.2;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
          ctx.restore();
        } else if (item.type === "measure") {
          const rx = Math.min(p1.x, p2.x);
          const ry = Math.min(p1.y, p2.y);
          const rw = Math.abs(p2.x - p1.x);
          const rh = Math.abs(p2.y - p1.y);
          const dPrice = item.p2.price - item.p1.price;
          const dPct =
            item.p1.price !== 0 ? (dPrice / item.p1.price) * 100 : 0;
          const barsCount = Math.abs(
            Math.round(item.p2.logical - item.p1.logical)
          );
          const isUp = dPrice >= 0;
          const tone = isUp
            ? this.isDark
              ? "#10b981"
              : "#15803d"
            : this.isDark
              ? "#ef4444"
              : "#dc2626";
          const fillTone = isUp
            ? this.isDark
              ? "rgba(16, 185, 129, 0.14)"
              : "rgba(21, 128, 61, 0.10)"
            : this.isDark
              ? "rgba(239, 68, 68, 0.14)"
              : "rgba(220, 38, 38, 0.10)";

          ctx.save();
          ctx.fillStyle = fillTone;
          ctx.strokeStyle = tone;
          ctx.lineWidth = isSelected ? 1.8 : 1.2;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);

          // Center diagonal arrow
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.setLineDash([]);

          const sign = dPrice >= 0 ? "+" : "";
          const label = `${sign}${fmtPrice(dPrice)} (${sign}${dPct.toFixed(2)}%) · ${barsCount}b`;
          const tw = ctx.measureText(label).width + 12;
          const lx = Math.max(4, Math.min(mediaSize.width - tw - 4, rx + rw / 2 - tw / 2));
          const ly = p2.y <= p1.y ? Math.max(4, ry - 22) : Math.min(mediaSize.height - 22, ry + rh + 6);

          ctx.fillStyle = tone;
          ctx.beginPath();
          ctx.roundRect(lx, ly, tw, 18, 4);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.fillText(label, lx + 6, ly + 12.5);
          ctx.restore();
        } else if (item.type === "fib") {
          const minX = Math.min(p1.x, p2.x);
          const maxX = Math.max(p1.x, p2.x);
          const spanW = Math.max(40, maxX - minX);
          const drawMaxX = minX + spanW;

          ctx.save();
          // Subtle shaded zone between 0.382 and 0.618
          const y382 = p1.y + (p2.y - p1.y) * 0.382;
          const y618 = p1.y + (p2.y - p1.y) * 0.618;
          ctx.fillStyle = this.isDark
            ? "rgba(255, 255, 255, 0.06)"
            : "rgba(37, 99, 235, 0.07)";
          ctx.fillRect(minX, Math.min(y382, y618), spanW, Math.abs(y618 - y382));

          for (const lvl of FIB_LEVELS) {
            const ly = p1.y + (p2.y - p1.y) * lvl;
            const lPrice =
              item.p1.price + (item.p2.price - item.p1.price) * lvl;
            const isGolden = lvl === 0.5 || lvl === 0.618;

            ctx.strokeStyle = isGolden
              ? strokeColor
              : this.isDark
                ? "rgba(156, 163, 175, 0.55)"
                : "rgba(75, 85, 99, 0.5)";
            ctx.lineWidth = isGolden ? 1.5 : 1;
            ctx.setLineDash(lvl === 0 || lvl === 1 ? [] : [4, 3]);
            ctx.beginPath();
            ctx.moveTo(minX, ly);
            ctx.lineTo(drawMaxX, ly);
            ctx.stroke();

            ctx.fillStyle = this.isDark ? "#d1d5db" : "#374151";
            const text = `${(lvl * 100).toFixed(1)}% (${fmtPrice(lPrice)})`;
            ctx.fillText(text, minX + 4, ly - 3);
          }
          ctx.restore();
        }

        if (isSelected || isDraft) {
          for (const pt of [p1, p2]) {
            ctx.save();
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      ctx.restore();
    });
  }
}

class DrawingsPaneView implements IPrimitivePaneView {
  private rendererImpl: DrawingsPaneRenderer | null = null;

  update(renderer: DrawingsPaneRenderer | null) {
    this.rendererImpl = renderer;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererImpl;
  }
}

export class ChartDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdateFn: (() => void) | null = null;
  private view = new DrawingsPaneView();

  private drawings: ChartDrawing[] = [];
  private draft: ChartDrawing | null = null;
  private selectedId: string | null = null;
  private barTimeSet = new Set<string>();
  private isDark = false;
  private uiScale = 1;

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart as IChartApi;
    this.series = param.series;
    this.requestUpdateFn = param.requestUpdate;
    this.updateAllViews();
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateFn = null;
  }

  setState(params: {
    drawings: ChartDrawing[];
    draft: ChartDrawing | null;
    selectedId: string | null;
    bars: OhlcBar[];
    isDark: boolean;
    uiScale: number;
  }): void {
    this.drawings = params.drawings;
    this.draft = params.draft;
    this.selectedId = params.selectedId;
    this.barTimeSet = new Set(params.bars.map((b) => b.time));
    this.isDark = params.isDark;
    this.uiScale = params.uiScale;
    this.updateAllViews();
    this.requestUpdateFn?.();
  }

  updateAllViews(): void {
    if (!this.chart || !this.series) {
      this.view.update(null);
      return;
    }
    this.view.update(
      new DrawingsPaneRenderer({
        drawings: this.drawings,
        draft: this.draft,
        selectedId: this.selectedId,
        chart: this.chart,
        series: this.series,
        barTimeSet: this.barTimeSet,
        isDark: this.isDark,
        uiScale: this.uiScale,
      })
    );
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }
}
