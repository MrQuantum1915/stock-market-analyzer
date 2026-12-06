"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import type { OhlcBar, SecurityRecord } from "@/lib/bhavcopy/types";
import { buildSimulatedHistory } from "@/lib/indicators/technicals";
import { fmtCr, fmtPct, fmtPrice } from "@/lib/format";
import {
  CandlestickChart,
  type OscillatorType,
  type OverlayKey,
} from "./CandlestickChart";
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

const OVERLAY_OPTIONS: { key: Exclude<OverlayKey, "volume" | "levels52w">; label: string }[] = [
  { key: "sma20", label: "SMA (20)" },
  { key: "sma50", label: "SMA (50)" },
  { key: "ema9", label: "EMA (9)" },
  { key: "ema21", label: "EMA (21)" },
  { key: "bb", label: "Bollinger Bands (20, 2)" },
  { key: "vwap", label: "Session VWAP" },
];

export function BhavcopyWorkspace({ initialTab = "chart" }: { initialTab?: WorkspaceTab }) {
  const {
    settings,
    updateSetting,
    resetSettings,
    uiScale,
    setUiScale,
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
  const [overlays, setOverlays] = useState<Record<OverlayKey, boolean>>({
    sma20: true,
    sma50: false,
    ema9: false,
    ema21: false,
    bb: false,
    vwap: true,
    volume: true,
    levels52w: false,
  });
  const [oscillator, setOscillator] = useState<OscillatorType>("rsi");
  const [indicatorsMenuOpen, setIndicatorsMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const indMenuRef = useRef<HTMLDivElement | null>(null);
  const setMenuRef = useRef<HTMLDivElement | null>(null);

  const effectiveOverlays = useMemo<Record<OverlayKey, boolean>>(
    () => ({
      ...overlays,
      volume: settings.showVolume,
      levels52w: settings.show52wLines,
    }),
    [overlays, settings.showVolume, settings.show52wLines]
  );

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
          isSimulated: false,
        });
      }
    }
    return bars;
  }, [sessions, selectedSecurity]);

  const usingSimulatedPreview =
    settings.enable60dPreview && realBars.length < 15;

  const chartBars = useMemo<OhlcBar[]>(() => {
    if (!selectedSecurity || !activeSession) return [];
    if (usingSimulatedPreview) {
      return buildSimulatedHistory(selectedSecurity, activeSession.tradeDate, 65);
    }
    return realBars;
  }, [selectedSecurity, activeSession, usingSimulatedPreview, realBars]);

  const activeOverlayCount = OVERLAY_OPTIONS.filter(
    (o) => overlays[o.key]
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
              Import an NSE PR folder, multiple PRddmmyy.zip archives, or load the attached PR041226 dataset.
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
                        {realBars.length < 15 && (
                          <SettingToggle
                            label="60D Simulated Backfill"
                            checked={settings.enable60dPreview}
                            onChange={(v) => updateSetting("enable60dPreview", v)}
                          />
                        )}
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
                        {/* Indicators Dropdown */}
                        <div ref={indMenuRef} className="relative">
                          <button
                            type="button"
                            onClick={() => setIndicatorsMenuOpen((v) => !v)}
                            className="flex h-8 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                          >
                            <span>Overlays ({activeOverlayCount})</span>
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          </button>

                          {indicatorsMenuOpen && (
                            <div className="absolute top-9 left-0 z-40 w-56 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-lg">
                              <div className="flex flex-col gap-1.5">
                                {OVERLAY_OPTIONS.map((opt) => (
                                  <label
                                    key={opt.key}
                                    className="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs hover:bg-[var(--bg-hover)]"
                                  >
                                    <span className="text-[var(--text-primary)]">
                                      {opt.label}
                                    </span>
                                    <input
                                      type="checkbox"
                                      checked={overlays[opt.key]}
                                      onChange={() =>
                                        setOverlays((prev) => ({
                                          ...prev,
                                          [opt.key]: !prev[opt.key],
                                        }))
                                      }
                                      className="accent-[var(--accent)]"
                                    />
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Oscillator Select */}
                        <select
                          value={oscillator}
                          onChange={(e) =>
                            setOscillator(e.target.value as OscillatorType)
                          }
                          aria-label="Oscillator pane"
                          className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        >
                          <option value="none">Oscillator: Off</option>
                          <option value="rsi">Oscillator: RSI (14)</option>
                          <option value="macd">Oscillator: MACD (12,26,9)</option>
                          <option value="atr">Oscillator: ATR (14)</option>
                          <option value="obv">Oscillator: OBV</option>
                        </select>
                      </>
                    )}
                  </div>

                  {chartMode === "security" && realBars.length < 15 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateSetting(
                          "enable60dPreview",
                          !settings.enable60dPreview
                        )
                      }
                      className={`h-8 rounded-md border px-2.5 font-mono text-xs transition-colors ${
                        settings.enable60dPreview
                          ? "border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {settings.enable60dPreview
                        ? "60D Preview: On"
                        : "60D Preview: Off"}
                    </button>
                  )}
                </div>

                {/* Chart Canvas */}
                {chartMode === "security" ? (
                  <CandlestickChart
                    security={selectedSecurity}
                    bars={chartBars}
                    overlays={effectiveOverlays}
                    oscillator={oscillator}
                    isDemoHistory={usingSimulatedPreview}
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
