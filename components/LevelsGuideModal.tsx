"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Sigma, X } from "lucide-react";
import type { ChartTimeframe } from "@/lib/bhavcopy/timeframe";
import { fmtPrice } from "@/lib/format";
import type { ComputedLevelsReport } from "@/lib/indicators/levels";

interface LevelsGuideModalProps {
  open: boolean;
  onClose: () => void;
  symbol: string;
  timeframe: ChartTimeframe;
  report: ComputedLevelsReport | null;
}

type GuideTab = "overview" | "pivots" | "swing" | "delivery";

export function LevelsGuideModal({
  open,
  onClose,
  symbol,
  timeframe,
  report,
}: LevelsGuideModalProps) {
  const [tab, setTab] = useState<GuideTab>("overview");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const n = report?.barCount ?? 0;
  const k = Math.min(n, 14);
  const w = n < 15 ? 1 : n < 40 ? 2 : 3;
  const unitSingular =
    timeframe === "monthly" ? "month" : timeframe === "yearly" ? "year" : "day";
  const unitPlural =
    timeframe === "monthly" ? "months" : timeframe === "yearly" ? "years" : "days";
  const unitWord = n === 1 ? unitSingular : unitPlural;

  const piv = report?.pivots ?? null;
  const atr = report?.atr ?? 0;
  const tol = report?.tolerance ?? 0;
  const cmp = report?.currentPrice ?? 0;
  const nearR = report?.nearestResistance ?? null;
  const nearS = report?.nearestSupport ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="levels-guide-title"
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[var(--text-primary)]">
              <Sigma className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="levels-guide-title"
                className="text-[0.9375rem] font-semibold text-[var(--text-primary)]"
              >
                Key Levels — Methodology &amp; Formulas
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {symbol}
                </span>{" "}
                · {n} {unitWord} loaded ({timeframe} bars)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close levels guide"
            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Underline Navigation Tabs */}
        <div className="flex shrink-0 gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5">
          {(
            [
              ["overview", "Lookback & R:R"],
              ["pivots", "Floor Pivots & CPR"],
              ["swing", "Swing S/R & ATR"],
              ["delivery", "Delivery Anchors"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`-mb-px border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                tab === id
                  ? "border-[var(--text-primary)] font-semibold text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Spacious Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5 text-[0.8125rem] leading-relaxed text-[var(--text-secondary)]">
          {tab === "overview" && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Which bars does each calculation use?
                </h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Every level respects the active chart timeframe ({timeframe}). Switching between Daily, Monthly, and Yearly recalculates everything using those bars.
                </p>

                <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border-subtle)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[0.6875rem] uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3.5 py-2 font-medium">Level Type</th>
                        <th className="px-3.5 py-2 font-medium">Lookback Window</th>
                        <th className="px-3.5 py-2 font-medium">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      <tr className="hover:bg-[var(--bg-hover)]">
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          Floor Pivots &amp; CPR
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[var(--text-primary)]">
                          Latest 1 {unitSingular} ({piv?.refDate ?? "—"})
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-muted)]">
                          Projects next-session reference levels
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--bg-hover)]">
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          Volatility Cushion (ATR)
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[var(--text-primary)]">
                          Last {k || 14} {k === 1 ? unitSingular : unitPlural} (max 14)
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-muted)]">
                          Sets clustering band ±τ = ₹{fmtPrice(tol)}
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--bg-hover)]">
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          Swing Support &amp; Resistance
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[var(--text-primary)]">
                          All {n} loaded {unitWord} (min 5)
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-muted)]">
                          Historical peaks &amp; floors ranked by touches
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--bg-hover)]">
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          Delivery Anchors
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[var(--text-primary)]">
                          All {n} loaded {unitWord}
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-muted)]">
                          Top 2 heavy-delivery VWAP zones (stocks only)
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--bg-hover)]">
                        <td className="px-3.5 py-2.5 font-medium text-[var(--text-primary)]">
                          52W High &amp; Low
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[var(--text-primary)]">
                          NSE session metadata
                        </td>
                        <td className="px-3.5 py-2.5 text-[var(--text-muted)]">
                          Official exchange 52-week range (not recomputed)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Risk : Reward Math Block */}
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Risk : Reward Ratio
                </h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Picks the nearest Swing Resistance &amp; Support around current close (falling back to Floor Pivots if fewer than {report?.minBarsForSwing ?? 5} bars are loaded).
                </p>

                <EquationCard>
                  <MathRow>
                    <MText>R:R</MText>
                    <MOp>=</MOp>
                    <Frac
                      num={
                        <>
                          <MSub base="R" sub="nearest" />
                          <MOp>−</MOp>
                          <MSub base="C" sub="now" />
                        </>
                      }
                      den={
                        <>
                          <MSub base="C" sub="now" />
                          <MOp>−</MOp>
                          <MSub base="S" sub="nearest" />
                        </>
                      }
                    />
                  </MathRow>

                  {nearR && nearS && cmp > nearS.price && nearR.price > cmp && (
                    <WorkedBox title={`Live calculation for ${symbol}`}>
                      <MathRow>
                        <MText>R:R</MText>
                        <MOp>=</MOp>
                        <Frac
                          num={
                            <>
                              <MNum tone="bear">{fmtPrice(nearR.price)}</MNum>
                              <MOp>−</MOp>
                              <MNum>{fmtPrice(cmp)}</MNum>
                            </>
                          }
                          den={
                            <>
                              <MNum>{fmtPrice(cmp)}</MNum>
                              <MOp>−</MOp>
                              <MNum tone="bull">{fmtPrice(nearS.price)}</MNum>
                            </>
                          }
                        />
                        <MOp>=</MOp>
                        <Frac
                          num={<MNum tone="bear">{fmtPrice(nearR.price - cmp)}</MNum>}
                          den={<MNum tone="bull">{fmtPrice(cmp - nearS.price)}</MNum>}
                        />
                        <MOp>=</MOp>
                        <MNum bold>
                          {report?.riskRewardRatio?.toFixed(2) ?? "—"} : 1
                        </MNum>
                      </MathRow>
                    </WorkedBox>
                  )}
                </EquationCard>
              </div>
            </div>
          )}

          {tab === "pivots" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Standard Floor Pivots &amp; Central Pivot Range (CPR)
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Computed strictly from the{" "}
                    <strong className="font-medium text-[var(--text-primary)]">
                      latest completed bar
                    </strong>{" "}
                    ({piv?.refDate ?? "—"}) to project next-session reference levels.
                  </p>
                </div>
                <SymbolLegend
                  items={[
                    ["H", "Bar High"],
                    ["L", "Bar Low"],
                    ["C", "Bar Close"],
                    ["P", "Pivot"],
                  ]}
                />
              </div>

              <EquationCard>
                <div className="space-y-4">
                  {/* Primary Pivot + CPR Equations */}
                  <div className="flex flex-wrap items-center justify-around gap-6 border-b border-[var(--border-subtle)] pb-4">
                    <MathRow>
                      <MVar>P</MVar>
                      <MOp>=</MOp>
                      <Frac
                        num={
                          <>
                            <MVar>H</MVar>
                            <MOp>+</MOp>
                            <MVar>L</MVar>
                            <MOp>+</MOp>
                            <MVar>C</MVar>
                          </>
                        }
                        den={<MNum>3</MNum>}
                      />
                    </MathRow>

                    <MathRow>
                      <MText>BC</MText>
                      <MOp>=</MOp>
                      <Frac
                        num={
                          <>
                            <MVar>H</MVar>
                            <MOp>+</MOp>
                            <MVar>L</MVar>
                          </>
                        }
                        den={<MNum>2</MNum>}
                      />
                    </MathRow>

                    <MathRow>
                      <MText>TC</MText>
                      <MOp>=</MOp>
                      <MNum>2</MNum>
                      <MVar>P</MVar>
                      <MOp>−</MOp>
                      <MText>BC</MText>
                    </MathRow>
                  </div>

                  {/* Aligned Support & Resistance Ladder Equations */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2 rounded-lg bg-[var(--bg-surface)] px-4 py-3">
                      <div className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--bear)]">
                        Resistances
                      </div>
                      <MathRow>
                        <MSub base="R" sub="1" tone="bear" />
                        <MOp>=</MOp>
                        <MNum>2</MNum>
                        <MVar>P</MVar>
                        <MOp>−</MOp>
                        <MVar>L</MVar>
                      </MathRow>
                      <MathRow>
                        <MSub base="R" sub="2" tone="bear" />
                        <MOp>=</MOp>
                        <MVar>P</MVar>
                        <MOp>+</MOp>
                        <MParen>
                          <MVar>H</MVar>
                          <MOp>−</MOp>
                          <MVar>L</MVar>
                        </MParen>
                      </MathRow>
                      <MathRow>
                        <MSub base="R" sub="3" tone="bear" />
                        <MOp>=</MOp>
                        <MVar>H</MVar>
                        <MOp>+</MOp>
                        <MNum>2</MNum>
                        <MParen>
                          <MVar>P</MVar>
                          <MOp>−</MOp>
                          <MVar>L</MVar>
                        </MParen>
                      </MathRow>
                    </div>

                    <div className="space-y-2 rounded-lg bg-[var(--bg-surface)] px-4 py-3">
                      <div className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--bull)]">
                        Supports
                      </div>
                      <MathRow>
                        <MSub base="S" sub="1" tone="bull" />
                        <MOp>=</MOp>
                        <MNum>2</MNum>
                        <MVar>P</MVar>
                        <MOp>−</MOp>
                        <MVar>H</MVar>
                      </MathRow>
                      <MathRow>
                        <MSub base="S" sub="2" tone="bull" />
                        <MOp>=</MOp>
                        <MVar>P</MVar>
                        <MOp>−</MOp>
                        <MParen>
                          <MVar>H</MVar>
                          <MOp>−</MOp>
                          <MVar>L</MVar>
                        </MParen>
                      </MathRow>
                      <MathRow>
                        <MSub base="S" sub="3" tone="bull" />
                        <MOp>=</MOp>
                        <MVar>L</MVar>
                        <MOp>−</MOp>
                        <MNum>2</MNum>
                        <MParen>
                          <MVar>H</MVar>
                          <MOp>−</MOp>
                          <MVar>P</MVar>
                        </MParen>
                      </MathRow>
                    </div>
                  </div>

                  {/* CPR Width Formula */}
                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-3">
                    <MathRow>
                      <MText>CPR Width</MText>
                      <MOp>=</MOp>
                      <Frac
                        num={
                          <>
                            <MOp>|</MOp>
                            <MText>TC</MText>
                            <MOp>−</MOp>
                            <MText>BC</MText>
                            <MOp>|</MOp>
                          </>
                        }
                        den={<MVar>P</MVar>}
                      />
                      <MOp>×</MOp>
                      <MNum>100%</MNum>
                    </MathRow>

                    <div className="flex flex-wrap gap-1.5 text-[0.6875rem]">
                      <span className="rounded bg-[var(--bull-bg)] px-2 py-0.5 font-medium text-[var(--bull)]">
                        ≤ 0.45% Narrow (breakout watch)
                      </span>
                      <span className="rounded bg-[var(--warn-bg)] px-2 py-0.5 font-medium text-[var(--warn)]">
                        ≥ 1.25% Wide (range-bound)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Substituted Calculation */}
                {piv && piv.refHigh > 0 && (
                  <WorkedBox title={`Live calculation from ${piv.refDate}`}>
                    <div className="space-y-3">
                      <MathRow>
                        <MVar>P</MVar>
                        <MOp>=</MOp>
                        <Frac
                          num={
                            <>
                              <MNum>{fmtPrice(piv.refHigh)}</MNum>
                              <MOp>+</MOp>
                              <MNum>{fmtPrice(piv.refLow)}</MNum>
                              <MOp>+</MOp>
                              <MNum>{fmtPrice(piv.refClose)}</MNum>
                            </>
                          }
                          den={<MNum>3</MNum>}
                        />
                        <MOp>=</MOp>
                        <MNum bold>₹{fmtPrice(piv.p)}</MNum>
                      </MathRow>

                      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
                        <MathRow>
                          <MSub base="R" sub="1" tone="bear" />
                          <MOp>=</MOp>
                          <MNum tone="bear" bold>₹{fmtPrice(piv.r1)}</MNum>
                        </MathRow>
                        <MathRow>
                          <MSub base="S" sub="1" tone="bull" />
                          <MOp>=</MOp>
                          <MNum tone="bull" bold>₹{fmtPrice(piv.s1)}</MNum>
                        </MathRow>
                        <MathRow>
                          <MText>CPR</MText>
                          <MOp>=</MOp>
                          <MNum>₹{fmtPrice(piv.cprLow)}</MNum>
                          <MOp>–</MOp>
                          <MNum>₹{fmtPrice(piv.cprHigh)}</MNum>
                          <MNum>({piv.cprWidthPct.toFixed(2)}%)</MNum>
                        </MathRow>
                      </div>
                    </div>
                  </WorkedBox>
                )}
              </EquationCard>
            </div>
          )}

          {tab === "swing" && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Fractal Swing S/R &amp; ATR Clustering
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Finds structural peaks and troughs across{" "}
                  <strong className="font-medium text-[var(--text-primary)]">
                    all {n} loaded {unitWord}
                  </strong>{" "}
                  and merges nearby turns within an ATR-scaled volatility band.
                </p>
              </div>

              {/* Clean Mini SVG Diagram: Fractal Peak + Tolerance Band */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
                <div className="mb-1 text-[0.6875rem] font-medium text-[var(--text-muted)]">
                  How a Swing High forms (±{w} neighbor bar{w === 1 ? "" : "s"} &amp; ±τ merge zone)
                </div>
                <SwingDiagramSVG windowSize={w} tolerance={tol} />
              </div>

              {/* 1. ATR & Tolerance */}
              <EquationCard>
                <div className="space-y-3.5">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    1. Volatility Zone Width (last {k || 14} bars)
                  </div>

                  <MathRow>
                    <MSub base="TR" sub="i" />
                    <MOp>=</MOp>
                    <MFunc>max</MFunc>
                    <MParen>
                      <MSub base="H" sub="i" />
                      <MOp>−</MOp>
                      <MSub base="L" sub="i" />
                      <MOp>,</MOp>
                      <MOp>|</MOp>
                      <MSub base="H" sub="i" />
                      <MOp>−</MOp>
                      <MSub base="C" sub="i−1" />
                      <MOp>|,</MOp>
                      <MOp>|</MOp>
                      <MSub base="L" sub="i" />
                      <MOp>−</MOp>
                      <MSub base="C" sub="i−1" />
                      <MOp>|</MOp>
                    </MParen>
                  </MathRow>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <MathRow>
                      <MSub base="ATR" sub="k" />
                      <MOp>=</MOp>
                      <Frac num={<MNum>1</MNum>} den={<MVar>k</MVar>} />
                      <MSum lower="i = n−k+1" upper="n" />
                      <MSub base="TR" sub="i" />
                      <span className="ml-2 text-xs text-[var(--text-muted)]">
                        (<MVar>k</MVar> = <MFunc>min</MFunc>(<MVar>n</MVar>, 14))
                      </span>
                    </MathRow>

                    <MathRow>
                      <MVar>τ</MVar>
                      <MOp>=</MOp>
                      <MFunc>max</MFunc>
                      <MParen>
                        <MNum>0.004</MNum>
                        <MSub base="C" sub="now" />
                        <MOp>,</MOp>
                        <MNum>0.45</MNum>
                        <MSub base="ATR" sub="k" />
                        <MOp>,</MOp>
                        <MNum>₹0.05</MNum>
                      </MParen>
                    </MathRow>
                  </div>
                </div>

                {n > 0 && (
                  <WorkedBox title={`Live values for ${symbol} (k = ${k} bars)`}>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                      <MathRow>
                        <MSub base="ATR" sub={String(k)} />
                        <MOp>=</MOp>
                        <MNum bold>₹{fmtPrice(atr)}</MNum>
                      </MathRow>
                      <MathRow>
                        <MVar>τ</MVar>
                        <MOp>=</MOp>
                        <MFunc>max</MFunc>
                        <MParen>
                          <MNum>₹{fmtPrice(cmp * 0.004)}</MNum>
                          <MOp>,</MOp>
                          <MNum>₹{fmtPrice(atr * 0.45)}</MNum>
                          <MOp>,</MOp>
                          <MNum>₹0.05</MNum>
                        </MParen>
                        <MOp>=</MOp>
                        <MNum bold>±₹{fmtPrice(tol)}</MNum>
                      </MathRow>
                    </div>
                  </WorkedBox>
                )}
              </EquationCard>

              {/* 2. Fractal Window & Scoring Weight */}
              <EquationCard>
                <div className="space-y-4">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    2. Neighbor Window &amp; Touch Scoring (all {n} bars)
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-6">
                    <MathRow>
                      <MVar>w</MVar>
                      <MParen>
                        <MVar>n</MVar>
                      </MParen>
                      <MOp>=</MOp>
                      <MCases
                        rows={[
                          ["1", "n < 15"],
                          ["2", "15 ≤ n < 40"],
                          ["3", "n ≥ 40"],
                        ]}
                      />
                    </MathRow>

                    <div className="text-xs text-[var(--text-muted)]">
                      Currently <MVar>n</MVar> ={" "}
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {n}
                      </span>{" "}
                      → checks{" "}
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        ±{w}
                      </span>{" "}
                      bars
                    </div>
                  </div>

                  <div className="border-t border-[var(--border-subtle)] pt-3">
                    <MathRow>
                      <MSub base="W" sub="i" />
                      <MOp>=</MOp>
                      <MUnderbrace label="Recency (1.0× → 1.5×)">
                        <MParen>
                          <MNum>1</MNum>
                          <MOp>+</MOp>
                          <MNum>0.5</MNum>
                          <Frac num={<MVar>i</MVar>} den={<><MVar>n</MVar><MOp>−</MOp><MNum>1</MNum></>} />
                        </MParen>
                      </MUnderbrace>
                      <MOp>×</MOp>
                      <MUnderbrace label="1.25× if Vol ≥ 1.4 V̄">
                        <MSub base="B" sub="vol" />
                      </MUnderbrace>
                      <MOp>×</MOp>
                      <MUnderbrace label="1.2× if Del ≥ 55%">
                        <MSub base="B" sub="del" />
                      </MUnderbrace>
                    </MathRow>
                  </div>
                </div>
              </EquationCard>
            </div>
          )}

          {tab === "delivery" && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Institutional Delivery VWAP Anchors
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Scans all {n} loaded non-index bars with delivery quantity data and plots the{" "}
                  <strong className="font-medium text-[var(--text-primary)]">
                    top 2 distinct price zones
                  </strong>{" "}
                  separated by at least τ = ₹{fmtPrice(tol)}.
                </p>
              </div>

              <EquationCard>
                <div className="space-y-4">
                  <MathRow>
                    <MSub base="Score" sub="i" />
                    <MOp>=</MOp>
                    <MSub base="DelivQty" sub="i" />
                    <MOp>×</MOp>
                    <MSub base="D" sub="i" />
                    <MOp>×</MOp>
                    <MFunc>clamp</MFunc>
                    <MParen>
                      <Frac num={<MSub base="V" sub="i" />} den={<MVar>V̄</MVar>} />
                      <MOp>,</MOp>
                      <MNum>0.5</MNum>
                      <MOp>,</MOp>
                      <MNum>3.0</MNum>
                    </MParen>
                  </MathRow>

                  <div className="flex flex-wrap items-center justify-around gap-6 border-t border-[var(--border-subtle)] pt-3">
                    <MathRow>
                      <MSub base="D" sub="i" />
                      <MOp>=</MOp>
                      <MCases
                        rows={[
                          ["1.5", "Deliv% ≥ 50%"],
                          ["1.0", "Deliv% < 50%"],
                        ]}
                      />
                    </MathRow>

                    <MathRow>
                      <MSub base="Anchor" sub="i" />
                      <MOp>=</MOp>
                      <MCases
                        rows={[
                          ["VWAPᵢ", "VWAPᵢ > 0"],
                          ["Cᵢ", "otherwise"],
                        ]}
                      />
                    </MathRow>
                  </div>
                </div>

                {report && report.deliveryAnchors.length > 0 && (
                  <WorkedBox title={`Top selected anchors for ${symbol}`}>
                    <div className="space-y-1.5 text-xs">
                      {report.deliveryAnchors.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between gap-4 font-mono"
                        >
                          <span className="text-[var(--text-secondary)]">
                            {a.label}{" "}
                            <span className="text-[var(--text-muted)]">
                              ({a.detail})
                            </span>
                          </span>
                          <span className="font-semibold text-[#c2410c] dark:text-[#fb923c]">
                            ₹{fmtPrice(a.price)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </WorkedBox>
                )}
              </EquationCard>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Clean Mathematical Typesetting Primitives                                  */
/* -------------------------------------------------------------------------- */

function EquationCard({ children }: { children: ReactNode }) {
  return (
    <div className="mt-2.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-4 text-[var(--text-primary)]">
      {children}
    </div>
  );
}

function WorkedBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
      <div className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        {title}
      </div>
      {children}
    </div>
  );
}

function SymbolLegend({ items }: { items: [string, string][] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(([sym, desc]) => (
        <span
          key={sym}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[0.6875rem] text-[var(--text-muted)]"
        >
          <span className="font-serif italic font-semibold text-[var(--text-primary)]">
            {sym}
          </span>{" "}
          = {desc}
        </span>
      ))}
    </div>
  );
}

function MathRow({ children }: { children: ReactNode }) {
  return (
    <div className="inline-flex flex-wrap items-center gap-x-1 gap-y-1 text-[0.875rem] leading-none">
      {children}
    </div>
  );
}

function MVar({ children }: { children: ReactNode }) {
  return <span className="font-serif italic">{children}</span>;
}

function MText({ children }: { children: ReactNode }) {
  return <span className="font-serif">{children}</span>;
}

function MFunc({ children }: { children: ReactNode }) {
  return <span className="font-serif tracking-tight">{children}</span>;
}

function MOp({ children }: { children: ReactNode }) {
  return <span className="px-0.5 font-serif text-[var(--text-secondary)]">{children}</span>;
}

function MNum({
  children,
  tone,
  bold,
}: {
  children: ReactNode;
  tone?: "bull" | "bear";
  bold?: boolean;
}) {
  const color =
    tone === "bull"
      ? "text-[var(--bull)]"
      : tone === "bear"
        ? "text-[var(--bear)]"
        : "text-[var(--text-primary)]";
  return (
    <span
      className={`font-mono text-[0.8125rem] tabular-nums ${color} ${
        bold ? "font-bold" : "font-medium"
      }`}
    >
      {children}
    </span>
  );
}

function MSub({
  base,
  sub,
  tone,
}: {
  base: string;
  sub: string;
  tone?: "bull" | "bear";
}) {
  const color =
    tone === "bull"
      ? "text-[var(--bull)]"
      : tone === "bear"
        ? "text-[var(--bear)]"
        : "text-[var(--text-primary)]";
  return (
    <span className={`inline-flex items-baseline font-serif ${color}`}>
      <span className="italic">{base}</span>
      <sub className="ml-[0.06rem] text-[0.68em] not-italic text-[var(--text-secondary)]">
        {sub}
      </sub>
    </span>
  );
}

function Frac({ num, den }: { num: ReactNode; den: ReactNode }) {
  return (
    <span className="mx-1 inline-flex flex-col items-center align-middle leading-tight">
      <span className="flex items-center gap-0.5 border-b border-[var(--text-secondary)] px-1.5 pb-0.5">
        {num}
      </span>
      <span className="flex items-center gap-0.5 px-1.5 pt-0.5 text-[0.9em]">
        {den}
      </span>
    </span>
  );
}

function MParen({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      <span className="font-serif text-[1.08em] text-[var(--text-muted)]">(</span>
      {children}
      <span className="font-serif text-[1.08em] text-[var(--text-muted)]">)</span>
    </span>
  );
}

function MSum({ lower, upper }: { lower: string; upper: string }) {
  return (
    <span className="mx-1 inline-flex flex-col items-center leading-none">
      <span className="font-serif italic text-[0.625rem] text-[var(--text-muted)]">
        {upper}
      </span>
      <span className="font-serif text-[1.3rem] leading-none">∑</span>
      <span className="font-serif italic text-[0.625rem] text-[var(--text-muted)]">
        {lower}
      </span>
    </span>
  );
}

function MCases({ rows }: { rows: [string, string][] }) {
  return (
    <span className="inline-flex items-stretch gap-1.5">
      <span className="flex items-center font-serif text-[2.2rem] font-extralight leading-none text-[var(--text-muted)]">
        {"{"}
      </span>
      <span className="flex flex-col justify-center gap-1 text-xs">
        {rows.map(([val, cond]) => (
          <span key={cond} className="flex items-baseline gap-3">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              {val}
            </span>
            <span className="font-serif italic text-[var(--text-muted)]">
              if {cond}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

function MUnderbrace({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="mx-0.5 inline-flex flex-col items-center">
      <span className="flex items-center">{children}</span>
      <span className="mt-1 w-full border-t border-[var(--border-strong)] pt-0.5 text-center text-[0.625rem] text-[var(--text-muted)]">
        {label}
      </span>
    </span>
  );
}

function SwingDiagramSVG({
  windowSize,
  tolerance,
}: {
  windowSize: number;
  tolerance: number;
}) {
  return (
    <svg
      viewBox="0 0 560 112"
      className="h-24 w-full max-w-lg text-[var(--text-muted)]"
      role="img"
      aria-label="Diagram of fractal swing peak and ATR tolerance clustering zone"
    >
      {/* Tolerance zone band */}
      <rect
        x="24"
        y="16"
        width="512"
        height="22"
        rx="3"
        fill="currentColor"
        fillOpacity="0.08"
      />
      <line
        x1="24"
        y1="27"
        x2="536"
        y2="27"
        stroke="var(--bear)"
        strokeWidth="1.5"
        strokeDasharray="5 4"
      />
      <text x="390" y="22" fill="var(--bear)" fontSize="10" fontWeight="600">
        Resistance Zone (±₹{fmtPrice(tolerance)})
      </text>

      {/* Neighbor bars around Peak 1 (x=150) and Peak 2 (x=320) */}
      {[
        { x: 90, y: 58, h: 32 },
        { x: 120, y: 46, h: 38 },
        { x: 150, y: 24, h: 42, peak: true },
        { x: 180, y: 48, h: 36 },
        { x: 210, y: 64, h: 30 },
        { x: 260, y: 60, h: 30 },
        { x: 290, y: 44, h: 38 },
        { x: 320, y: 29, h: 38, peak: true },
        { x: 350, y: 52, h: 36 },
      ].map((b) => (
        <g key={b.x}>
          <line
            x1={b.x}
            y1={b.y - 6}
            x2={b.x}
            y2={b.y + b.h + 6}
            stroke={b.peak ? "var(--bear)" : "currentColor"}
            strokeOpacity={b.peak ? 0.9 : 0.45}
            strokeWidth="1.5"
          />
          <rect
            x={b.x - 5}
            y={b.y}
            width="10"
            height={b.h * 0.55}
            rx="1.5"
            fill={b.peak ? "var(--bear)" : "currentColor"}
            fillOpacity={b.peak ? 0.85 : 0.3}
          />
        </g>
      ))}

      {/* Labels */}
      <text x="150" y="104" textAnchor="middle" fill="currentColor" fontSize="10">
        Touch 1 (±{windowSize} bars lower)
      </text>
      <text x="320" y="104" textAnchor="middle" fill="currentColor" fontSize="10">
        Touch 2 (merged into same zone)
      </text>
    </svg>
  );
}
