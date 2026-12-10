"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  HelpCircle,
  Layers,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import type { OhlcBar, SecurityRecord } from "@/lib/bhavcopy/types";
import {
  aggregateBarsByTimeframe,
  type ChartTimeframe,
} from "@/lib/bhavcopy/timeframe";
import {
  computePriceLevels,
  type LevelGroupId,
} from "@/lib/indicators/levels";
import {
  areIndicatorParamsModified,
  getIndicatorMinBars,
  getIndicatorName,
  getIndicatorSwatch,
  getNextOverlaySequenceParams,
} from "@/lib/indicators/registry";
import { fmtCr, fmtPct, fmtPrice } from "@/lib/format";
import { CandlestickChart } from "./CandlestickChart";
import { IndicatorGuideModal } from "./IndicatorGuideModal";
import { IndicatorParamsEditor } from "./IndicatorParamsEditor";
import { LevelsGuideModal } from "./LevelsGuideModal";
import { LevelsPanel } from "./LevelsPanel";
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
    indicatorParamsMap,
    setIndicatorParams,
    resetIndicatorParams,
    overlayInstances,
    addOverlayInstance,
    toggleSingleOverlay,
    removeOverlayInstance,
    updateOverlayInstanceParams,
    resetOverlayInstanceParams,
    clearOverlayInstances,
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
  const [activeOscillatorId, setActiveOscillatorId] = useState<string>("rsi");
  const [indicatorsMenuOpen, setIndicatorsMenuOpen] = useState(false);
  const [expandedOverlayParamId, setExpandedOverlayParamId] = useState<string | null>(
    null
  );
  const [oscParamsOpen, setOscParamsOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideFocusId, setGuideFocusId] = useState<string | null>(null);
  const [levelsGuideOpen, setLevelsGuideOpen] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState(true);
  const [activeLevelGroups, setActiveLevelGroups] = useState<LevelGroupId[]>([
    "swing_r",
    "swing_s",
    "delivery",
  ]);
  const [dragging, setDragging] = useState(false);

  const indMenuRef = useRef<HTMLDivElement | null>(null);
  const oscMenuRef = useRef<HTMLDivElement | null>(null);
  const setMenuRef = useRef<HTMLDivElement | null>(null);

  const overlayOptions = useMemo(
    () => allIndicators.filter((i) => i.placement === "overlay"),
    [allIndicators]
  );

  const oscillatorOptions = useMemo(
    () => allIndicators.filter((i) => i.placement === "oscillator"),
    [allIndicators]
  );

  const activeOscillator = useMemo(
    () => oscillatorOptions.find((i) => i.id === activeOscillatorId) ?? null,
    [oscillatorOptions, activeOscillatorId]
  );

  const activeOscHasParams = Boolean(activeOscillator?.params?.length);
  const activeOscParams = activeOscillator
    ? indicatorParamsMap[activeOscillator.id] ?? {}
    : {};
  const activeOscModified = activeOscillator
    ? areIndicatorParamsModified(activeOscillator, activeOscParams)
    : false;

  const toggleLevelGroup = (group: LevelGroupId) => {
    setActiveLevelGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (indMenuRef.current && !indMenuRef.current.contains(e.target as Node)) {
        setIndicatorsMenuOpen(false);
      }
      if (oscMenuRef.current && !oscMenuRef.current.contains(e.target as Node)) {
        setOscParamsOpen(false);
      }
      if (setMenuRef.current && !setMenuRef.current.contains(e.target as Node)) {
        setSettingsMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIndicatorsMenuOpen(false);
        setOscParamsOpen(false);
        setSettingsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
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
          deliveryQty: match.deliveryQty,
          deliveryPct: match.deliveryPct,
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

  const levelsReport = useMemo(
    () =>
      selectedSecurity ? computePriceLevels(selectedSecurity, chartBars) : null,
    [selectedSecurity, chartBars]
  );

  const visibleChartLevels = useMemo(() => {
    if (!levelsReport || !settings.showLevelLines) return [];
    const activeSet = new Set<string>(activeLevelGroups);
    return levelsReport.allLevels.filter((lvl) => activeSet.has(lvl.group));
  }, [levelsReport, activeLevelGroups, settings.showLevelLines]);

  const activeOverlayCount = overlayInstances.length;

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
                          label="Volume Histogram"
                          checked={settings.showVolume}
                          onChange={(v) => updateSetting("showVolume", v)}
                        />
                        <SettingToggle
                          label="52W High/Low Price Lines"
                          checked={settings.show52wLines}
                          onChange={(v) => updateSetting("show52wLines", v)}
                        />
                        <SettingToggle
                          label="Support & Resistance Lines"
                          checked={settings.showLevelLines}
                          onChange={(v) => updateSetting("showLevelLines", v)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Active Tab Body (keep tabs mounted to preserve subtabs & scroll positions) */}
            {selectedSecurity && (
              <div
                className={
                  activeTab === "chart"
                    ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                    : "hidden"
                }
              >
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
                            <div className="absolute top-9 left-0 z-40 w-[22rem] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
                              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
                                <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                                  Chart Overlays
                                </span>
                                {activeOverlayCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      clearOverlayInstances();
                                      setExpandedOverlayParamId(null);
                                    }}
                                    className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                  >
                                    Clear all
                                  </button>
                                )}
                              </div>

                              <div className="flex max-h-[26rem] flex-col divide-y divide-[var(--border-subtle)]/60 overflow-y-auto p-1.5">
                                {overlayOptions.map((opt) => {
                                  const instances = overlayInstances.filter(
                                    (inst) => inst.indicatorId === opt.id
                                  );

                                  if (opt.allowMultiple) {
                                    const maxCount = opt.maxInstances ?? 4;
                                    const canAddMore = instances.length < maxCount;
                                    const nextSeqParams = getNextOverlaySequenceParams(
                                      opt,
                                      instances.map((i) => i.params)
                                    );
                                    const nextSeqName = getIndicatorName(
                                      opt,
                                      nextSeqParams
                                    );

                                    if (instances.length === 0) {
                                      const minBars = getIndicatorMinBars(
                                        opt,
                                        nextSeqParams
                                      );
                                      const needsMore = chartBars.length < minBars;
                                      const dotColor = getIndicatorSwatch(
                                        opt,
                                        theme === "dark",
                                        0
                                      );

                                      return (
                                        <div key={opt.id} className="py-0.5 first:pt-0 last:pb-0">
                                          <div className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-[var(--bg-hover)]">
                                            <button
                                              type="button"
                                              onClick={() => addOverlayInstance(opt.id)}
                                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                            >
                                              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] transition-colors" />
                                              <span className="min-w-0 flex-1">
                                                <span className="flex items-center gap-1.5 truncate font-medium text-[var(--text-primary)]">
                                                  {dotColor && (
                                                    <span
                                                      className="h-2 w-2 shrink-0 rounded-full"
                                                      style={{
                                                        backgroundColor: dotColor,
                                                      }}
                                                    />
                                                  )}
                                                  <span className="truncate">
                                                    {nextSeqName}
                                                  </span>
                                                </span>
                                                <span className="block text-[0.6875rem] text-[var(--text-muted)]">
                                                  {opt.category}
                                                </span>
                                              </span>
                                            </button>

                                            <div className="flex shrink-0 items-center gap-1">
                                              {needsMore ? (
                                                <span className="mr-0.5 rounded bg-[var(--warn-bg)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--warn)]">
                                                  min {minBars}
                                                  {barUnit}
                                                </span>
                                              ) : (
                                                <span className="mr-0.5 font-mono text-[0.6875rem] text-[var(--bull)]">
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
                                        </div>
                                      );
                                    }

                                    return (
                                      <div key={opt.id} className="py-0.5 first:pt-0 last:pb-0">
                                        {instances.map((inst, idx) => {
                                          const minBars = getIndicatorMinBars(
                                            opt,
                                            inst.params
                                          );
                                          const displayName = getIndicatorName(
                                            opt,
                                            inst.params
                                          );
                                          const needsMore =
                                            chartBars.length < minBars;
                                          const dotColor = getIndicatorSwatch(
                                            opt,
                                            theme === "dark",
                                            inst.colorIndex
                                          );
                                          const isExpanded =
                                            expandedOverlayParamId ===
                                            inst.instanceId;

                                          return (
                                            <div key={inst.instanceId} className="rounded-md">
                                              <div
                                                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors ${
                                                  isExpanded
                                                    ? "bg-[var(--bg-hover)]"
                                                    : "hover:bg-[var(--bg-hover)]"
                                                }`}
                                              >
                                                <button
                                                  type="button"
                                                  title={`Remove ${displayName}`}
                                                  onClick={() => {
                                                    if (isExpanded) {
                                                      setExpandedOverlayParamId(null);
                                                    }
                                                    removeOverlayInstance(
                                                      inst.instanceId
                                                    );
                                                  }}
                                                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                                >
                                                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-transparent bg-[var(--sel-bg)] text-[var(--sel-fg)] transition-colors">
                                                    <Check className="h-3 w-3" />
                                                  </span>
                                                  <span className="min-w-0 flex-1">
                                                    <span className="flex items-center gap-1.5 truncate font-medium text-[var(--text-primary)]">
                                                      {dotColor && (
                                                        <span
                                                          className="h-2 w-2 shrink-0 rounded-full"
                                                          style={{
                                                            backgroundColor:
                                                              dotColor,
                                                          }}
                                                        />
                                                      )}
                                                      <span className="truncate">
                                                        {displayName}
                                                      </span>
                                                    </span>
                                                    {idx === 0 && (
                                                      <span className="block text-[0.6875rem] text-[var(--text-muted)]">
                                                        {opt.category}
                                                      </span>
                                                    )}
                                                  </span>
                                                </button>

                                                <div className="flex shrink-0 items-center gap-1">
                                                  {needsMore ? (
                                                    <span className="mr-0.5 rounded bg-[var(--warn-bg)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--warn)]">
                                                      min {minBars}
                                                      {barUnit}
                                                    </span>
                                                  ) : (
                                                    <span className="mr-0.5 font-mono text-[0.6875rem] text-[var(--bull)]">
                                                      Ready
                                                    </span>
                                                  )}
                                                  <button
                                                    type="button"
                                                    aria-expanded={isExpanded}
                                                    title={`Configure ${displayName} parameters`}
                                                    onClick={() =>
                                                      setExpandedOverlayParamId(
                                                        (cur) =>
                                                          cur === inst.instanceId
                                                            ? null
                                                            : inst.instanceId
                                                      )
                                                    }
                                                    className={`rounded p-1 transition-colors ${
                                                      isExpanded
                                                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                                                        : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                                                    }`}
                                                  >
                                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                                  </button>
                                                  {idx === 0 ? (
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
                                                  ) : (
                                                    <span
                                                      className="w-[1.375rem]"
                                                      aria-hidden="true"
                                                    />
                                                  )}
                                                </div>
                                              </div>

                                              {isExpanded && (
                                                <div className="mx-2 mb-1.5 mt-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
                                                  <IndicatorParamsEditor
                                                    indicator={opt}
                                                    params={inst.params}
                                                    availableBars={chartBars.length}
                                                    barUnit={barUnit}
                                                    compact
                                                    onChange={(next) =>
                                                      updateOverlayInstanceParams(
                                                        inst.instanceId,
                                                        next
                                                      )
                                                    }
                                                    onReset={() =>
                                                      resetOverlayInstanceParams(
                                                        inst.instanceId
                                                      )
                                                    }
                                                  />
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}

                                        {canAddMore && (
                                          <div className="pl-8 pr-2 pb-1 pt-0.5">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const createdId =
                                                  addOverlayInstance(opt.id);
                                                if (createdId) {
                                                  setExpandedOverlayParamId(
                                                    createdId
                                                  );
                                                }
                                              }}
                                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.6875rem] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                            >
                                              <Plus className="h-3 w-3" />
                                              <span>Add {nextSeqName}</span>
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  }

                                  const activeInst = instances[0] ?? null;
                                  const checked = Boolean(activeInst);
                                  const params =
                                    activeInst?.params ??
                                    indicatorParamsMap[opt.id] ??
                                    {};
                                  const minBars = getIndicatorMinBars(opt, params);
                                  const displayName = getIndicatorName(opt, params);
                                  const needsMore = chartBars.length < minBars;
                                  const dotColor = getIndicatorSwatch(
                                    opt,
                                    theme === "dark"
                                  );
                                  const hasParams = Boolean(opt.params?.length);
                                  const isModified = areIndicatorParamsModified(
                                    opt,
                                    params
                                  );
                                  const isExpanded =
                                    expandedOverlayParamId === opt.id;

                                  return (
                                    <div key={opt.id} className="py-0.5 first:pt-0 last:pb-0">
                                      <div
                                        className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors ${
                                          checked || isExpanded
                                            ? "bg-[var(--bg-hover)]"
                                            : "hover:bg-[var(--bg-hover)]"
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            toggleSingleOverlay(opt.id)
                                          }
                                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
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
                                                  style={{
                                                    backgroundColor: dotColor,
                                                  }}
                                                />
                                              )}
                                              <span className="truncate">
                                                {displayName}
                                              </span>
                                              {isModified && (
                                                <span className="rounded bg-[var(--bg-muted)] px-1 py-0.5 font-mono text-[0.5625rem] font-semibold uppercase text-[var(--text-secondary)]">
                                                  Custom
                                                </span>
                                              )}
                                            </span>
                                            <span className="block text-[0.6875rem] text-[var(--text-muted)]">
                                              {opt.category}
                                            </span>
                                          </span>
                                        </button>
                                        <div className="flex shrink-0 items-center gap-1">
                                          {needsMore ? (
                                            <span className="mr-0.5 rounded bg-[var(--warn-bg)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--warn)]">
                                              min {minBars}
                                              {barUnit}
                                            </span>
                                          ) : (
                                            <span className="mr-0.5 font-mono text-[0.6875rem] text-[var(--bull)]">
                                              Ready
                                            </span>
                                          )}
                                          {hasParams && (
                                            <button
                                              type="button"
                                              aria-expanded={isExpanded}
                                              title={`Configure ${displayName} parameters`}
                                              onClick={() =>
                                                setExpandedOverlayParamId((cur) =>
                                                  cur === opt.id ? null : opt.id
                                                )
                                              }
                                              className={`rounded p-1 transition-colors ${
                                                isExpanded
                                                  ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                                                  : isModified
                                                    ? "bg-[var(--bg-muted)] text-[var(--text-primary)]"
                                                    : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                                              }`}
                                            >
                                              <SlidersHorizontal className="h-3.5 w-3.5" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            title={`About ${displayName}`}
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

                                      {hasParams && isExpanded && (
                                        <div className="mx-2 mb-1.5 mt-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
                                          <IndicatorParamsEditor
                                            indicator={opt}
                                            params={params}
                                            availableBars={chartBars.length}
                                            barUnit={barUnit}
                                            compact
                                            onChange={(next) => {
                                              if (activeInst) {
                                                updateOverlayInstanceParams(
                                                  activeInst.instanceId,
                                                  next
                                                );
                                              } else {
                                                setIndicatorParams(opt.id, next);
                                              }
                                            }}
                                            onReset={() => {
                                              if (activeInst) {
                                                resetOverlayInstanceParams(
                                                  activeInst.instanceId
                                                );
                                              } else {
                                                resetIndicatorParams(opt.id);
                                              }
                                            }}
                                          />
                                        </div>
                                      )}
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

                        {/* Custom Oscillator Dropdown + Contextual Parameter Trigger */}
                        <div ref={oscMenuRef} className="relative flex items-center gap-1">
                          <SelectMenu
                            value={activeOscillatorId}
                            onChange={(nextId) => {
                              setActiveOscillatorId(nextId);
                              setOscParamsOpen(false);
                            }}
                            prefix="Oscillator:"
                            ariaLabel="Oscillator pane"
                            menuWidthClass="w-72"
                            options={[
                              { value: "none", label: "Off" },
                              ...oscillatorOptions.map((opt) => {
                                const params = indicatorParamsMap[opt.id] ?? {};
                                const minBars = getIndicatorMinBars(opt, params);
                                return {
                                  value: opt.id,
                                  label: getIndicatorName(opt, params),
                                  badge:
                                    chartBars.length < minBars
                                      ? `min ${minBars}${barUnit}`
                                      : "Ready",
                                };
                              }),
                            ]}
                          />

                          {activeOscHasParams && activeOscillator && (
                            <>
                              <button
                                type="button"
                                aria-expanded={oscParamsOpen}
                                title={`Configure ${getIndicatorName(
                                  activeOscillator,
                                  activeOscParams
                                )} parameters`}
                                onClick={() => setOscParamsOpen((v) => !v)}
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                  oscParamsOpen
                                    ? "border-[var(--border-strong)] bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                                    : activeOscModified
                                      ? "border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]"
                                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                              </button>

                              {oscParamsOpen && (
                                <div className="absolute top-9 right-0 z-40 w-64 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-xl sm:left-0 sm:right-auto">
                                  <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                                      {getIndicatorName(
                                        activeOscillator,
                                        activeOscParams
                                      )}
                                    </span>
                                    <span className="text-[0.6875rem] text-[var(--text-muted)]">
                                      Parameters
                                    </span>
                                  </div>
                                  <IndicatorParamsEditor
                                    indicator={activeOscillator}
                                    params={activeOscParams}
                                    availableBars={chartBars.length}
                                    barUnit={barUnit}
                                    onChange={(next) =>
                                      setIndicatorParams(activeOscillator.id, next)
                                    }
                                    onReset={() =>
                                      resetIndicatorParams(activeOscillator.id)
                                    }
                                  />
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {chartMode === "security" && (
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 items-center overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                        <button
                          type="button"
                          onClick={() => setLevelsOpen((v) => !v)}
                          title="Toggle Key Levels panel"
                          className={`flex h-full items-center gap-1.5 px-2.5 text-xs font-medium transition-colors ${
                            levelsOpen
                              ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                              : "text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                          }`}
                        >
                          <Layers className="h-3.5 w-3.5" />
                          <span>
                            Levels
                            {visibleChartLevels.length > 0
                              ? ` (${visibleChartLevels.length})`
                              : ""}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSetting("showLevelLines", !settings.showLevelLines)
                          }
                          title={
                            settings.showLevelLines
                              ? "Hide Support & Resistance lines on chart"
                              : "Show Support & Resistance lines on chart"
                          }
                          aria-label={
                            settings.showLevelLines
                              ? "Hide level lines on chart"
                              : "Show level lines on chart"
                          }
                          className={`flex h-full w-7 items-center justify-center border-l border-[var(--border-subtle)] transition-colors ${
                            settings.showLevelLines
                              ? "text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                              : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {settings.showLevelLines ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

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
                    </div>
                  )}
                </div>

                {/* Chart Canvas + Optional Key Levels Side Panel */}
                {chartMode === "security" ? (
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
                    <CandlestickChart
                      security={selectedSecurity}
                      bars={chartBars}
                      timeframe={effectiveTimeframe}
                      indicators={allIndicators}
                      overlayInstances={overlayInstances}
                      activeOscillatorId={activeOscillatorId}
                      levelLines={visibleChartLevels}
                      showVolume={settings.showVolume}
                      show52wLines={settings.show52wLines}
                    />
                    {levelsOpen && levelsReport && (
                      <LevelsPanel
                        report={levelsReport}
                        timeframe={effectiveTimeframe}
                        showLinesOnChart={settings.showLevelLines}
                        onToggleShowLinesOnChart={(next) =>
                          updateSetting("showLevelLines", next)
                        }
                        activeGroups={activeLevelGroups}
                        onToggleGroup={toggleLevelGroup}
                        onOpenGuide={() => setLevelsGuideOpen(true)}
                        onClose={() => setLevelsOpen(false)}
                      />
                    )}
                  </div>
                ) : (
                  <MarketCandleStrip
                    securities={activeSession.securities}
                    selectedId={selectedSecurity.id}
                    onSelect={(rec) => setSelectedId(rec.id)}
                  />
                )}

                {/* Optional Session Strip / Candle Anatomy */}
                <SessionTechnicalsCard
                  security={selectedSecurity}
                  showSessionStrip={settings.showSessionStrip}
                  showCandleAnatomy={settings.showCandleAnatomy}
                />
              </div>
            )}

            <MarketAnalyticsView
              session={activeSession}
              section={activeTab === "chart" ? null : activeTab}
              selectedId={selectedSecurity?.id}
              onSelectSecurity={(rec) => {
                setSelectedId(rec.id);
                setActiveTab("chart");
                setChartMode("security");
              }}
            />
          </main>
        </div>
      )}

      <IndicatorGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        availableBars={chartBars.length}
        activeOscillatorId={activeOscillatorId}
        onSelectOscillator={setActiveOscillatorId}
        initialFocusId={guideFocusId}
      />

      <LevelsGuideModal
        open={levelsGuideOpen}
        onClose={() => setLevelsGuideOpen(false)}
        symbol={selectedSecurity?.symbol ?? "Security"}
        timeframe={effectiveTimeframe}
        report={levelsReport}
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
