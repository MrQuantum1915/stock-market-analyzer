"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Eye, EyeOff, Layers, Sigma, X } from "lucide-react";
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
  onOpenGuide: () => void;
  onClose: () => void;
}

type LadderFilter = "all" | "swing" | "pivots" | "delivery";

const CHART_LAYER_OPTIONS: {
  id: LevelGroupId;
  shortLabel: string;
  label: string;
  swatchClass: string;
}[] = [
  {
    id: "swing_r",
    shortLabel: "Res",
    label: "Swing Resistance",
    swatchClass: "bg-[var(--bear)]",
  },
  {
    id: "swing_s",
    shortLabel: "Sup",
    label: "Swing Support",
    swatchClass: "bg-[var(--bull)]",
  },
  {
    id: "delivery",
    shortLabel: "Del",
    label: "Delivery Anchors",
    swatchClass: "bg-[#ea580c] dark:bg-[#fb923c]",
  },
  {
    id: "pivots",
    shortLabel: "Piv",
    label: "Floor Pivots",
    swatchClass: "bg-[#6b7280] dark:bg-[#a1a1aa]",
  },
  {
    id: "cpr",
    shortLabel: "CPR",
    label: "Central Pivot Range",
    swatchClass: "bg-[#7c3aed] dark:bg-[#a78bfa]",
  },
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
      return "bg-orange-500/12 text-[#c2410c] dark:bg-orange-400/15 dark:text-[#fb923c]";
    case "cpr":
      return "bg-violet-500/12 text-[#6d28d9] dark:bg-violet-400/15 dark:text-[#a78bfa]";
    case "pivot":
    default:
      return "bg-[var(--bg-muted)] text-[var(--text-secondary)]";
  }
}

function formatSubDetail(level: PriceLevel): string | null {
  if (level.group === "pivots" && level.detail?.startsWith("From ")) {
    return null;
  }
  if (level.touches && level.touches > 0) {
    return level.touches === 1 ? "1 peak/trough" : `${level.touches}× tested`;
  }
  return level.detail ?? null;
}

export function LevelsPanel({
  report,
  timeframe,
  showLinesOnChart,
  onToggleShowLinesOnChart,
  activeGroups,
  onToggleGroup,
  onOpenGuide,
  onClose,
}: LevelsPanelProps) {
  const [filter, setFilter] = useState<LadderFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const unitLabel =
    timeframe === "monthly" ? "m" : timeframe === "yearly" ? "y" : "d";

  const counts = useMemo(() => {
    let swing = 0;
    let pivots = 0;
    let delivery = 0;
    for (const lvl of report.allLevels) {
      if (lvl.group === "swing_r" || lvl.group === "swing_s") swing++;
      else if (lvl.group === "pivots" || lvl.group === "cpr") pivots++;
      else if (lvl.group === "delivery") delivery++;
    }
    return { all: report.allLevels.length, swing, pivots, delivery };
  }, [report.allLevels]);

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

  const rangePositionPct = useMemo(() => {
    const s = report.nearestSupport;
    const r = report.nearestResistance;
    if (!s || !r || r.price <= s.price) return null;
    const pct = ((report.currentPrice - s.price) / (r.price - s.price)) * 100;
    return Math.max(4, Math.min(96, pct));
  }, [report.currentPrice, report.nearestSupport, report.nearestResistance]);

  const cprLabel = useMemo(() => {
    if (!report.pivots) return null;
    const w = report.pivots.cprWidthPct;
    if (w <= 0.45) return `Narrow ${w.toFixed(2)}%`;
    if (w >= 1.25) return `Wide ${w.toFixed(2)}%`;
    return `${w.toFixed(2)}%`;
  }, [report.pivots]);

  const handleCopyPrice = async (level: PriceLevel) => {
    try {
      await navigator.clipboard.writeText(String(level.price));
      setCopiedId(level.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1200);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <aside className="flex h-88 shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:h-full lg:w-[20.5rem] lg:border-t-0 lg:border-l">
      {/* Compact Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Key Levels
          </span>
          <span
            title={`Calculated across ${report.barCount} loaded ${timeframe} bars`}
            className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--text-muted)]"
          >
            {report.barCount}
            {unitLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenGuide}
            className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[0.6875rem] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <Sigma className="h-3.5 w-3.5" />
            <span>Formulas</span>
          </button>
          <span className="h-4 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
          <button
            type="button"
            onClick={onClose}
            title="Close Key Levels panel"
            aria-label="Close levels panel"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 text-[var(--text-secondary)] transition-colors hover:border-[var(--bear)]/40 hover:bg-[var(--bear-bg)] hover:text-[var(--bear)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Borderless Two-Column Support / Resistance Strip + Track */}
      <div className="shrink-0 space-y-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[0.6875rem] text-[var(--text-muted)]">
              <span>Support</span>
              {report.nearestSupport && (
                <span className="font-mono font-medium text-[var(--bull)]">
                  {report.nearestSupport.shortLabel}
                </span>
              )}
            </div>
            {report.nearestSupport ? (
              <div className="mt-0.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-[0.8125rem] font-semibold text-[var(--bull)]">
                  ₹{fmtPrice(report.nearestSupport.price)}
                </span>
                <span className="text-[0.6875rem] text-[var(--text-muted)]">
                  {fmtPct(report.nearestSupport.distancePct)}
                </span>
              </div>
            ) : (
              <div className="mt-0.5 text-xs text-[var(--text-muted)]">—</div>
            )}
          </div>

          <div className="min-w-0 text-right">
            <div className="flex items-center justify-end gap-1.5 text-[0.6875rem] text-[var(--text-muted)]">
              {report.nearestResistance && (
                <span className="font-mono font-medium text-[var(--bear)]">
                  {report.nearestResistance.shortLabel}
                </span>
              )}
              <span>Resistance</span>
            </div>
            {report.nearestResistance ? (
              <div className="mt-0.5 flex items-baseline justify-end gap-1.5 font-mono tabular-nums">
                <span className="text-[0.6875rem] text-[var(--text-muted)]">
                  {fmtPct(report.nearestResistance.distancePct)}
                </span>
                <span className="text-[0.8125rem] font-semibold text-[var(--bear)]">
                  ₹{fmtPrice(report.nearestResistance.price)}
                </span>
              </div>
            ) : (
              <div className="mt-0.5 text-xs text-[var(--text-muted)]">—</div>
            )}
          </div>
        </div>

        {rangePositionPct !== null && (
          <div className="relative h-1 w-full rounded-full bg-[var(--bg-muted)]">
            <div
              className="h-full rounded-l-full bg-[var(--bull)]/45"
              style={{ width: `${rangePositionPct}%` }}
            />
            <div
              title={`Current close sits ${rangePositionPct.toFixed(0)}% between Support and Resistance`}
              className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-surface)] bg-[var(--text-primary)]"
              style={{ left: `${rangePositionPct}%` }}
            />
          </div>
        )}

        {(report.riskRewardRatio !== null || cprLabel) && (
          <div className="flex items-center justify-between text-[0.6875rem] text-[var(--text-muted)]">
            <span>
              R:R{" "}
              <span
                className={`font-mono font-semibold ${
                  report.riskRewardRatio !== null && report.riskRewardRatio >= 1.5
                    ? "text-[var(--bull)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {report.riskRewardRatio !== null
                  ? `${report.riskRewardRatio.toFixed(2)} : 1`
                  : "—"}
              </span>
            </span>
            {cprLabel && (
              <span>
                CPR{" "}
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {cprLabel}
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Single-Row Chart Line Toggles */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <div className="flex flex-1 items-center gap-1 overflow-x-auto">
          {CHART_LAYER_OPTIONS.map((opt) => {
            const enabled = activeGroups.includes(opt.id);
            const disabled =
              (opt.id === "swing_r" || opt.id === "swing_s") &&
              !report.swingAvailable;
            const activeOnChart = enabled && showLinesOnChart && !disabled;

            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                title={
                  disabled
                    ? `Needs at least ${report.minBarsForSwing} loaded bars`
                    : `${enabled ? "Hide" : "Show"} ${opt.label} lines on chart`
                }
                onClick={() => {
                  if (!showLinesOnChart) onToggleShowLinesOnChart(true);
                  onToggleGroup(opt.id);
                }}
                className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[0.6875rem] transition-colors ${
                  disabled
                    ? "text-[var(--text-muted)] opacity-35"
                    : activeOnChart
                      ? "bg-[var(--bg-muted)] font-medium text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${opt.swatchClass} ${
                    activeOnChart ? "opacity-100" : "opacity-35"
                  }`}
                />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onToggleShowLinesOnChart(!showLinesOnChart)}
          title={showLinesOnChart ? "Hide all level lines" : "Show level lines"}
          aria-label={showLinesOnChart ? "Hide level lines" : "Show level lines"}
          className={`flex shrink-0 items-center justify-center rounded p-1 transition-colors ${
            showLinesOnChart
              ? "text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
          }`}
        >
          {showLinesOnChart ? (
            <Eye className="h-3.5 w-3.5" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Underline Filter Tabs */}
      <div className="flex shrink-0 border-b border-[var(--border-subtle)] px-3">
        {(
          [
            ["all", `All (${counts.all})`],
            ["swing", `Swing (${counts.swing})`],
            ["pivots", `Pivots (${counts.pivots})`],
            ["delivery", `Deliv (${counts.delivery})`],
          ] as const
        ).map(([k, label]) => {
          const active = filter === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`-mb-px flex-1 border-b-2 py-1.5 text-center text-[0.6875rem] transition-colors ${
                active
                  ? "border-[var(--text-primary)] font-semibold text-[var(--text-primary)]"
                  : "border-transparent font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {!report.swingAvailable && (
        <div className="shrink-0 border-b border-[var(--warn-border)] bg-[var(--warn-bg)] px-3.5 py-1.5 text-[0.6875rem] text-[var(--warn)]">
          Load {report.minBarsForSwing}+ bars to unlock Swing S/R ({report.barCount}/
          {report.minBarsForSwing}).
        </div>
      )}

      {/* Clean Price Ladder */}
      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/40">
        {filteredLevels.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--text-muted)]">
            No levels in this category yet.
          </div>
        ) : (
          <>
            {filter === "pivots" && report.pivots && (
              <div className="bg-[var(--bg-canvas)] px-3.5 py-1 text-[0.6875rem] text-[var(--text-muted)]">
                From latest bar:{" "}
                <span className="font-mono text-[var(--text-primary)]">
                  {report.pivots.refDate}
                </span>
              </div>
            )}

            {aboveLevels.map((lvl) => (
              <LevelRow
                key={lvl.id}
                level={lvl}
                copied={copiedId === lvl.id}
                onCopy={() => void handleCopyPrice(lvl)}
              />
            ))}

            <div className="sticky top-0 bottom-0 z-10 flex items-center justify-between border-y border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-1.5 font-mono tabular-nums">
              <span className="font-sans text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Close
              </span>
              <span className="text-xs font-bold text-[var(--text-primary)]">
                ₹{fmtPrice(report.currentPrice)}
              </span>
            </div>

            {atOrBelowLevels.map((lvl) => (
              <LevelRow
                key={lvl.id}
                level={lvl}
                copied={copiedId === lvl.id}
                onCopy={() => void handleCopyPrice(lvl)}
              />
            ))}
          </>
        )}
      </div>
    </aside>
  );
}

function LevelRow({
  level,
  copied,
  onCopy,
}: {
  level: PriceLevel;
  copied: boolean;
  onCopy: () => void;
}) {
  const detail = formatSubDetail(level);

  return (
    <button
      type="button"
      onClick={onCopy}
      title="Click to copy price"
      className="flex w-full items-center justify-between gap-2.5 px-3.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          className={`w-11 shrink-0 rounded py-0.5 text-center font-mono text-[0.625rem] font-semibold ${badgeToneClass(level)}`}
        >
          {level.shortLabel}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
            {level.label}
          </div>
          {detail && (
            <div className="truncate text-[0.6875rem] text-[var(--text-muted)]">
              {detail}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 text-right font-mono tabular-nums">
        <div className="flex items-center justify-end gap-1 text-xs font-semibold text-[var(--text-primary)]">
          {copied && <Check className="h-3 w-3 text-[var(--bull)]" />}
          <span>₹{fmtPrice(level.price)}</span>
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
          {copied ? "Copied" : fmtPct(level.distancePct)}
        </div>
      </div>
    </button>
  );
}
