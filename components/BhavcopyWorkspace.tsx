"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  HelpCircle,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import type { OhlcBar, SecurityRecord } from "@/lib/bhavcopy/types";
import {
  aggregateBarsByTimeframe,
  type ChartTimeframe,
} from "@/lib/bhavcopy/timeframe";
import { fmtCr, fmtPct, fmtPrice } from "@/lib/format";
import { CandlestickChart } from "./CandlestickChart";
import { IndicatorGuideModal } from "./IndicatorGuideModal";
import { SelectMenu } from "./SelectMenu";
import { MarketCandleStrip } from "./MarketCandleStrip";
import { SessionTechnicalsCard } from "./SessionTechnicalsCard";
import { SecurityListRail } from "./SecurityListRail";
import {
  MarketAnalyticsView,
  type AnalyticsSection,
} from "./MarketAnalyticsTabs";
import { useAppContext } from "./Providers";
import { SuiteHeader } from "./SuiteHeader";

type WorkspaceTab = "chart" | AnalyticsSection;
type ChartMode = "security" | "market";

export function BhavcopyWorkspace({ initialTab = "chart" }: { initialTab?: WorkspaceTab }) {
  const {
    theme,
    settings,
    updateSetting,
    resetSettings,
    uiScale,
    setUiScale,
    allIndicators,
    sessions,
    activeSession,
    loading,
    error,
    importNotice,
    setUploadOpen,
    importDrop,
    loadSample,
  } = useAppContext();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [selectedId, setSelectedId] = useState<string>("");
  const [chartMode, setChartMode] = useState<ChartMode>("security");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("daily");
  const [activeOverlayIds, setActiveOverlayIds] = useState<string[]>(() =>
    allIndicators
      .filter((i) => i.placement === "overlay" && i.defaultEnabled)
      .map((i) => i.id)
  );
  const [activeOscillatorId, setActiveOscillatorId] = useState<string>("rsi");
  const [indicatorsMenuOpen, setIndicatorsMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideFocusId, setGuideFocusId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const indMenuRef = useRef<HTMLDivElement | null>(null);
  const setMenuRef = useRef<HTMLDivElement | null>(null);

  const overlayOptions = useMemo(
    () => allIndicators.filter((i) => i.placement === "overlay"),
    [allIndicators]
  );

  const oscillatorOptions = useMemo(
    () => allIndicators.filter((i) => i.placement === "oscillator"),
    [allIndicators]
  );

  const toggleOverlayId = (id: string) => {
    setActiveOverlayIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (indMenuRef.current && !indMenuRef.current.contains(e.target as Node)) {
        setIndicatorsMenuOpen(false);
      }
      if (setMenuRef.current && !setMenuRef.current.contains(e.target as Node)) {
        setSettingsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const selectedSecurity = useMemo<SecurityRecord | null>(() => {
    if (!activeSession) return null;
    if (selectedId) {
      const found = activeSession.securities.find((s) => s.id === selectedId);
      if (found) return found;
    }
    const nifty = activeSession.securities.find(
      (s) => s.isIndex && s.security.trim().toUpperCase() === "NIFTY 50"
    );
    if (nifty) return nifty;
    const eq = activeSession.securities.find(
      (s) => !s.isIndex && s.series === "EQ"
    );
    return eq ?? activeSession.securities[0] ?? null;
  }, [activeSession, selectedId]);

  const realBars = useMemo<OhlcBar[]>(() => {
    if (!selectedSecurity) return [];
    const bars: OhlcBar[] = [];
    for (const sess of sessions) {
      const match =
        sess.securities.find((s) => s.id === selectedSecurity.id) ??
        sess.securities.find((s) => s.symbol === selectedSecurity.symbol);
      if (match && match.close > 0) {
        bars.push({
          time: sess.tradeDate,
          open: match.open > 0 ? match.open : match.close,
          high: match.high > 0 ? match.high : match.close,
          low: match.low > 0 ? match.low : match.close,
          close: match.close,
          volume: match.netTrdQty,
          value: match.netTrdVal,
          prevClose: match.prevClose,
          vwap: match.vwap,
          isIndex: match.isIndex,
        });
      }
    }
    return bars;
  }, [sessions, selectedSecurity]);

  const monthlyBars = useMemo<OhlcBar[]>(
    () => aggregateBarsByTimeframe(realBars, "monthly"),
    [realBars]
  );

  const yearlyBars = useMemo<OhlcBar[]>(
    () => aggregateBarsByTimeframe(realBars, "yearly"),
    [realBars]
  );

  const canMonthly = monthlyBars.length >= 2;
  const canYearly = yearlyBars.length >= 2;

  const effectiveTimeframe: ChartTimeframe =
    timeframe === "yearly" && canYearly
      ? "yearly"
      : timeframe === "monthly" && canMonthly
        ? "monthly"
        : "daily";

  const chartBars = useMemo<OhlcBar[]>(() => {
    if (effectiveTimeframe === "monthly") return monthlyBars;
    if (effectiveTimeframe === "yearly") return yearlyBars;
    return realBars;
  }, [effectiveTimeframe, monthlyBars, yearlyBars, realBars]);

  const barUnit =
    effectiveTimeframe === "monthly"
      ? "m"
      : effectiveTimeframe === "yearly"
        ? "y"
        : "d";

  const activeOverlayCount = activeOverlayIds.filter((id) =>
    overlayOptions.some((o) => o.id === id)
  ).length;

  const marketTapeSlot =
    activeSession && settings.showMarketTape ? (
      <div className="hidden items-center gap-4 pr-2 font-mono text-xs tabular-nums lg:flex">
        {activeSession.summary.nifty50Close !== null && (
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">NIFTY 50</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {fmtPrice(activeSession.summary.nifty50Close)}
            </span>
            <span
              className={
                (activeSession.summary.nifty50ChgPct ?? 0) >= 0
                  ? "text-[var(--bull)]"
                  : "text-[var(--bear)]"
              }
            >
              {fmtPct(activeSession.summary.nifty50ChgPct)}
            </span>
          </div>
        )}
        {activeSession.summary.indiaVix !== null && (
          <div className="flex items-center gap-1.5 border-l border-[var(--border-subtle)] pl-4">
            <span className="text-[var(--text-muted)]">VIX</span>
            <span className="font-semibold text-[var(--text-primary)]">
              {fmtPrice(activeSession.summary.indiaVix)}
            </span>
            <span
              className={
                (activeSession.summary.indiaVixChgPct ?? 0) >= 0
                  ? "text-[var(--bear)]"
                  : "text-[var(--bull)]"
              }
            >
              {fmtPct(activeSession.summary.indiaVixChgPct)}
            </span>
          </div>
        )}
        <div className="flex items-center gap-1.5 border-l border-[var(--border-subtle)] pl-4">
          <span className="text-[var(--text-muted)]">VOL</span>
          <span className="font-semibold text-[var(--text-primary)]">
            ₹{fmtCr(activeSession.summary.totalTurnoverCr)}
          </span>
        </div>
      </div>
    ) : null;

  return (
    <div
      className="relative flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:h-screen lg:overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer) void importDrop(e.dataTransfer);
      }}
    >
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center border-2 border-dashed border-[var(--accent)] bg-[var(--bg-canvas)]/85">
          <div className="flex flex-col items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-5 shadow-lg">
            <Upload className="h-6 w-6 text-[var(--accent)]" />
            <div className="text-[13px] font-medium">
              Drop PR folders, ZIP archives, or CSV files
            </div>
          </div>
        </div>
      )}

      <SuiteHeader rightSlot={marketTapeSlot} />

      {!activeSession ? (
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
            <h1 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {loading ? "Loading Bhavcopy Session..." : "No Bhavcopy Data Loaded"}
            </h1>
            <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
              Import an NSE PR folder, multiple PRddmmyy.zip archives, auto-fetch a date range, or load the attached PR041226 dataset.
            </p>
            {error && (
              <p className="mt-3 rounded border border-[var(--bear)]/30 bg-[var(--bear-bg)] p-2 text-[11.5px] text-[var(--bear)]">
                {error}
              </p>
            )}
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => setUploadOpen(true)}
                className="rounded-md bg-[var(--text-primary)] px-3 py-1.5 text-[12px] font-medium text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
              >
                Import Files / Folders
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadSample()}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] disabled:opacity-50"
              >
                Load PR041226
              </button>
            </div>
          </div>
        </main>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Left Rail */}
          <SecurityListRail
            securities={activeSession.securities}
            selectedId={selectedSecurity?.id ?? ""}
            onSelect={(rec) => {
              setSelectedId(rec.id);
              setActiveTab("chart");
              setChartMode("security");
            }}
          />

          {/* Right Workspace */}
          <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {/* Workspace View Switcher + Settings */}
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(
                  [
                    ["chart", "Chart"],
                    ["movers", "Movers & Breadth"],
                    ["extremes", "Extremes & Segments"],
                    ["filings", "Filings"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-[0.8125rem] font-medium transition-colors ${
                      activeTab === key
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                        : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {importNotice && (
                  <span className="hidden text-xs text-[var(--text-muted)] sm:inline">
                    {importNotice}
                  </span>
                )}

                {/* Settings Popover */}
                <div ref={setMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setSettingsMenuOpen((v) => !v)}
                    className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">View Settings</span>
                  </button>

                  {settingsMenuOpen && (
                    <div className="absolute top-10 right-0 z-40 w-72 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-lg">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          UI Scale
                        </span>
                        <span className="font-mono text-xs text-[var(--text-secondary)]">
                          {Math.round(uiScale * 100)}%
                        </span>
                      </div>
                      <div className="mb-3 grid grid-cols-4 gap-1">
                        {(
                          [
                            [0.9, "S"],
                            [1.0, "M"],
                            [1.15, "L"],
                            [1.25, "XL"],
                          ] as const
                        ).map(([scaleVal, label]) => {
                          const active = Math.abs(uiScale - scaleVal) < 0.025;
                          return (
                            <button
                              key={label}
                              type="button"
                              onClick={() => setUiScale(scaleVal)}
                              className={`rounded border py-1 font-mono text-xs font-medium transition-colors ${
                                active
                                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="mb-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
                        <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Workspace Features
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            resetSettings();
                            setUiScale(1);
                          }}
                          className="flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset
                        </button>
                      </div>

                      <div className="flex flex-col gap-2 text-[0.8125rem]">
                        <SettingToggle
                          label="Header Market Tape"
                          checked={settings.showMarketTape}
                          onChange={(v) => updateSetting("showMarketTape", v)}
                        />
                        <SettingToggle
                          label="Session Stats Strip"
                          checked={settings.showSessionStrip}
                          onChange={(v) => updateSetting("showSessionStrip", v)}
                        />
                        <SettingToggle
                          label="Candle Anatomy & 52W Bar"
                          checked={settings.showCandleAnatomy}
                          onChange={(v) => updateSetting("showCandleAnatomy", v)}
                        />
                        <SettingToggle
                          label="Linked Corporate Filings"
                          checked={settings.showLinkedFilings}
                          onChange={(v) => updateSetting("showLinkedFilings", v)}
                        />
                        <SettingToggle
                          label="Volume Histogram"
                          checked={settings.showVolume}
                          onChange={(v) => updateSetting("showVolume", v)}
                        />
                        <SettingToggle
                          label="52W High/Low Price Lines"
                          checked={settings.show52wLines}
                          onChange={(v) => updateSetting("show52wLines", v)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Active Tab Body */}
            {activeTab === "chart" && selectedSecurity ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {/* Security Title + Toolbar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="font-mono text-[0.9375rem] font-bold text-[var(--text-primary)]">
                      {selectedSecurity.symbol}
                    </span>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      {selectedSecurity.series}
                    </span>
                    <span className="hidden truncate text-[0.8125rem] text-[var(--text-secondary)] sm:inline">
                      {selectedSecurity.security}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
                    <span className="text-base font-bold text-[var(--text-primary)]">
                      {fmtPrice(selectedSecurity.close)}
                    </span>
                    <span
                      className={`text-[0.8125rem] font-semibold ${
                        selectedSecurity.changePct >= 0
                          ? "text-[var(--bull)]"
                          : "text-[var(--bear)]"
                      }`}
                    >
                      {selectedSecurity.change >= 0 ? "+" : ""}
                      {fmtPrice(selectedSecurity.change)} (
                      {fmtPct(selectedSecurity.changePct)})
                    </span>
                  </div>
                </div>

                {/* Compact Chart Toolbar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setChartMode("security")}
                        className={`rounded px-2.5 py-0.5 text-xs font-medium ${
                          chartMode === "security"
                            ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        Security
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMode("market")}
                        className={`rounded px-2.5 py-0.5 text-xs font-medium ${
                          chartMode === "market"
                            ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        Market Basket
                      </button>
                    </div>

                    {chartMode === "security" && (
                      <>
                        {/* Daily / Monthly / Yearly Timeframe Switcher */}
                        <div
                          role="group"
                          aria-label="Chart timeframe"
                          className="flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
                        >
                          {(
                            [
                              {
                                id: "daily" as const,
                                label: "Daily",
                                enabled: true,
                                reason: "Daily trading sessions",
                              },
                              {
                                id: "monthly" as const,
                                label: "Monthly",
                                enabled: canMonthly,
                                reason: canMonthly
                                  ? `Monthly candles (${monthlyBars.length} months)`
                                  : "Needs sessions across at least 2 months",
                              },
                              {
                                id: "yearly" as const,
                                label: "Yearly",
                                enabled: canYearly,
                                reason: canYearly
                                  ? `Yearly candles (${yearlyBars.length} years)`
                                  : "Needs sessions across at least 2 years",
                              },
                            ] as const
                          ).map((tf) => {
                            const active = effectiveTimeframe === tf.id;
                            return (
                              <button
                                key={tf.id}
                                type="button"
                                disabled={!tf.enabled}
                                title={tf.reason}
                                onClick={() => setTimeframe(tf.id)}
                                className={`rounded px-2.5 py-0.5 text-xs font-medium transition-colors ${
                                  active
                                    ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                                    : tf.enabled
                                      ? "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                      : "text-[var(--text-muted)] opacity-40"
                                }`}
                              >
                                {tf.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Upgraded Overlays Dropdown */}
                        <div ref={indMenuRef} className="relative">
                          <button
                            type="button"
                            aria-expanded={indicatorsMenuOpen}
                            onClick={() => setIndicatorsMenuOpen((v) => !v)}
                            className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                              indicatorsMenuOpen
                                ? "border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                            }`}
                          >
                            <span>Overlays ({activeOverlayCount})</span>
                            <ChevronDown
                              className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform ${
                                indicatorsMenuOpen ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {indicatorsMenuOpen && (
                            <div className="absolute top-9 left-0 z-40 w-80 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
                              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
                                <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                  Chart Overlays
                                </span>
                                {activeOverlayCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveOverlayIds([])}
                                    className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    Clear all
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-col gap-0.5 p-1.5">
                                {overlayOptions.map((opt) => {
                                  const checked = activeOverlayIds.includes(opt.id);
                                  const needsMore = chartBars.length < opt.minBars;
                                  const swatchSample = opt.compute(chartBars, theme === "dark")[0];
                                  const dotColor = swatchSample
                                    ? theme === "dark"
                                      ? swatchSample.colorDark
                                      : swatchSample.colorLight
                                    : undefined;
                                  return (
                                    <div
                                      key={opt.id}
                                      className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors ${
                                        checked
                                          ? "bg-[var(--bg-hover)]"
                                          : "hover:bg-[var(--bg-hover)]"
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleOverlayId(opt.id)}
                                        className="flex flex-1 items-center gap-2.5 text-left min-w-0"
                                      >
                                        <span
                                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                            checked
                                              ? "border-transparent bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                                              : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                                          }`}
                                        >
                                          {checked && <Check className="h-3 w-3" />}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="flex items-center gap-1.5 truncate font-medium text-[var(--text-primary)]">
                                            {dotColor && (
                                              <span
                                                className="h-2 w-2 shrink-0 rounded-full"
                                                style={{ backgroundColor: dotColor }}
                                              />
                                            )}
                                            <span className="truncate">{opt.name}</span>
                                          </span>
                                          <span className="block text-[0.6875rem] text-[var(--text-muted)]">
                                            {opt.category}
                                          </span>
                                        </span>
                                      </button>
                                      <div className="flex shrink-0 items-center gap-2">
                                        {needsMore ? (
                                          <span className="rounded bg-amber-500/12 px-1.5 py-0.5 font-mono text-[0.6875rem] text-amber-700 dark:text-amber-300">
                                            min {opt.minBars}{barUnit}
                                          </span>
                                        ) : (
                                          <span className="font-mono text-[0.6875rem] text-[var(--bull)]">
                                            Ready
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          title={`About ${opt.name}`}
                                          onClick={() => {
                                            setGuideFocusId(opt.id);
                                            setGuideOpen(true);
                                            setIndicatorsMenuOpen(false);
                                          }}
                                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                                        >
                                          <HelpCircle className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="border-t border-[var(--border-subtle)] p-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGuideFocusId(null);
                                    setGuideOpen(true);
                                    setIndicatorsMenuOpen(false);
                                  }}
                                  className="flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                >
                                  <BookOpen className="h-3.5 w-3.5" />
                                  <span>Learn how overlays work</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Custom Oscillator Dropdown */}
                        <SelectMenu
                          value={activeOscillatorId}
                          onChange={setActiveOscillatorId}
                          prefix="Oscillator:"
                          ariaLabel="Oscillator pane"
                          menuWidthClass="w-72"
                          options={[
                            { value: "none", label: "Off" },
                            ...oscillatorOptions.map((opt) => ({
                              value: opt.id,
                              label: opt.name,
                              badge:
                                chartBars.length < opt.minBars
                                  ? `min ${opt.minBars}${barUnit}`
                                  : "Ready",
                            })),
                          ]}
                        />
                      </>
                    )}
                  </div>

                  {chartMode === "security" && (
                    <button
                      type="button"
                      onClick={() => {
                        setGuideFocusId(null);
                        setGuideOpen(true);
                      }}
                      className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      <span>Indicator Guide</span>
                    </button>
                  )}
                </div>

                {/* Chart Canvas */}
                {chartMode === "security" ? (
                  <CandlestickChart
                    security={selectedSecurity}
                    bars={chartBars}
                    timeframe={effectiveTimeframe}
                    indicators={allIndicators}
                    activeOverlayIds={activeOverlayIds}
                    activeOscillatorId={activeOscillatorId}
                    showVolume={settings.showVolume}
                    show52wLines={settings.show52wLines}
                  />
                ) : (
                  <MarketCandleStrip
                    securities={activeSession.securities}
                    selectedId={selectedSecurity.id}
                    onSelect={(rec) => setSelectedId(rec.id)}
                  />
                )}

                {/* Optional Session Strip / Anatomy / Filings */}
                <SessionTechnicalsCard
                  security={selectedSecurity}
                  corpActions={activeSession.corpActions}
                  announcements={activeSession.announcements}
                  boardMeetings={activeSession.boardMeetings}
                  showSessionStrip={settings.showSessionStrip}
                  showCandleAnatomy={settings.showCandleAnatomy}
                  showLinkedFilings={settings.showLinkedFilings}
                />
              </div>
            ) : (
              <MarketAnalyticsView
                session={activeSession}
                section={activeTab === "chart" ? "movers" : activeTab}
                onSelectSecurity={(rec) => {
                  setSelectedId(rec.id);
                  setActiveTab("chart");
                  setChartMode("security");
                }}
              />
            )}
          </main>
        </div>
      )}

      <IndicatorGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        availableBars={chartBars.length}
        activeOverlayIds={activeOverlayIds}
        activeOscillatorId={activeOscillatorId}
        onToggleOverlay={toggleOverlayId}
        onSelectOscillator={setActiveOscillatorId}
        initialFocusId={guideFocusId}
      />
    </div>
  );
}

function SettingToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2">
      <span className="text-[var(--text-primary)]">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[var(--accent)]"
      />
    </label>
  );
}
