"use client";

import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  createContext,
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
import {
  areIndicatorParamsModified,
  BUILTIN_INDICATORS,
  getNextOverlaySequenceParams,
  resolveIndicatorParams,
} from "@/lib/indicators/registry";
import type {
  IndicatorDefinition,
  IndicatorParamValues,
  OverlayInstance,
} from "@/lib/indicators/types";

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
  cancelled?: boolean;
  abortedReason?: string;
}

export interface FetchProgress {
  active: boolean;
  completed: number;
  total: number;
  currentDate: string;
  importedCount: number;
  downloaded: number;
  cached: number;
  notFound: number;
  failed: number;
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
  indicatorParamsMap: Record<string, IndicatorParamValues>;
  getIndicatorParams: (indicatorId: string) => IndicatorParamValues;
  setIndicatorParams: (indicatorId: string, next: IndicatorParamValues) => void;
  resetIndicatorParams: (indicatorId?: string) => void;
  overlayInstances: OverlayInstance[];
  addOverlayInstance: (indicatorId: string) => string | null;
  toggleSingleOverlay: (indicatorId: string) => void;
  removeOverlayInstance: (instanceId: string) => void;
  updateOverlayInstanceParams: (
    instanceId: string,
    next: IndicatorParamValues
  ) => void;
  resetOverlayInstanceParams: (instanceId: string) => void;
  clearOverlayInstances: () => void;
  resetOverlayDefaults: () => void;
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
  fetchProgress: FetchProgress | null;
  cancelFetchRange: () => void;
  loadSample: () => Promise<void>;
  deleteDate: (tradeDate: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_STORAGE_KEY = "mb-theme";
const SCALE_STORAGE_KEY = "mb-ui-scale";
const SETTINGS_STORAGE_KEY = "mb-bhavcopy-settings";
const SETTINGS_DEFAULT_JSON = JSON.stringify(DEFAULT_SETTINGS);
const INDICATOR_PARAMS_STORAGE_KEY = "mb-indicator-params-v1";
const INDICATOR_PARAMS_EMPTY_JSON = "{}";
const OVERLAY_INSTANCES_STORAGE_KEY = "mb-overlay-instances-v1";
const DEFAULT_OVERLAY_INSTANCES: OverlayInstance[] = BUILTIN_INDICATORS.filter(
  (ind) => ind.placement === "overlay" && ind.defaultEnabled
).map((ind) => ({
  instanceId: ind.allowMultiple ? `${ind.id}-1` : ind.id,
  indicatorId: ind.id,
  params: resolveIndicatorParams(ind),
  colorIndex: 0,
}));
const DEFAULT_OVERLAY_INSTANCES_JSON = JSON.stringify(DEFAULT_OVERLAY_INSTANCES);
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
      e.key === SCALE_STORAGE_KEY ||
      e.key === INDICATOR_PARAMS_STORAGE_KEY ||
      e.key === OVERLAY_INSTANCES_STORAGE_KEY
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

function getIndicatorParamsSnapshot(): string {
  try {
    return (
      localStorage.getItem(INDICATOR_PARAMS_STORAGE_KEY) ??
      INDICATOR_PARAMS_EMPTY_JSON
    );
  } catch {
    return INDICATOR_PARAMS_EMPTY_JSON;
  }
}

function getOverlayInstancesSnapshot(): string {
  try {
    return (
      localStorage.getItem(OVERLAY_INSTANCES_STORAGE_KEY) ??
      DEFAULT_OVERLAY_INSTANCES_JSON
    );
  } catch {
    return DEFAULT_OVERLAY_INSTANCES_JSON;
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

  const indicatorParamsJson = useSyncExternalStore<string>(
    subscribePref,
    getIndicatorParamsSnapshot,
    () => INDICATOR_PARAMS_EMPTY_JSON
  );
  const rawIndicatorParams = useMemo<Record<string, IndicatorParamValues>>(() => {
    try {
      const parsed = JSON.parse(indicatorParamsJson);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }, [indicatorParamsJson]);

  const overlayInstancesJson = useSyncExternalStore<string>(
    subscribePref,
    getOverlayInstancesSnapshot,
    () => DEFAULT_OVERLAY_INSTANCES_JSON
  );

  const allIndicators = BUILTIN_INDICATORS;

  const indicatorParamsMap = useMemo<Record<string, IndicatorParamValues>>(() => {
    const out: Record<string, IndicatorParamValues> = {};
    for (const ind of allIndicators) {
      out[ind.id] = resolveIndicatorParams(ind, rawIndicatorParams[ind.id]);
    }
    return out;
  }, [allIndicators, rawIndicatorParams]);

  const overlayInstances = useMemo<OverlayInstance[]>(() => {
    try {
      const parsed = JSON.parse(overlayInstancesJson);
      if (!Array.isArray(parsed)) return DEFAULT_OVERLAY_INSTANCES;
      const valid: OverlayInstance[] = [];
      const seenIds = new Set<string>();
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const ind = allIndicators.find(
          (i) => i.id === item.indicatorId && i.placement === "overlay"
        );
        if (!ind) continue;
        const instanceId =
          typeof item.instanceId === "string" && item.instanceId
            ? item.instanceId
            : ind.id;
        if (seenIds.has(instanceId)) continue;
        seenIds.add(instanceId);
        valid.push({
          instanceId,
          indicatorId: ind.id,
          params: resolveIndicatorParams(
            ind,
            item.params && typeof item.params === "object"
              ? item.params
              : rawIndicatorParams[ind.id]
          ),
          colorIndex:
            typeof item.colorIndex === "number" && Number.isFinite(item.colorIndex)
              ? item.colorIndex
              : 0,
        });
      }
      return valid;
    } catch {
      return DEFAULT_OVERLAY_INSTANCES;
    }
  }, [overlayInstancesJson, allIndicators, rawIndicatorParams]);

  const persistOverlayInstances = useCallback((next: OverlayInstance[]) => {
    try {
      localStorage.setItem(OVERLAY_INSTANCES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    emitPrefChange();
  }, []);

  const getIndicatorParams = useCallback(
    (indicatorId: string): IndicatorParamValues => {
      return indicatorParamsMap[indicatorId] ?? {};
    },
    [indicatorParamsMap]
  );

  const setIndicatorParams = useCallback(
    (indicatorId: string, next: IndicatorParamValues) => {
      const ind = allIndicators.find((item) => item.id === indicatorId);
      if (!ind || !ind.params || ind.params.length === 0) return;
      const resolved = resolveIndicatorParams(ind, next);
      const updated = { ...rawIndicatorParams };
      if (areIndicatorParamsModified(ind, resolved)) {
        updated[indicatorId] = resolved;
      } else {
        delete updated[indicatorId];
      }
      try {
        localStorage.setItem(
          INDICATOR_PARAMS_STORAGE_KEY,
          JSON.stringify(updated)
        );
      } catch {
        // ignore
      }
      emitPrefChange();
    },
    [allIndicators, rawIndicatorParams]
  );

  const resetIndicatorParams = useCallback(
    (indicatorId?: string) => {
      let updated: Record<string, IndicatorParamValues> = {};
      if (indicatorId) {
        updated = { ...rawIndicatorParams };
        delete updated[indicatorId];
      }
      try {
        localStorage.setItem(
          INDICATOR_PARAMS_STORAGE_KEY,
          JSON.stringify(updated)
        );
      } catch {
        // ignore
      }
      emitPrefChange();
    },
    [rawIndicatorParams]
  );

  const addOverlayInstance = useCallback(
    (indicatorId: string): string | null => {
      const ind = allIndicators.find(
        (item) => item.id === indicatorId && item.placement === "overlay"
      );
      if (!ind) return null;

      const existing = overlayInstances.filter(
        (inst) => inst.indicatorId === indicatorId
      );
      if (!ind.allowMultiple) {
        if (existing.length > 0) return existing[0].instanceId;
        const nextInst: OverlayInstance = {
          instanceId: ind.id,
          indicatorId: ind.id,
          params: resolveIndicatorParams(ind, rawIndicatorParams[ind.id]),
          colorIndex: 0,
        };
        persistOverlayInstances([...overlayInstances, nextInst]);
        return nextInst.instanceId;
      }

      const maxCount = ind.maxInstances ?? 4;
      if (existing.length >= maxCount) return null;

      const usedColors = new Set(existing.map((e) => e.colorIndex));
      let colorIndex = 0;
      while (usedColors.has(colorIndex)) colorIndex++;

      const chosenParams = getNextOverlaySequenceParams(
        ind,
        existing.map((e) => e.params)
      );

      const usedIds = new Set(overlayInstances.map((o) => o.instanceId));
      let suffix = 1;
      while (usedIds.has(`${ind.id}-${suffix}`)) suffix++;
      const instanceId = `${ind.id}-${suffix}`;

      persistOverlayInstances([
        ...overlayInstances,
        {
          instanceId,
          indicatorId: ind.id,
          params: chosenParams,
          colorIndex,
        },
      ]);
      return instanceId;
    },
    [allIndicators, overlayInstances, rawIndicatorParams, persistOverlayInstances]
  );

  const toggleSingleOverlay = useCallback(
    (indicatorId: string) => {
      const ind = allIndicators.find(
        (item) => item.id === indicatorId && item.placement === "overlay"
      );
      if (!ind) return;
      const hasAny = overlayInstances.some(
        (inst) => inst.indicatorId === indicatorId
      );
      if (hasAny) {
        persistOverlayInstances(
          overlayInstances.filter((inst) => inst.indicatorId !== indicatorId)
        );
      } else {
        addOverlayInstance(indicatorId);
      }
    },
    [allIndicators, overlayInstances, persistOverlayInstances, addOverlayInstance]
  );

  const removeOverlayInstance = useCallback(
    (instanceId: string) => {
      persistOverlayInstances(
        overlayInstances.filter((inst) => inst.instanceId !== instanceId)
      );
    },
    [overlayInstances, persistOverlayInstances]
  );

  const updateOverlayInstanceParams = useCallback(
    (instanceId: string, next: IndicatorParamValues) => {
      const target = overlayInstances.find(
        (inst) => inst.instanceId === instanceId
      );
      if (!target) return;
      const ind = allIndicators.find((item) => item.id === target.indicatorId);
      if (!ind) return;
      const resolved = resolveIndicatorParams(ind, next);
      persistOverlayInstances(
        overlayInstances.map((inst) =>
          inst.instanceId === instanceId ? { ...inst, params: resolved } : inst
        )
      );
      if (!ind.allowMultiple) {
        setIndicatorParams(ind.id, resolved);
      }
    },
    [overlayInstances, allIndicators, persistOverlayInstances, setIndicatorParams]
  );

  const resetOverlayInstanceParams = useCallback(
    (instanceId: string) => {
      const target = overlayInstances.find(
        (inst) => inst.instanceId === instanceId
      );
      if (!target) return;
      const ind = allIndicators.find((item) => item.id === target.indicatorId);
      if (!ind) return;
      const defaults = resolveIndicatorParams(ind);
      persistOverlayInstances(
        overlayInstances.map((inst) =>
          inst.instanceId === instanceId ? { ...inst, params: defaults } : inst
        )
      );
      if (!ind.allowMultiple) {
        resetIndicatorParams(ind.id);
      }
    },
    [
      overlayInstances,
      allIndicators,
      persistOverlayInstances,
      resetIndicatorParams,
    ]
  );

  const clearOverlayInstances = useCallback(() => {
    persistOverlayInstances([]);
  }, [persistOverlayInstances]);

  const resetOverlayDefaults = useCallback(() => {
    persistOverlayInstances(DEFAULT_OVERLAY_INSTANCES);
  }, [persistOverlayInstances]);

  const [sessions, setSessions] = useState<BhavcopySession[]>([]);
  const [activeDate, setActiveDate] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState<boolean>(false);
  const [fetchProgress, setFetchProgress] = useState<FetchProgress | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchCancelledRef = useRef<boolean>(false);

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

  const cancelFetchRange = useCallback(() => {
    fetchCancelledRef.current = true;
    fetchAbortRef.current?.abort();
  }, []);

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
      fetchCancelledRef.current = false;

      const summary: Record<FetchDateStatus, number> = {
        downloaded: 0,
        cached: 0,
        skipped_weekend: 0,
        skipped_holiday: 0,
        skipped_existing: 0,
        not_found: 0,
        failed: 0,
      };
      const reports: FetchDateReport[] = [];

      const flushBatchToState = (batch: BhavcopySession[]) => {
        if (batch.length === 0) return;
        setSessions((prev) => {
          const map = new Map(prev.map((s) => [s.tradeDate, s]));
          for (const s of batch) map.set(s.tradeDate, s);
          return Array.from(map.values()).sort((a, b) =>
            a.tradeDate.localeCompare(b.tradeDate)
          );
        });
      };

      try {
        const [sy, sm, sd] = startDate.split("-").map(Number);
        const [ey, em, ed] = endDate.split("-").map(Number);
        const startMs = Date.UTC(sy, sm - 1, sd);
        const endMs = Date.UTC(ey, em - 1, ed);
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
          throw new Error("Start date must be on or before end date.");
        }
        const totalDays = Math.floor((endMs - startMs) / 86_400_000) + 1;
        if (totalDays > 1830) {
          throw new Error("Range exceeds 5 years (~1830 days) per run.");
        }

        const todayIst = new Date(
          Date.now() + (5 * 60 + 30) * 60 * 1000
        )
          .toISOString()
          .slice(0, 10);
        const existingSet = new Set(
          skipExisting ? sessions.map((s) => s.tradeDate) : []
        );

        const preFiltered: string[] = [];
        for (let i = 0; i < totalDays; i++) {
          const dt = new Date(startMs + i * 86_400_000);
          const iso = dt.toISOString().slice(0, 10);
          if (iso > todayIst) continue;
          const [yyyy, mm, dd] = iso.split("-");
          const prName = `PR${dd}${mm}${yyyy.slice(2)}.zip`;

          if (existingSet.has(iso)) {
            summary.skipped_existing += 1;
            reports.push({
              tradeDate: iso,
              filename: prName,
              status: "skipped_existing",
              message: "Already loaded in workspace",
            });
            continue;
          }
          const dow = dt.getUTCDay();
          if (skipWeekends && (dow === 0 || dow === 6)) {
            summary.skipped_weekend += 1;
            reports.push({
              tradeDate: iso,
              filename: prName,
              status: "skipped_weekend",
              message: "Weekend",
            });
            continue;
          }
          preFiltered.push(iso);
        }

        // Best-effort holiday check once upfront for the entire run
        let holidaySet = new Set<string>();
        if (preFiltered.length > 1) {
          try {
            const hCtrl = new AbortController();
            const hTimer = setTimeout(() => hCtrl.abort(), 3500);
            const hRes = await fetch("/api/bhavcopy/holidays", {
              signal: hCtrl.signal,
            }).finally(() => clearTimeout(hTimer));
            if (hRes.ok) {
              const hData = (await hRes.json()) as { holidays?: string[] };
              if (Array.isArray(hData.holidays)) {
                holidaySet = new Set(hData.holidays);
              }
            }
          } catch {
            // Optional optimization; ignore failures
          }
        }

        const queueDates: string[] = [];
        for (const iso of preFiltered) {
          if (holidaySet.has(iso)) {
            const [yyyy, mm, dd] = iso.split("-");
            summary.skipped_holiday += 1;
            reports.push({
              tradeDate: iso,
              filename: `PR${dd}${mm}${yyyy.slice(2)}.zip`,
              status: "skipped_holiday",
              message: "NSE trading holiday",
            });
          } else {
            queueDates.push(iso);
          }
        }

        // Fetch newest dates first so the latest market sessions load immediately
        queueDates.reverse();

        let importedCount = 0;
        let latestImportedDate = "";
        let pendingBatch: BhavcopySession[] = [];
        let consecutiveErrors = 0;
        let abortedReason = "";

        setFetchProgress({
          active: true,
          completed: 0,
          total: queueDates.length,
          currentDate: queueDates[0] ?? "",
          importedCount: 0,
          downloaded: 0,
          cached: 0,
          notFound: 0,
          failed: 0,
        });

        const flushEvery = queueDates.length <= 20 ? 1 : 5;

        for (let idx = 0; idx < queueDates.length; idx++) {
          if (fetchCancelledRef.current) break;

          const iso = queueDates[idx];
          setFetchProgress({
            active: true,
            completed: idx,
            total: queueDates.length,
            currentDate: iso,
            importedCount,
            downloaded: summary.downloaded,
            cached: summary.cached,
            notFound: summary.not_found,
            failed: summary.failed,
          });

          let chunkData: {
            bundles?: BhavcopyBundleInput[];
            reports?: FetchDateReport[];
            error?: string;
          } | null = null;
          let chunkErrMsg = "";

          for (let attempt = 0; attempt < 2; attempt++) {
            if (fetchCancelledRef.current) break;
            const ctrl = new AbortController();
            fetchAbortRef.current = ctrl;
            try {
              const res = await fetch("/api/bhavcopy/fetch-range", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: ctrl.signal,
                body: JSON.stringify({
                  startDate: iso,
                  endDate: iso,
                  skipWeekends: false,
                  skipHolidayCheck: true,
                  skipDates: [],
                }),
              });
              const payload = (await res.json().catch(() => ({}))) as {
                bundles?: BhavcopyBundleInput[];
                reports?: FetchDateReport[];
                error?: string;
              };
              if (!res.ok) {
                chunkErrMsg =
                  payload.error ?? `HTTP ${res.status} fetching ${iso}`;
                if (
                  (res.status === 429 || res.status >= 500) &&
                  attempt === 0
                ) {
                  await new Promise((r) => setTimeout(r, 1200));
                  continue;
                }
                chunkData = null;
                break;
              }
              chunkData = payload;
              break;
            } catch (err) {
              if (fetchCancelledRef.current) break;
              chunkErrMsg =
                err instanceof Error ? err.message : "Network error";
              if (attempt === 0) {
                await new Promise((r) => setTimeout(r, 1200));
                continue;
              }
            } finally {
              if (fetchAbortRef.current === ctrl) fetchAbortRef.current = null;
            }
          }

          if (fetchCancelledRef.current) break;

          let wasCachedHit = false;
          if (chunkData) {
            const chunkBundles = chunkData.bundles ?? [];
            const chunkReports = chunkData.reports ?? [];

            for (const r of chunkReports) {
              summary[r.status] += 1;
              reports.push(r);
              if (r.status === "cached") wasCachedHit = true;
              if (
                r.status === "downloaded" ||
                r.status === "cached" ||
                r.status === "not_found" ||
                r.status === "skipped_holiday"
              ) {
                consecutiveErrors = 0;
              } else if (r.status === "failed") {
                consecutiveErrors += 1;
              }
            }

            for (const bundle of chunkBundles) {
              try {
                const parsed = parseBhavcopyBundle(
                  bundle.files,
                  bundle.folderLabel
                );
                await saveSessionToDb(parsed).catch(() => {});
                pendingBatch.push(parsed);
                importedCount += 1;
                if (
                  !latestImportedDate ||
                  parsed.tradeDate > latestImportedDate
                ) {
                  latestImportedDate = parsed.tradeDate;
                }
              } catch (parseErr) {
                summary.failed += 1;
                reports.push({
                  tradeDate: iso,
                  filename: bundle.folderLabel,
                  status: "failed",
                  message:
                    parseErr instanceof Error
                      ? parseErr.message
                      : "Parse error",
                });
              }
            }

            if (pendingBatch.length >= flushEvery) {
              flushBatchToState(pendingBatch);
              pendingBatch = [];
            }
          } else {
            const [yyyy, mm, dd] = iso.split("-");
            summary.failed += 1;
            consecutiveErrors += 1;
            reports.push({
              tradeDate: iso,
              filename: `PR${dd}${mm}${yyyy.slice(2)}.zip`,
              status: "failed",
              message: chunkErrMsg || "Request failed",
            });
          }

          if (consecutiveErrors >= 5) {
            abortedReason =
              "Stopped early after 5 consecutive errors (NSE rate limit or network issue). Progress so far has been saved.";
            break;
          }

          if (idx < queueDates.length - 1 && !wasCachedHit) {
            await new Promise((r) => setTimeout(r, 180));
          }
        }

        if (pendingBatch.length > 0) {
          flushBatchToState(pendingBatch);
          pendingBatch = [];
        }
        if (latestImportedDate) {
          setActiveDate(latestImportedDate);
        }

        const cancelled = fetchCancelledRef.current;
        if (importedCount > 0) {
          setImportNotice(
            `Imported ${importedCount} ${
              importedCount === 1 ? "session" : "sessions"
            }${cancelled ? " (stopped)" : ""}`
          );
        }
        if (abortedReason) {
          setError(abortedReason);
        }

        reports.sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
        return {
          importedCount,
          reports,
          summary,
          cancelled,
          abortedReason: abortedReason || undefined,
        };
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to fetch NSE range."
        );
        return null;
      } finally {
        fetchAbortRef.current = null;
        setFetchProgress(null);
        setLoading(false);
      }
    },
    [sessions]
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
    indicatorParamsMap,
    getIndicatorParams,
    setIndicatorParams,
    resetIndicatorParams,
    overlayInstances,
    addOverlayInstance,
    toggleSingleOverlay,
    removeOverlayInstance,
    updateOverlayInstanceParams,
    resetOverlayInstanceParams,
    clearOverlayInstances,
    resetOverlayDefaults,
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
    fetchProgress,
    cancelFetchRange,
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
