"use client";

import { useMemo, useState } from "react";
import { BookOpen, Plus, SlidersHorizontal, X } from "lucide-react";
import {
  areIndicatorParamsModified,
  getIndicatorFormula,
  getIndicatorMinBars,
  getIndicatorName,
  getIndicatorSwatch,
  getNextOverlaySequenceParams,
} from "@/lib/indicators/registry";
import type { IndicatorCategory } from "@/lib/indicators/types";
import { IndicatorParamsEditor } from "./IndicatorParamsEditor";
import { useAppContext } from "./Providers";

interface IndicatorGuideModalProps {
  open: boolean;
  onClose: () => void;
  availableBars: number;
  activeOscillatorId: string;
  onSelectOscillator: (id: string) => void;
  initialFocusId?: string | null;
}

export function IndicatorGuideModal({
  open,
  onClose,
  availableBars,
  activeOscillatorId,
  onSelectOscillator,
  initialFocusId,
}: IndicatorGuideModalProps) {
  const {
    theme,
    allIndicators,
    indicatorParamsMap,
    setIndicatorParams,
    resetIndicatorParams,
    overlayInstances,
    addOverlayInstance,
    toggleSingleOverlay,
    removeOverlayInstance,
    updateOverlayInstanceParams,
    resetOverlayInstanceParams,
  } = useAppContext();
  const [category, setCategory] = useState<"ALL" | IndicatorCategory>("ALL");
  const [tuningKey, setTuningKey] = useState<string | null>(null);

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
            const instances =
              ind.placement === "overlay"
                ? overlayInstances.filter((inst) => inst.indicatorId === ind.id)
                : [];
            const singleOverlayInst =
              !ind.allowMultiple && ind.placement === "overlay"
                ? instances[0] ?? null
                : null;
            const active =
              ind.placement === "overlay"
                ? instances.length > 0
                : activeOscillatorId === ind.id;

            const primaryParams = singleOverlayInst
              ? singleOverlayInst.params
              : instances[0]?.params ?? indicatorParamsMap[ind.id] ?? {};
            const minBars = getIndicatorMinBars(ind, primaryParams);
            const displayName = ind.allowMultiple
              ? ind.name
              : getIndicatorName(ind, primaryParams);
            const formula = ind.allowMultiple
              ? ind.formula
              : getIndicatorFormula(ind, primaryParams);
            const hasParams = Boolean(ind.params?.length);
            const isModified =
              !ind.allowMultiple &&
              areIndicatorParamsModified(ind, primaryParams);
            const ready = availableBars >= minBars;
            const canAddMore =
              Boolean(ind.allowMultiple) &&
              instances.length < (ind.maxInstances ?? 4);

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
                      {displayName}
                    </span>
                    <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[0.6875rem] text-[var(--text-secondary)]">
                      {ind.placement === "overlay" ? "Overlay" : "Oscillator"} ·{" "}
                      {ind.category}
                    </span>
                    {ind.allowMultiple ? (
                      <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--text-secondary)]">
                        {instances.length} active
                      </span>
                    ) : (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[0.6875rem] ${
                          ready
                            ? "bg-[var(--bull-bg)] text-[var(--bull)]"
                            : "bg-[var(--bear-bg)] text-[var(--bear)]"
                        }`}
                      >
                        {ready
                          ? `Ready (min ${minBars})`
                          : `Needs ${minBars} (${availableBars}/${minBars})`}
                      </span>
                    )}
                    {isModified && (
                      <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold uppercase text-[var(--text-secondary)]">
                        Custom
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {ind.allowMultiple ? (
                      <button
                        type="button"
                        disabled={!canAddMore}
                        onClick={() => {
                          const createdId = addOverlayInstance(ind.id);
                          if (createdId) setTuningKey(createdId);
                        }}
                        className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>
                          Add{" "}
                          {getIndicatorName(
                            ind,
                            getNextOverlaySequenceParams(
                              ind,
                              instances.map((i) => i.params)
                            )
                          )}
                        </span>
                      </button>
                    ) : (
                      <>
                        {hasParams && (
                          <button
                            type="button"
                            onClick={() =>
                              setTuningKey((cur) =>
                                cur === ind.id ? null : ind.id
                              )
                            }
                            className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              tuningKey === ind.id
                                ? "border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span>Parameters</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            if (ind.placement === "overlay") {
                              toggleSingleOverlay(ind.id);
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
                      </>
                    )}
                  </div>
                </div>

                <p className="mt-2 text-[0.8125rem] leading-relaxed text-[var(--text-secondary)]">
                  {ind.summary}
                </p>

                {ind.allowMultiple && instances.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {instances.map((inst) => {
                        const instName = getIndicatorName(ind, inst.params);
                        const instMin = getIndicatorMinBars(ind, inst.params);
                        const instReady = availableBars >= instMin;
                        const dotColor = getIndicatorSwatch(
                          ind,
                          theme === "dark",
                          inst.colorIndex
                        );
                        const isTuningInst = tuningKey === inst.instanceId;

                        return (
                          <div
                            key={inst.instanceId}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${
                              isTuningInst
                                ? "border-[var(--border-strong)] bg-[var(--bg-hover)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setTuningKey((cur) =>
                                  cur === inst.instanceId
                                    ? null
                                    : inst.instanceId
                                )
                              }
                              className="inline-flex items-center gap-1.5 font-mono font-medium text-[var(--text-primary)]"
                            >
                              {dotColor && (
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: dotColor }}
                                />
                              )}
                              <span>{instName}</span>
                              {!instReady && (
                                <span className="text-[0.6875rem] text-[var(--warn)]">
                                  ({availableBars}/{instMin})
                                </span>
                              )}
                              <SlidersHorizontal className="h-3 w-3 text-[var(--text-muted)]" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${instName}`}
                              onClick={() => {
                                if (isTuningInst) setTuningKey(null);
                                removeOverlayInstance(inst.instanceId);
                              }}
                              className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bear-bg)] hover:text-[var(--bear)]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {instances.some((inst) => inst.instanceId === tuningKey) && (
                      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                        {(() => {
                          const target = instances.find(
                            (inst) => inst.instanceId === tuningKey
                          );
                          if (!target) return null;
                          return (
                            <IndicatorParamsEditor
                              indicator={ind}
                              params={target.params}
                              availableBars={availableBars}
                              onChange={(next) =>
                                updateOverlayInstanceParams(
                                  target.instanceId,
                                  next
                                )
                              }
                              onReset={() =>
                                resetOverlayInstanceParams(target.instanceId)
                              }
                            />
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {!ind.allowMultiple && hasParams && tuningKey === ind.id && (
                  <div className="mt-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                    <IndicatorParamsEditor
                      indicator={ind}
                      params={primaryParams}
                      availableBars={availableBars}
                      onChange={(next) => {
                        if (singleOverlayInst) {
                          updateOverlayInstanceParams(
                            singleOverlayInst.instanceId,
                            next
                          );
                        } else {
                          setIndicatorParams(ind.id, next);
                        }
                      }}
                      onReset={() => {
                        if (singleOverlayInst) {
                          resetOverlayInstanceParams(
                            singleOverlayInst.instanceId
                          );
                        } else {
                          resetIndicatorParams(ind.id);
                        }
                      }}
                    />
                  </div>
                )}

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
                      {formula}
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
