"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { parseBhavcopyBundle, type RawBhavcopyFile } from "@/lib/bhavcopy/parser";
import {
  extractBundlesFromDataTransfer,
  extractBundlesFromUpload,
  type BhavcopyBundleInput,
} from "@/lib/bhavcopy/ingest";
import {
  clearAllSessionsFromDb,
  deleteSessionFromDb,
  loadAllSessionsFromDb,
  saveSessionToDb,
} from "@/lib/bhavcopy/storage";
import type { BhavcopySession } from "@/lib/bhavcopy/types";
import type { FetchDateReport, FetchDateStatus } from "@/lib/bhavcopy/nse-fetch";
import { BUILTIN_INDICATORS } from "@/lib/indicators/registry";
import type { IndicatorDefinition } from "@/lib/indicators/types";

export type ThemeMode = "light" | "dark";

export interface WorkspaceSettings {
  showMarketTape: boolean;
  showSessionStrip: boolean;
  showCandleAnatomy: boolean;
  showVolume: boolean;
  show52wLines: boolean;
  showLevelLines: boolean;
}

const DEFAULT_SETTINGS: WorkspaceSettings = {
  showMarketTape: true,
  showSessionStrip: true,
  showCandleAnatomy: false,
  showVolume: true,
  show52wLines: false,
  showLevelLines: true,
};

export interface FetchRangeOutcome {
  importedCount: number;
  reports: FetchDateReport[];
  summary: Record<FetchDateStatus, number>;
}

interface AppContextValue {
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  uiScale: number;
  setUiScale: (scale: number) => void;
  stepUiScale: (delta: number) => void;
  settings: WorkspaceSettings;
  updateSetting: <K extends keyof WorkspaceSettings>(
    key: K,
    val: WorkspaceSettings[K]
  ) => void;
  resetSettings: () => void;
  allIndicators: IndicatorDefinition[];
  sessions: BhavcopySession[];
  activeSession: BhavcopySession | null;
  activeDate: string;
  setActiveDate: (date: string) => void;
  loading: boolean;
  error: string | null;
  importNotice: string | null;
  uploadOpen: boolean;
  setUploadOpen: (open: boolean) => void;
  importFiles: (files: FileList) => Promise<void>;
  importDrop: (dataTransfer: DataTransfer) => Promise<void>;
  fetchRange: (params: {
    startDate: string;
    endDate: string;
    skipWeekends: boolean;
    skipExisting: boolean;
  }) => Promise<FetchRangeOutcome | null>;
  loadSample: () => Promise<void>;
  deleteDate: (tradeDate: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_STORAGE_KEY = "mb-theme";
const SCALE_STORAGE_KEY = "mb-ui-scale";
const SETTINGS_STORAGE_KEY = "mb-bhavcopy-settings";
const SETTINGS_DEFAULT_JSON = JSON.stringify(DEFAULT_SETTINGS);
const DEFAULT_UI_SCALE = 1;
const MIN_UI_SCALE = 0.85;
const MAX_UI_SCALE = 1.3;

const prefListeners = new Set<() => void>();
function emitPrefChange() {
  for (const fn of prefListeners) fn();
}
function subscribePref(cb: () => void) {
  prefListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (
      e.key === THEME_STORAGE_KEY ||
      e.key === SETTINGS_STORAGE_KEY ||
      e.key === SCALE_STORAGE_KEY
    ) {
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    prefListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function clampScale(val: number): number {
  return Math.round(Math.max(MIN_UI_SCALE, Math.min(MAX_UI_SCALE, val)) * 100) / 100;
}

function getScaleSnapshot(): number {
  try {
    const raw = localStorage.getItem(SCALE_STORAGE_KEY);
    if (raw) {
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed)) return clampScale(parsed);
    }
  } catch {
    // ignore
  }
  return DEFAULT_UI_SCALE;
}

function getThemeSnapshot(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  } catch {
    // ignore
  }
  return "light";
}

function getSettingsSnapshot(): string {
  try {
    return localStorage.getItem(SETTINGS_STORAGE_KEY) ?? SETTINGS_DEFAULT_JSON;
  } catch {
    return SETTINGS_DEFAULT_JSON;
  }
}

export function Providers({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore<ThemeMode>(
    subscribePref,
    getThemeSnapshot,
    () => "light"
  );
  const uiScale = useSyncExternalStore<number>(
    subscribePref,
    getScaleSnapshot,
    () => DEFAULT_UI_SCALE
  );
  const settingsJson = useSyncExternalStore<string>(
    subscribePref,
    getSettingsSnapshot,
    () => SETTINGS_DEFAULT_JSON
  );
  const settings = useMemo<WorkspaceSettings>(() => {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(settingsJson) };
    } catch {
      return DEFAULT_SETTINGS;
    }
  }, [settingsJson]);

  const allIndicators = BUILTIN_INDICATORS;

  const [sessions, setSessions] = useState<BhavcopySession[]>([]);
  const [activeDate, setActiveDate] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState<boolean>(false);

  // Sync root dark class and root rem font-size with theme & scale
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.fontSize = `${(16 * uiScale).toFixed(2)}px`;
  }, [uiScale]);

  const setUiScale = useCallback((scale: number) => {
    const clamped = clampScale(scale);
    try {
      localStorage.setItem(SCALE_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
    emitPrefChange();
  }, []);

  const stepUiScale = useCallback(
    (delta: number) => {
      setUiScale(uiScale + delta);
    },
    [uiScale, setUiScale]
  );

  const setTheme = useCallback((t: ThemeMode) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, t);
    } catch {
      // ignore
    }
    emitPrefChange();
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  const updateSetting = useCallback(
    <K extends keyof WorkspaceSettings>(key: K, val: WorkspaceSettings[K]) => {
      const next = { ...settings, [key]: val };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      emitPrefChange();
    },
    [settings]
  );

  const resetSettings = useCallback(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, SETTINGS_DEFAULT_JSON);
    } catch {
      // ignore
    }
    emitPrefChange();
  }, []);

  const ingestBundles = useCallback(
    async (
      bundles: BhavcopyBundleInput[],
      options: { closeModal?: boolean } = { closeModal: true }
    ): Promise<number> => {
      if (bundles.length === 0) {
        setError("No valid Bhavcopy CSV/TXT files found in the selection.");
        return 0;
      }
      setLoading(true);
      setError(null);
      setImportNotice(null);

      try {
        const parsedSessions: BhavcopySession[] = [];
        const failures: string[] = [];

        for (const bundle of bundles) {
          try {
            const parsed = parseBhavcopyBundle(bundle.files, bundle.folderLabel);
            await saveSessionToDb(parsed).catch(() => {});
            parsedSessions.push(parsed);
          } catch (err) {
            failures.push(
              `${bundle.folderLabel}: ${err instanceof Error ? err.message : "parse error"}`
            );
          }
        }

        if (parsedSessions.length === 0) {
          setError(failures[0] ?? "Failed to parse uploaded files.");
          return 0;
        }

        setSessions((prev) => {
          const map = new Map(prev.map((s) => [s.tradeDate, s]));
          for (const s of parsedSessions) map.set(s.tradeDate, s);
          return Array.from(map.values()).sort((a, b) =>
            a.tradeDate.localeCompare(b.tradeDate)
          );
        });

        const latestImported = parsedSessions.sort((a, b) =>
          a.tradeDate.localeCompare(b.tradeDate)
        )[parsedSessions.length - 1];
        setActiveDate(latestImported.tradeDate);
        setImportNotice(
          `Imported ${parsedSessions.length} ${
            parsedSessions.length === 1 ? "session" : "sessions"
          }${failures.length > 0 ? ` (${failures.length} skipped)` : ""}`
        );
        if (options.closeModal !== false) {
          setUploadOpen(false);
        }
        return parsedSessions.length;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const loadSample = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/sample-bhavcopy");
      if (!res.ok) throw new Error("Sample PR041226 endpoint unavailable.");
      const data = (await res.json()) as {
        folderName: string;
        files: RawBhavcopyFile[];
      };
      await ingestBundles([{ folderLabel: data.folderName, files: data.files }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load PR041226.");
      setLoading(false);
    }
  }, [ingestBundles]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await loadAllSessionsFromDb();
      if (cancelled) return;
      if (stored.length > 0) {
        setSessions(stored);
        setActiveDate(stored[stored.length - 1].tradeDate);
        setLoading(false);

        const needsSampleDeliveryUpgrade = stored.some(
          (s) =>
            s.tradeDate === "2026-12-04" &&
            s.folderLabel === "PR041226" &&
            s.securities.every((sec) => sec.deliveryPct == null)
        );
        if (needsSampleDeliveryUpgrade) {
          try {
            const res = await fetch("/api/sample-bhavcopy");
            if (res.ok && !cancelled) {
              const data = (await res.json()) as {
                folderName: string;
                files: RawBhavcopyFile[];
              };
              const refreshed = parseBhavcopyBundle(data.files, data.folderName);
              await saveSessionToDb(refreshed).catch(() => {});
              if (!cancelled) {
                setSessions((prev) =>
                  prev.map((s) =>
                    s.tradeDate === refreshed.tradeDate ? refreshed : s
                  )
                );
              }
            }
          } catch {
            // ignore background refresh errors
          }
        }
      } else {
        await loadSample();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSample]);

  const importFiles = useCallback(
    async (files: FileList) => {
      setLoading(true);
      setError(null);
      try {
        const bundles = await extractBundlesFromUpload(files);
        await ingestBundles(bundles);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to read files.");
        setLoading(false);
      }
    },
    [ingestBundles]
  );

  const importDrop = useCallback(
    async (dt: DataTransfer) => {
      setLoading(true);
      setError(null);
      try {
        const bundles = await extractBundlesFromDataTransfer(dt);
        await ingestBundles(bundles);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to read dropped items.");
        setLoading(false);
      }
    },
    [ingestBundles]
  );

  const fetchRange = useCallback(
    async ({
      startDate,
      endDate,
      skipWeekends,
      skipExisting,
    }: {
      startDate: string;
      endDate: string;
      skipWeekends: boolean;
      skipExisting: boolean;
    }): Promise<FetchRangeOutcome | null> => {
      setLoading(true);
      setError(null);
      setImportNotice(null);

      try {
        const res = await fetch("/api/bhavcopy/fetch-range", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            startDate,
            endDate,
            skipWeekends,
            skipDates: skipExisting ? sessions.map((s) => s.tradeDate) : [],
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          bundles?: BhavcopyBundleInput[];
          reports?: FetchDateReport[];
          summary?: Record<FetchDateStatus, number>;
        };

        if (!res.ok) {
          throw new Error(data.error ?? "Failed to fetch NSE archives.");
        }

        const bundles = data.bundles ?? [];
        const reports = data.reports ?? [];
        const summary = data.summary ?? {
          downloaded: 0,
          cached: 0,
          skipped_weekend: 0,
          skipped_holiday: 0,
          skipped_existing: 0,
          not_found: 0,
          failed: 0,
        };

        let importedCount = 0;
        if (bundles.length > 0) {
          importedCount = await ingestBundles(bundles, { closeModal: false });
        } else {
          setLoading(false);
        }

        return { importedCount, reports, summary };
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to fetch NSE range."
        );
        setLoading(false);
        return null;
      }
    },
    [ingestBundles, sessions]
  );

  const deleteDate = useCallback(
    async (tradeDate: string) => {
      await deleteSessionFromDb(tradeDate).catch(() => {});
      setSessions((prev) => {
        const next = prev.filter((s) => s.tradeDate !== tradeDate);
        if (activeDate === tradeDate) {
          setActiveDate(next[next.length - 1]?.tradeDate ?? "");
        }
        return next;
      });
    },
    [activeDate]
  );

  const clearAll = useCallback(async () => {
    await clearAllSessionsFromDb().catch(() => {});
    setSessions([]);
    setActiveDate("");
  }, []);

  const activeSession = useMemo(
    () =>
      sessions.find((s) => s.tradeDate === activeDate) ??
      sessions[sessions.length - 1] ??
      null,
    [sessions, activeDate]
  );

  const value: AppContextValue = {
    theme,
    setTheme,
    toggleTheme,
    uiScale,
    setUiScale,
    stepUiScale,
    settings,
    updateSetting,
    resetSettings,
    allIndicators,
    sessions,
    activeSession,
    activeDate,
    setActiveDate,
    loading,
    error,
    importNotice,
    uploadOpen,
    setUploadOpen,
    importFiles,
    importDrop,
    fetchRange,
    loadSample,
    deleteDate,
    clearAll,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppContext must be used inside Providers");
  return ctx;
}
