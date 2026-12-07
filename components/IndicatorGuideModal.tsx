"use client";

import { useMemo, useState } from "react";
import { BookOpen, X } from "lucide-react";
import type {
  IndicatorCategory,
  IndicatorDefinition,
} from "@/lib/indicators/types";
import { useAppContext } from "./Providers";

interface IndicatorGuideModalProps {
  open: boolean;
  onClose: () => void;
  availableBars: number;
  activeOverlayIds: string[];
  activeOscillatorId: string;
  onToggleOverlay: (id: string) => void;
  onSelectOscillator: (id: string) => void;
  initialFocusId?: string | null;
}

export function IndicatorGuideModal({
  open,
  onClose,
  availableBars,
  activeOverlayIds,
  activeOscillatorId,
  onToggleOverlay,
  onSelectOscillator,
  initialFocusId,
}: IndicatorGuideModalProps) {
  const { allIndicators } = useAppContext();
  const [category, setCategory] = useState<"ALL" | IndicatorCategory>("ALL");

  const filteredIndicators = useMemo(() => {
    const base =
      category === "ALL"
        ? allIndicators
        : allIndicators.filter((i) => i.category === category);
    if (!initialFocusId) return base;
    return [...base].sort((a, b) =>
      a.id === initialFocusId ? -1 : b.id === initialFocusId ? 1 : 0
    );
  }, [allIndicators, category, initialFocusId]);

  if (!open) return null;

  const isIndicatorActive = (ind: IndicatorDefinition) =>
    ind.placement === "overlay"
      ? activeOverlayIds.includes(ind.id)
      : activeOscillatorId === ind.id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-[var(--text-primary)]" />
            <div>
              <h2 className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
                Indicators Guide
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Loaded sessions for current symbol:{" "}
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {availableBars}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2">
          {(["ALL", "Trend", "Volatility", "Momentum", "Volume"] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  category === cat
                    ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {cat === "ALL" ? `All (${allIndicators.length})` : cat}
              </button>
            )
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {filteredIndicators.map((ind) => {
            const active = isIndicatorActive(ind);
            const ready = availableBars >= ind.minBars;
            return (
              <div
                key={ind.id}
                className={`p-4 transition-colors ${
                  ind.id === initialFocusId ? "bg-[var(--bg-hover)]" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[0.875rem] font-semibold text-[var(--text-primary)]">
                      {ind.name}
                    </span>
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[0.6875rem] text-[var(--text-secondary)]">
                      {ind.placement === "overlay" ? "Overlay" : "Oscillator"} ·{" "}
                      {ind.category}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[0.6875rem] ${
                        ready
                          ? "bg-[var(--bull-bg)] text-[var(--bull)]"
                          : "bg-[var(--bear-bg)] text-[var(--bear)]"
                      }`}
                    >
                      {ready
                        ? `Ready (min ${ind.minBars}d)`
                        : `Needs ${ind.minBars}d (${availableBars}/${ind.minBars})`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (ind.placement === "overlay") {
                        onToggleOverlay(ind.id);
                      } else {
                        onSelectOscillator(active ? "none" : ind.id);
                      }
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                    }`}
                  >
                    {active ? "Enabled" : "Enable"}
                  </button>
                </div>

                <p className="mt-2 text-[0.8125rem] leading-relaxed text-[var(--text-secondary)]">
                  {ind.summary}
                </p>

                <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 sm:grid-cols-2">
                  <div>
                    <div className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      How to read
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-primary)]">
                      {ind.howToRead}
                    </p>
                  </div>
                  <div>
                    <div className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Formula
                    </div>
                    <code className="mt-0.5 block font-mono text-xs text-[var(--text-secondary)]">
                      {ind.formula}
                    </code>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
