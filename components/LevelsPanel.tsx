"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff, Layers, X } from "lucide-react";
import type { ChartTimeframe } from "@/lib/bhavcopy/timeframe";
import { fmtPct, fmtPrice } from "@/lib/format";
import type {
  ComputedLevelsReport,
  LevelGroupId,
  PriceLevel,
} from "@/lib/indicators/levels";

interface LevelsPanelProps {
  report: ComputedLevelsReport;
  timeframe: ChartTimeframe;
  showLinesOnChart: boolean;
  onToggleShowLinesOnChart: (next: boolean) => void;
  activeGroups: LevelGroupId[];
  onToggleGroup: (group: LevelGroupId) => void;
  onClose: () => void;
}

type LadderFilter = "all" | "swing" | "pivots" | "delivery";

const CHART_LAYER_OPTIONS: {
  id: LevelGroupId;
  label: string;
}[] = [
  { id: "swing_r", label: "Resistance" },
  { id: "swing_s", label: "Support" },
  { id: "pivots", label: "Pivots" },
  { id: "cpr", label: "CPR" },
  { id: "delivery", label: "Delivery" },
];

function badgeToneClass(level: PriceLevel): string {
  switch (level.kind) {
    case "swing_r":
    case "pivot_r":
    case "week52_h":
      return "bg-[var(--bear-bg)] text-[var(--bear)]";
    case "swing_s":
    case "pivot_s":
    case "week52_l":
      return "bg-[var(--bull-bg)] text-[var(--bull)]";
    case "delivery":
      return "bg-[var(--accent-bg)] text-[var(--text-primary)]";
    case "cpr":
    case "pivot":
    default:
      return "bg-[var(--bg-muted)] text-[var(--text-secondary)]";
  }
}

export function LevelsPanel({
  report,
  timeframe,
  showLinesOnChart,
  onToggleShowLinesOnChart,
  activeGroups,
  onToggleGroup,
  onClose,
}: LevelsPanelProps) {
  const [filter, setFilter] = useState<LadderFilter>("all");

  const unitLabel =
    timeframe === "monthly" ? "m" : timeframe === "yearly" ? "y" : "d";

  const filteredLevels = useMemo(() => {
    return report.allLevels.filter((lvl) => {
      if (filter === "all") return true;
      if (filter === "swing")
        return lvl.group === "swing_r" || lvl.group === "swing_s";
      if (filter === "pivots") return lvl.group === "pivots" || lvl.group === "cpr";
      if (filter === "delivery") return lvl.group === "delivery";
      return true;
    });
  }, [report.allLevels, filter]);

  const { aboveLevels, atOrBelowLevels } = useMemo(() => {
    const above: PriceLevel[] = [];
    const below: PriceLevel[] = [];
    for (const lvl of filteredLevels) {
      if (lvl.price > report.currentPrice) above.push(lvl);
      else below.push(lvl);
    }
    return { aboveLevels: above, atOrBelowLevels: below };
  }, [filteredLevels, report.currentPrice]);

  const cprBadge = useMemo(() => {
    if (!report.pivots) return null;
    const w = report.pivots.cprWidthPct;
    if (w <= 0.45) return `${w.toFixed(2)}% · Narrow`;
    if (w >= 1.25) return `${w.toFixed(2)}% · Wide`;
    return `${w.toFixed(2)}%`;
  }, [report.pivots]);

  return (
    <aside className="flex h-80 shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:h-full lg:w-[19rem] lg:border-t-0 lg:border-l">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Key Levels
          </span>
          <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[0.625rem] text-[var(--text-muted)]">
            {report.barCount}
            {unitLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close levels panel"
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Chart Overlay Layer Toggles */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[0.625rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Chart Lines
          </span>
          <button
            type="button"
            onClick={() => onToggleShowLinesOnChart(!showLinesOnChart)}
            className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.6875rem] font-medium transition-colors ${
              showLinesOnChart
                ? "bg-[var(--bull-bg)] text-[var(--bull)]"
                : "bg-[var(--bg-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {showLinesOnChart ? (
              <>
                <Eye className="h-3 w-3" />
                <span>Showing</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3 w-3" />
                <span>Hidden</span>
              </>
            )}
          </button>
        </div>
        <div
          className={`flex flex-wrap gap-1 transition-opacity ${
            showLinesOnChart ? "" : "opacity-55"
          }`}
        >
          {CHART_LAYER_OPTIONS.map((opt) => {
            const enabled = activeGroups.includes(opt.id);
            const disabled =
              (opt.id === "swing_r" || opt.id === "swing_s") &&
              !report.swingAvailable;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                title={
                  disabled
                    ? `Needs at least ${report.minBarsForSwing} bars`
                    : `Toggle ${opt.label} lines on chart`
                }
                onClick={() => {
                  if (!showLinesOnChart) onToggleShowLinesOnChart(true);
                  onToggleGroup(opt.id);
                }}
                className={`rounded px-2 py-0.5 text-[0.6875rem] font-medium transition-colors ${
                  disabled
                    ? "border border-[var(--border-subtle)] text-[var(--text-muted)] opacity-40"
                    : enabled && showLinesOnChart
                      ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Nearest R / S & R:R Summary */}
      <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-[var(--border-subtle)] px-3 py-2 font-mono text-xs tabular-nums">
        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5">
          <div className="text-[0.625rem] font-sans text-[var(--text-muted)]">
            Nearest Resistance
          </div>
          {report.nearestResistance ? (
            <div className="mt-0.5 flex items-baseline justify-between gap-1">
              <span className="font-semibold text-[var(--bear)]">
                {fmtPrice(report.nearestResistance.price)}
              </span>
              <span className="text-[0.6875rem] text-[var(--text-muted)]">
                {fmtPct(report.nearestResistance.distancePct)}
              </span>
            </div>
          ) : (
            <div className="mt-0.5 text-[var(--text-muted)]">—</div>
          )}
        </div>

        <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5">
          <div className="text-[0.625rem] font-sans text-[var(--text-muted)]">
            Nearest Support
          </div>
          {report.nearestSupport ? (
            <div className="mt-0.5 flex items-baseline justify-between gap-1">
              <span className="font-semibold text-[var(--bull)]">
                {fmtPrice(report.nearestSupport.price)}
              </span>
              <span className="text-[0.6875rem] text-[var(--text-muted)]">
                {fmtPct(report.nearestSupport.distancePct)}
              </span>
            </div>
          ) : (
            <div className="mt-0.5 text-[var(--text-muted)]">—</div>
          )}
        </div>

        {(report.riskRewardRatio !== null || cprBadge) && (
          <div className="col-span-2 flex items-center justify-between text-[0.6875rem] text-[var(--text-muted)]">
            <span>
              R:R{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                {report.riskRewardRatio !== null
                  ? `${report.riskRewardRatio.toFixed(2)} : 1`
                  : "—"}
              </span>
            </span>
            {cprBadge && (
              <span>
                CPR{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {cprBadge}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Honest Data Notice for Swing S/R */}
      {!report.swingAvailable && (
        <div className="shrink-0 border-b border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-1.5 text-[0.6875rem] text-[var(--warn)]">
          Swing S/R needs {report.minBarsForSwing}+ bars ({report.barCount}/
          {report.minBarsForSwing}). Showing Floor Pivots, CPR &amp; Delivery
          levels.
        </div>
      )}

      {/* Ladder Filter Tabs */}
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2.5 py-1.5">
        {(
          [
            ["all", "All"],
            ["swing", "Swing"],
            ["pivots", "Pivots"],
            ["delivery", "Delivery"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded px-2 py-0.5 text-[0.6875rem] font-medium transition-colors ${
              filter === k
                ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Price Ladder (High -> Low with CMP divider) */}
      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/50">
        {filteredLevels.length === 0 ? (
          <div className="p-4 text-center text-xs text-[var(--text-muted)]">
            No levels available in this category.
          </div>
        ) : (
          <>
            {aboveLevels.map((lvl) => (
              <LevelRow key={lvl.id} level={lvl} />
            ))}

            <div className="sticky top-0 bottom-0 z-10 flex items-center justify-between border-y border-[var(--border-strong)] bg-[var(--bg-muted)] px-3 py-1.5 font-mono text-xs font-semibold tabular-nums">
              <span className="text-[0.6875rem] uppercase tracking-wider text-[var(--text-secondary)]">
                Current Close
              </span>
              <span className="text-[var(--text-primary)]">
                ₹{fmtPrice(report.currentPrice)}
              </span>
            </div>

            {atOrBelowLevels.map((lvl) => (
              <LevelRow key={lvl.id} level={lvl} />
            ))}
          </>
        )}
      </div>
    </aside>
  );
}

function LevelRow({ level }: { level: PriceLevel }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)]">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold ${badgeToneClass(level)}`}
          >
            {level.shortLabel}
          </span>
          <span className="truncate font-medium text-[var(--text-primary)]">
            {level.label}
          </span>
        </div>
        {(level.detail || level.strength !== undefined) && (
          <div className="mt-0.5 flex items-center gap-2 text-[0.6875rem] text-[var(--text-muted)]">
            {level.detail && <span className="truncate">{level.detail}</span>}
            {level.strength !== undefined && (
              <span className="shrink-0 font-mono">
                · {level.strength}%
              </span>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 text-right font-mono tabular-nums">
        <div className="font-semibold text-[var(--text-primary)]">
          {fmtPrice(level.price)}
        </div>
        <div
          className={`text-[0.6875rem] ${
            level.distancePct > 0
              ? "text-[var(--bear)]"
              : level.distancePct < 0
                ? "text-[var(--bull)]"
                : "text-[var(--text-muted)]"
          }`}
        >
          {fmtPct(level.distancePct)}
        </div>
      </div>
    </div>
  );
}
