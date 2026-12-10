import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { OhlcBar } from "@/lib/bhavcopy/types";

type CanvasRenderingTarget2D = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export interface IndicatorLabelLineInfo {
  id: string;
  label: string;
  color: string;
  series: ISeriesApi<SeriesType, Time>;
  byTime: Map<string, number>;
}

export interface IndicatorLabelHoverState {
  pointX: number;
  pointY: number;
  paneIndex: number;
  time?: string;
  logical?: number;
}

interface PositionedLabel {
  id: string;
  label: string;
  color: string;
  anchorX: number;
  lineY: number;
  pillWidth: number;
  resolvedY: number;
  isClosest: boolean;
}

/**
 * Resolves overlapping vertical label centers into non-overlapping positions
 * while keeping each cluster centered around its true indicator line Y values.
 */
function resolveVerticalPositions(
  targets: number[],
  step: number,
  minY: number,
  maxY: number
): number[] {
  const n = targets.length;
  if (n === 0) return [];
  if (minY >= maxY) return targets.map(() => (minY + maxY) / 2);

  const effectiveStep =
    n > 1 && (n - 1) * step > maxY - minY
      ? Math.max(8, (maxY - minY) / (n - 1))
      : step;

  interface Cluster {
    indices: number[];
    center: number;
  }

  const clampCluster = (c: Cluster) => {
    const half = ((c.indices.length - 1) * effectiveStep) / 2;
    const low = minY + half;
    const high = maxY - half;
    if (low > high) {
      c.center = (minY + maxY) / 2;
    } else {
      c.center = Math.max(low, Math.min(high, c.center));
    }
  };

  const clusters: Cluster[] = targets.map((t, idx) => {
    const c: Cluster = { indices: [idx], center: t };
    clampCluster(c);
    return c;
  });

  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < clusters.length - 1; i++) {
      const a = clusters[i];
      const b = clusters[i + 1];
      const aLast = a.center + ((a.indices.length - 1) * effectiveStep) / 2;
      const bFirst = b.center - ((b.indices.length - 1) * effectiveStep) / 2;
      if (aLast + effectiveStep > bFirst + 0.01) {
        const total = a.indices.length + b.indices.length;
        const combined: Cluster = {
          indices: [...a.indices, ...b.indices],
          center:
            (a.center * a.indices.length + b.center * b.indices.length) / total,
        };
        clampCluster(combined);
        clusters.splice(i, 2, combined);
        merged = true;
        break;
      }
    }
  }

  const resolved = new Array<number>(n);
  for (const c of clusters) {
    const start = c.center - ((c.indices.length - 1) * effectiveStep) / 2;
    for (let k = 0; k < c.indices.length; k++) {
      resolved[c.indices[k]] = start + k * effectiveStep;
    }
  }
  return resolved;
}

class IndicatorLabelsPaneRenderer implements IPrimitivePaneRenderer {
  private paneIndex: number;
  private lines: IndicatorLabelLineInfo[];
  private hover: IndicatorLabelHoverState | null;
  private bars: OhlcBar[];
  private barTimeSet: Set<string>;
  private chart: IChartApi;
  private isDark: boolean;
  private uiScale: number;

  constructor(params: {
    paneIndex: number;
    lines: IndicatorLabelLineInfo[];
    hover: IndicatorLabelHoverState | null;
    bars: OhlcBar[];
    barTimeSet: Set<string>;
    chart: IChartApi;
    isDark: boolean;
    uiScale: number;
  }) {
    this.paneIndex = params.paneIndex;
    this.lines = params.lines;
    this.hover = params.hover;
    this.bars = params.bars;
    this.barTimeSet = params.barTimeSet;
    this.chart = params.chart;
    this.isDark = params.isDark;
    this.uiScale = params.uiScale;
  }

  draw(target: CanvasRenderingTarget2D): void {
    if (!this.hover || this.lines.length === 0 || this.bars.length === 0) {
      return;
    }

    target.useMediaCoordinateSpace((scope) => {
      const { context: ctx, mediaSize } = scope;
      const hover = this.hover;
      if (!hover || mediaSize.width <= 0 || mediaSize.height <= 0) return;

      // Resolve the anchor bar time from crosshair time or clamped logical index
      let anchorTime: string | undefined;
      if (hover.time && this.barTimeSet.has(hover.time)) {
        anchorTime = hover.time;
      } else if (hover.logical !== undefined && Number.isFinite(hover.logical)) {
        const idx = Math.max(
          0,
          Math.min(this.bars.length - 1, Math.round(hover.logical))
        );
        anchorTime = this.bars[idx]?.time;
      } else {
        anchorTime = this.bars[this.bars.length - 1]?.time;
      }
      if (!anchorTime) return;

      let anchorX = this.chart
        .timeScale()
        .timeToCoordinate(anchorTime as Time);
      if (anchorX === null && hover.logical !== undefined) {
        const idx = Math.max(
          0,
          Math.min(this.bars.length - 1, Math.round(hover.logical))
        );
        anchorX = this.chart.timeScale().logicalToCoordinate(idx as Logical);
      }
      if (
        anchorX === null ||
        anchorX < -4 ||
        anchorX > mediaSize.width + 4
      ) {
        return;
      }

      const fontPx = Math.max(9, Math.round(10.5 * this.uiScale));
      const pillHeight = Math.max(14, Math.round(16 * this.uiScale));
      const dotRadius = Math.max(2, 2.5 * this.uiScale);
      const padLeft = Math.round(5 * this.uiScale);
      const dotGap = Math.round(4 * this.uiScale);
      const padRight = Math.round(6 * this.uiScale);
      const horizOffset = Math.round(10 * this.uiScale);
      const edgePad = 4;

      ctx.save();
      ctx.font = `600 ${fontPx}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;

      const candidates: PositionedLabel[] = [];
      for (const line of this.lines) {
        const val = line.byTime.get(anchorTime);
        if (val === undefined) continue;

        const y = line.series.priceToCoordinate(val);
        if (y === null || !Number.isFinite(y)) continue;
        if (y < -16 || y > mediaSize.height + 16) continue;

        const textWidth = ctx.measureText(line.label).width;
        const pillWidth =
          padLeft + dotRadius * 2 + dotGap + textWidth + padRight;

        candidates.push({
          id: line.id,
          label: line.label,
          color: line.color,
          anchorX,
          lineY: y,
          pillWidth,
          resolvedY: y,
          isClosest: false,
        });
      }

      if (candidates.length === 0) {
        ctx.restore();
        return;
      }

      // Highlight the indicator line closest to the pointer in this pane
      if (hover.paneIndex === this.paneIndex) {
        let bestIdx = -1;
        let bestDist = 18;
        for (let i = 0; i < candidates.length; i++) {
          const d = Math.abs(candidates[i].lineY - hover.pointY);
          if (d <= bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          candidates[bestIdx].isClosest = true;
        }
      }

      candidates.sort((a, b) => a.lineY - b.lineY || a.id.localeCompare(b.id));

      const minCenterY = edgePad + pillHeight / 2;
      const maxCenterY = mediaSize.height - edgePad - pillHeight / 2;
      const step = pillHeight + 3;
      const resolvedCenters = resolveVerticalPositions(
        candidates.map((c) => c.lineY),
        step,
        minCenterY,
        maxCenterY
      );

      let maxPillWidth = 0;
      for (let i = 0; i < candidates.length; i++) {
        candidates[i].resolvedY = resolvedCenters[i];
        if (candidates[i].pillWidth > maxPillWidth) {
          maxPillWidth = candidates[i].pillWidth;
        }
      }

      // Place pills on the right of the crosshair by default, flipping left near the right price axis
      const placeOnLeft =
        anchorX + horizOffset + maxPillWidth + edgePad > mediaSize.width;

      const bgDefault = this.isDark
        ? "rgba(17, 17, 20, 0.86)"
        : "rgba(255, 255, 255, 0.92)";
      const bgActive = this.isDark
        ? "rgba(24, 24, 29, 0.96)"
        : "rgba(255, 255, 255, 0.98)";
      const textColor = this.isDark ? "#f4f4f5" : "#111318";

      for (const item of candidates) {
        const rawPillX = placeOnLeft
          ? item.anchorX - horizOffset - item.pillWidth
          : item.anchorX + horizOffset;
        const pillX = Math.max(
          edgePad,
          Math.min(mediaSize.width - item.pillWidth - edgePad, rawPillX)
        );
        const pillY = item.resolvedY - pillHeight / 2;

        // Draw dot on the indicator line at the anchor X
        ctx.save();
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(
          item.anchorX,
          item.lineY,
          item.isClosest ? dotRadius + 1 : dotRadius,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Draw subtle leader line from the point on the curve to the label pill
        const nearEdgeX = placeOnLeft ? pillX + item.pillWidth : pillX;
        const clampedLineY = Math.max(
          2,
          Math.min(mediaSize.height - 2, item.lineY)
        );
        ctx.globalAlpha = item.isClosest ? 0.85 : 0.5;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(item.anchorX, clampedLineY);
        ctx.lineTo(nearEdgeX, item.resolvedY);
        ctx.stroke();
        ctx.restore();

        // Draw label pill
        ctx.save();
        ctx.shadowColor = this.isDark
          ? "rgba(0, 0, 0, 0.32)"
          : "rgba(0, 0, 0, 0.08)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 1;
        ctx.fillStyle = item.isClosest ? bgActive : bgDefault;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, item.pillWidth, pillHeight, 4);
        ctx.fill();
        ctx.restore();

        // Pill border
        ctx.save();
        ctx.globalAlpha = item.isClosest ? 0.95 : 0.55;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.isClosest ? 1.25 : 1;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, item.pillWidth, pillHeight, 4);
        ctx.stroke();
        ctx.restore();

        // Color dot inside pill
        const dotX = pillX + padLeft + dotRadius;
        const dotY = item.resolvedY;
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(dotX, dotY, dotRadius, 0, Math.PI * 2);
        ctx.fill();

        // Label text
        ctx.fillStyle = textColor;
        ctx.textBaseline = "middle";
        ctx.fillText(
          item.label,
          dotX + dotRadius + dotGap,
          item.resolvedY + 0.5
        );
      }

      ctx.restore();
    });
  }
}

class IndicatorLabelsPaneView implements IPrimitivePaneView {
  private rendererImpl: IndicatorLabelsPaneRenderer | null = null;

  update(renderer: IndicatorLabelsPaneRenderer | null) {
    this.rendererImpl = renderer;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererImpl;
  }
}

export class IndicatorLabelsPrimitive implements ISeriesPrimitive<Time> {
  private paneIndex: number;
  private chart: IChartApi | null = null;
  private requestUpdateFn: (() => void) | null = null;
  private view = new IndicatorLabelsPaneView();

  private lines: IndicatorLabelLineInfo[] = [];
  private hover: IndicatorLabelHoverState | null = null;
  private bars: OhlcBar[] = [];
  private barTimeSet = new Set<string>();
  private isDark = false;
  private uiScale = 1;

  constructor(paneIndex: number) {
    this.paneIndex = paneIndex;
  }

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart as IChartApi;
    this.requestUpdateFn = param.requestUpdate;
    this.updateAllViews();
  }

  detached(): void {
    this.chart = null;
    this.requestUpdateFn = null;
  }

  setLines(params: {
    lines: IndicatorLabelLineInfo[];
    bars: OhlcBar[];
    isDark: boolean;
    uiScale: number;
    hover: IndicatorLabelHoverState | null;
  }): void {
    this.lines = params.lines;
    this.bars = params.bars;
    this.barTimeSet = new Set(params.bars.map((b) => b.time));
    this.isDark = params.isDark;
    this.uiScale = params.uiScale;
    this.hover = params.hover;
    this.updateAllViews();
    this.requestUpdateFn?.();
  }

  setHover(hover: IndicatorLabelHoverState | null): void {
    this.hover = hover;
    this.updateAllViews();
    this.requestUpdateFn?.();
  }

  updateAllViews(): void {
    if (!this.chart) {
      this.view.update(null);
      return;
    }
    this.view.update(
      new IndicatorLabelsPaneRenderer({
        paneIndex: this.paneIndex,
        lines: this.lines,
        hover: this.hover,
        bars: this.bars,
        barTimeSet: this.barTimeSet,
        chart: this.chart,
        isDark: this.isDark,
        uiScale: this.uiScale,
      })
    );
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view];
  }
}
