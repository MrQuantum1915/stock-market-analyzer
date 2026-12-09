"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  CloudDownload,
  FileArchive,
  FolderUp,
  Loader2,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { FetchDateStatus } from "@/lib/bhavcopy/nse-fetch";
import { DateRangePicker } from "./DateRangePicker";
import { useAppContext, type FetchRangeOutcome } from "./Providers";

type ImportMode = "manual" | "auto";

function getIstDateOffset(daysAgo: number): string {
  const istMs = Date.now() + (5 * 60 + 30) * 60 * 1000 - daysAgo * 86_400_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

const STATUS_META: Record<
  FetchDateStatus,
  { label: string; toneClass: string }
> = {
  downloaded: {
    label: "Downloaded",
    toneClass: "bg-[var(--bull-bg)] text-[var(--bull)]",
  },
  cached: {
    label: "Local Cache",
    toneClass: "bg-[var(--bull-bg)] text-[var(--bull)]",
  },
  skipped_existing: {
    label: "Already Loaded",
    toneClass: "bg-[var(--bg-muted)] text-[var(--text-secondary)]",
  },
  skipped_weekend: {
    label: "Weekend",
    toneClass: "bg-[var(--bg-muted)] text-[var(--text-muted)]",
  },
  skipped_holiday: {
    label: "Market Holiday",
    toneClass: "bg-[var(--bg-muted)] text-[var(--text-muted)]",
  },
  not_found: {
    label: "Not Published",
    toneClass: "bg-[var(--bg-muted)] text-[var(--text-muted)]",
  },
  failed: {
    label: "Failed",
    toneClass: "bg-[var(--bear-bg)] text-[var(--bear)]",
  },
};

export function UploadModal() {
  const { uploadOpen } = useAppContext();
  if (!uploadOpen) return null;
  return <UploadModalDialog />;
}

function UploadModalDialog() {
  const {
    setUploadOpen,
    sessions,
    activeDate,
    setActiveDate,
    deleteDate,
    clearAll,
    importFiles,
    importDrop,
    fetchRange,
    fetchProgress,
    cancelFetchRange,
    loadSample,
    loading,
    error,
  } = useAppContext();

  const unifiedFileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<ImportMode>("manual");

  const [todayIso, setTodayIso] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [skipWeekends, setSkipWeekends] = useState(true);
  const [skipExisting, setSkipExisting] = useState(true);
  const [fetchOutcome, setFetchOutcome] = useState<FetchRangeOutcome | null>(null);

  const loadedDates = useMemo(
    () => new Set(sessions.map((s) => s.tradeDate)),
    [sessions]
  );

  const rangeDays = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) return 0;
    const [sy, sm, sd] = startDate.split("-").map(Number);
    const [ey, em, ed] = endDate.split("-").map(Number);
    return (
      Math.floor(
        (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000
      ) + 1
    );
  }, [startDate, endDate]);

  const openAutoTab = () => {
    setMode("auto");
    const today = getIstDateOffset(0);
    if (!todayIso) setTodayIso(today);
    if (!startDate || !endDate) {
      setEndDate(today);
      setStartDate(getIstDateOffset(6));
    }
  };

  const handleAutoFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetchOutcome(null);
    const outcome = await fetchRange({
      startDate,
      endDate,
      skipWeekends,
      skipExisting,
    });
    if (outcome) {
      setFetchOutcome(outcome);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={() => setUploadOpen(false)}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div>
            <h2 className="text-[0.9375rem] font-semibold text-[var(--text-primary)]">
              Import Bhavcopy Data
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Upload local PR archives or auto-fetch a date range from NSE.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUploadOpen(false)}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto p-4">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
            <button
              type="button"
              onClick={() => setMode("manual")}
              className={`flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === "manual"
                  ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload / Drop</span>
            </button>
            <button
              type="button"
              onClick={openAutoTab}
              className={`flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === "auto"
                  ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <CloudDownload className="h-3.5 w-3.5" />
              <span>Auto-Fetch Range</span>
            </button>
          </div>

          {mode === "manual" ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer) void importDrop(e.dataTransfer);
              }}
              className={`flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-5 text-center transition-colors ${
                dragging
                  ? "border-[var(--accent)] bg-[var(--accent-bg)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
              }`}
            >
              <Upload className="h-5 w-5 text-[var(--text-secondary)]" />
              <div className="mt-2 text-[0.8125rem] font-medium text-[var(--text-primary)]">
                Drop PR folders, multiple .zip archives, or .csv files here
              </div>
              <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                Files are grouped automatically by NSE trade date into multi-day history
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => unifiedFileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <FileArchive className="h-3.5 w-3.5" />
                  <span>Select Multi-ZIP / CSVs</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => folderInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)] disabled:opacity-50"
                >
                  <FolderUp className="h-3.5 w-3.5" />
                  <span>Select Folder(s)</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadSample()}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  Load PR041226
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleAutoFetch(e)}
              className="flex flex-col gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                <CalendarRange className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>NSE PR Archive + Delivery CSV (PRddmmyy.zip + sec_bhavdata_full)</span>
              </div>

              {todayIso && (
                <DateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  todayIso={todayIso}
                  loadedDates={loadedDates}
                  skipWeekends={skipWeekends}
                  skipExisting={skipExisting}
                  disabled={loading}
                  onChange={(nextStart, nextEnd) => {
                    setStartDate(nextStart);
                    setEndDate(nextEnd);
                    setFetchOutcome(null);
                  }}
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-[var(--text-secondary)]">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={skipWeekends}
                      disabled={loading}
                      onChange={(e) => setSkipWeekends(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--text-primary)]"
                    />
                    <span>Skip weekends</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={skipExisting}
                      disabled={loading}
                      onChange={(e) => setSkipExisting(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--text-primary)]"
                    />
                    <span>Skip already loaded</span>
                  </label>
                </div>

                {fetchProgress?.active ? (
                  <button
                    type="button"
                    onClick={cancelFetchRange}
                    className="flex items-center gap-1.5 rounded-md border border-[var(--bear)]/40 bg-[var(--bear-bg)] px-3 py-1.5 text-xs font-medium text-[var(--bear)] transition-opacity hover:opacity-90"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={loading || !startDate || !endDate || rangeDays <= 0 || rangeDays > 1830}
                    className="flex items-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3 py-1.5 text-xs font-medium text-[var(--bg-surface)] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="h-3.5 w-3.5" />
                    )}
                    <span>{loading ? "Preparing..." : "Fetch & Import Range"}</span>
                  </button>
                )}
              </div>

              {fetchProgress?.active && (
                <div className="flex flex-col gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>
                        Fetching{" "}
                        <span className="font-mono">
                          {fetchProgress.currentDate}
                        </span>
                      </span>
                    </span>
                    <span className="font-mono text-[0.6875rem] tabular-nums text-[var(--text-muted)]">
                      {fetchProgress.completed}/{fetchProgress.total} (
                      {Math.round(
                        (fetchProgress.completed /
                          Math.max(1, fetchProgress.total)) *
                          100
                      )}
                      %)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-150"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (fetchProgress.completed /
                              Math.max(1, fetchProgress.total)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[0.6875rem] text-[var(--text-muted)]">
                    <span>imported: {fetchProgress.importedCount}</span>
                    <span>
                      dl:{fetchProgress.downloaded} cache:{fetchProgress.cached} 404:
                      {fetchProgress.notFound} err:{fetchProgress.failed}
                    </span>
                  </div>
                </div>
              )}

              {fetchOutcome && (
                <div className="flex flex-col gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      {fetchOutcome.importedCount === 0 &&
                      fetchOutcome.summary.failed > 0 ? (
                        <AlertCircle className="h-3.5 w-3.5 text-[var(--bear)]" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--bull)]" />
                      )}
                      <span>
                        Imported {fetchOutcome.importedCount}{" "}
                        {fetchOutcome.importedCount === 1 ? "session" : "sessions"}
                        {fetchOutcome.cancelled ? " (stopped)" : ""}
                      </span>
                    </span>
                    <span className="font-mono text-[0.6875rem] text-[var(--text-muted)]">
                      dl:{fetchOutcome.summary.downloaded} cache:
                      {fetchOutcome.summary.cached} 404:
                      {fetchOutcome.summary.not_found} err:
                      {fetchOutcome.summary.failed}
                    </span>
                  </div>

                  {fetchOutcome.reports.length > 0 && (
                    <div className="max-h-32 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                      {fetchOutcome.reports
                        .filter((r) => r.status !== "skipped_weekend")
                        .slice(-150)
                        .reverse()
                        .map((r) => {
                          const meta = STATUS_META[r.status];
                          return (
                            <div
                              key={`${r.tradeDate}-${r.filename}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[0.6875rem]"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-medium text-[var(--text-primary)]">
                                  {r.tradeDate}
                                </span>
                                <span className="font-mono text-[var(--text-muted)]">
                                  {r.filename}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {r.message &&
                                  (r.status === "failed" ||
                                    r.status === "downloaded" ||
                                    r.status === "cached") && (
                                    <span
                                      className={`max-w-44 truncate ${
                                        r.status === "failed"
                                          ? "text-[var(--bear)]"
                                          : "text-[var(--text-muted)]"
                                      }`}
                                      title={r.message}
                                    >
                                      {r.message}
                                    </span>
                                  )}
                                <span
                                  className={`rounded px-1.5 py-0.5 font-medium ${meta.toneClass}`}
                                >
                                  {meta.label}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </form>
          )}

          <input
            ref={unifiedFileInputRef}
            type="file"
            multiple
            accept=".zip,.csv"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void importFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void importFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />

          {error && (
            <div className="rounded-md border border-[var(--bear)]/30 bg-[var(--bear-bg)] px-3 py-2 text-[0.75rem] text-[var(--bear)]">
              {error}
            </div>
          )}

          {/* Stored Trading Sessions */}
          <div>
            <div className="mb-2 flex items-center justify-between text-[0.6875rem]">
              <span className="font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Loaded Sessions ({sessions.length})
              </span>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearAll()}
                  className="font-medium text-[var(--bear)] hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {sessions.length === 0 ? (
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-center text-xs text-[var(--text-muted)]">
                No trading sessions stored yet.
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                {sessions.map((s) => {
                  const isActive = s.tradeDate === activeDate;
                  return (
                    <div
                      key={s.tradeDate}
                      className={`flex items-center justify-between px-3 py-2 text-xs ${
                        isActive ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDate(s.tradeDate);
                          setUploadOpen(false);
                        }}
                        className="flex flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`font-mono font-semibold ${
                            isActive ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                          }`}
                        >
                          {s.displayDate}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[0.6875rem] ${
                            isActive
                              ? "border border-current/25 text-[var(--sel-fg)]"
                              : "bg-[var(--bg-muted)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {s.folderLabel}
                        </span>
                        <span
                          className={`text-[0.6875rem] ${
                            isActive ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                          }`}
                        >
                          {s.summary.totalSecurities.toLocaleString("en-IN")} rows
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteDate(s.tradeDate)}
                        className={`rounded p-1 hover:text-[var(--bear)] ${
                          isActive
                            ? "text-[var(--sel-muted)]"
                            : "text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
                        }`}
                        title="Remove session"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
