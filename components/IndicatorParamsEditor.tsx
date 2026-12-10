"use client";

import { useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import {
  areIndicatorParamsModified,
  clampIndicatorParamValue,
  getIndicatorMinBars,
} from "@/lib/indicators/registry";
import type {
  IndicatorDefinition,
  IndicatorParamSpec,
  IndicatorParamValues,
} from "@/lib/indicators/types";

interface IndicatorParamsEditorProps {
  indicator: IndicatorDefinition;
  params: IndicatorParamValues;
  availableBars?: number;
  barUnit?: string;
  compact?: boolean;
  onChange: (next: IndicatorParamValues) => void;
  onReset: () => void;
}

export function IndicatorParamsEditor({
  indicator,
  params,
  availableBars,
  barUnit = "d",
  compact = false,
  onChange,
  onReset,
}: IndicatorParamsEditorProps) {
  const specs = indicator.params ?? [];
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [prevParams, setPrevParams] = useState<IndicatorParamValues>(params);

  if (prevParams !== params) {
    setPrevParams(params);
    setDrafts({});
  }

  if (specs.length === 0) return null;

  const modified = areIndicatorParamsModified(indicator, params);
  const minBars = getIndicatorMinBars(indicator, params);
  const needsMore = availableBars !== undefined && availableBars < minBars;

  const commitField = (spec: IndicatorParamSpec, rawStr: string) => {
    const parsed = Number.parseFloat(rawStr);
    const nextVal = Number.isFinite(parsed)
      ? clampIndicatorParamValue(spec, parsed)
      : params[spec.key] ?? spec.defaultValue;
    onChange({ ...params, [spec.key]: nextVal });
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[spec.key];
      return next;
    });
  };

  const stepField = (spec: IndicatorParamSpec, delta: number) => {
    const current = params[spec.key] ?? spec.defaultValue;
    const nextVal = clampIndicatorParamValue(spec, current + delta);
    onChange({ ...params, [spec.key]: nextVal });
  };

  const presetMatches = (presetValues: IndicatorParamValues) =>
    specs.every(
      (s) => (params[s.key] ?? s.defaultValue) === presetValues[s.key]
    );

  return (
    <div className={compact ? "space-y-2" : "space-y-2.5"}>
      {/* Parameter rows */}
      <div className="space-y-1.5">
        {specs.map((spec) => {
          const currentVal = params[spec.key] ?? spec.defaultValue;
          const step = spec.step ?? 1;
          const displayStr = drafts[spec.key] ?? String(currentVal);

          return (
            <div
              key={spec.key}
              className="flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="truncate text-[0.75rem] font-medium text-[var(--text-primary)]">
                  {spec.label}
                </div>
                <div className="font-mono text-[0.625rem] text-[var(--text-muted)]">
                  {spec.min}–{spec.max}
                  {spec.unit ? ` ${spec.unit}` : ""}
                </div>
              </div>

              <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                <button
                  type="button"
                  aria-label={`Decrease ${spec.label}`}
                  disabled={currentVal <= spec.min}
                  onClick={() => stepField(spec, -step)}
                  className="flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={spec.label}
                  value={displayStr}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [spec.key]: e.target.value,
                    }))
                  }
                  onBlur={() => commitField(spec, displayStr)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    } else if (e.key === "Escape") {
                      setDrafts((prev) => {
                        const next = { ...prev };
                        delete next[spec.key];
                        return next;
                      });
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      stepField(spec, step);
                    } else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      stepField(spec, -step);
                    }
                  }}
                  className="h-6 w-12 border-x border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 text-center font-mono text-[0.75rem] font-semibold tabular-nums text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={`Increase ${spec.label}`}
                  disabled={currentVal >= spec.max}
                  onClick={() => stepField(spec, step)}
                  className="flex h-6 w-6 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Presets + Reset / Status footer */}
      {(indicator.presets?.length || modified || needsMore) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {indicator.presets?.map((preset) => {
              const active = presetMatches(preset.values);
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChange(preset.values)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[0.6875rem] transition-colors ${
                    active
                      ? "bg-[var(--sel-bg)] font-semibold text-[var(--sel-fg)]"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {needsMore && (
              <span className="rounded bg-[var(--warn-bg)] px-1.5 py-0.5 font-mono text-[0.625rem] text-[var(--warn)]">
                min {minBars}
                {barUnit}
              </span>
            )}
            {modified && (
              <button
                type="button"
                onClick={onReset}
                className="flex items-center gap-1 text-[0.6875rem] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
