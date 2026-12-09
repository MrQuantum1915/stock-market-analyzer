"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";

const MAX_RANGE_DAYS = 1830; // ~5 years

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  todayIso: string;
  loadedDates: Set<string>;
  skipWeekends: boolean;
  skipExisting: boolean;
  disabled?: boolean;
  onChange: (startDate: string, endDate: string) => void;
}

function parseIsoParts(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3]),
  };
}

function toIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDaysIso(iso: string, delta: number): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + delta));
  return dt.toISOString().slice(0, 10);
}

function shiftCalendarIso(iso: string, monthsDelta: number): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  const dt = new Date(Date.UTC(p.y, p.m - 1 + monthsDelta, p.d));
  return dt.toISOString().slice(0, 10);
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = parseIsoParts(startIso);
  const e = parseIsoParts(endIso);
  if (!s || !e) return 0;
  const msS = Date.UTC(s.y, s.m - 1, s.d);
  const msE = Date.UTC(e.y, e.m - 1, e.d);
  return Math.floor((msE - msS) / 86_400_000) + 1;
}

function formatShortDisplay(iso: string): { main: string; weekday: string } {
  const p = parseIsoParts(iso);
  if (!p) return { main: "Select date", weekday: "" };
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const wds = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    main: `${String(p.d).padStart(2, "0")} ${MONTHS_SHORT[p.m - 1]} ${p.y}`,
    weekday: wds[dt.getUTCDay()],
  };
}

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split("-");
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function DateRangePicker({
  startDate,
  endDate,
  todayIso,
  loadedDates,
  skipWeekends,
  skipExisting,
  disabled = false,
  onChange,
}: DateRangePickerProps) {
  const todayYm = todayIso.slice(0, 7);
  const [viewYm, setViewYm] = useState<string>(() =>
    (endDate || todayIso).slice(0, 7)
  );
  // When pickingStep === "end", user has picked a start anchor and is choosing the end date
  const [pickingEndFrom, setPickingEndFrom] = useState<string | null>(null);
  const [hoverIso, setHoverIso] = useState<string | null>(null);

  const presets = useMemo(() => {
    return [
      { id: "5D", label: "5D", start: addDaysIso(todayIso, -4), end: todayIso },
      { id: "1M", label: "1M", start: shiftCalendarIso(todayIso, -1), end: todayIso },
      { id: "6M", label: "6M", start: shiftCalendarIso(todayIso, -6), end: todayIso },
      { id: "1Y", label: "1Y", start: shiftCalendarIso(todayIso, -12), end: todayIso },
      { id: "3Y", label: "3Y", start: shiftCalendarIso(todayIso, -36), end: todayIso },
      { id: "5Y", label: "5Y", start: shiftCalendarIso(todayIso, -60), end: todayIso },
    ];
  }, [todayIso]);

  const calendarCells = useMemo(() => {
    const [yStr, mStr] = viewYm.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    const firstDowSun0 = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const leadingBlanks = (firstDowSun0 + 6) % 7; // Monday = 0
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

    const cells: Array<{
      iso: string;
      day: number;
      isWeekend: boolean;
      isFuture: boolean;
      isLoaded: boolean;
    } | null> = [];

    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = toIso(y, m, d);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      cells.push({
        iso,
        day: d,
        isWeekend: dow === 0 || dow === 6,
        isFuture: iso > todayIso,
        isLoaded: loadedDates.has(iso),
      });
    }
    return {
      title: `${MONTHS_LONG[m - 1]} ${y}`,
      cells,
    };
  }, [viewYm, todayIso, loadedDates]);

  const previewRange = useMemo(() => {
    if (pickingEndFrom) {
      const target = hoverIso && hoverIso <= todayIso ? hoverIso : pickingEndFrom;
      return pickingEndFrom <= target
        ? { start: pickingEndFrom, end: target }
        : { start: target, end: pickingEndFrom };
    }
    return { start: startDate, end: endDate };
  }, [pickingEndFrom, hoverIso, todayIso, startDate, endDate]);

  const stats = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) {
      return { totalDays: 0, weekdays: 0, alreadyLoaded: 0, toFetch: 0 };
    }
    const totalDays = diffDaysInclusive(startDate, endDate);
    if (totalDays > MAX_RANGE_DAYS) {
      return { totalDays, weekdays: 0, alreadyLoaded: 0, toFetch: 0 };
    }
    const s = parseIsoParts(startDate);
    if (!s) return { totalDays: 0, weekdays: 0, alreadyLoaded: 0, toFetch: 0 };
    let weekdays = 0;
    let alreadyLoaded = 0;
    let toFetch = 0;
    let curMs = Date.UTC(s.y, s.m - 1, s.d);
    for (let i = 0; i < totalDays; i++) {
      const dt = new Date(curMs);
      const iso = dt.toISOString().slice(0, 10);
      curMs += 86_400_000;
      if (iso > todayIso) continue;
      const dow = dt.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      if (!isWeekend) weekdays++;
      const isLoaded = loadedDates.has(iso);
      if (isLoaded) alreadyLoaded++;
      if (!(skipWeekends && isWeekend) && !(skipExisting && isLoaded)) {
        toFetch++;
      }
    }
    return { totalDays, weekdays, alreadyLoaded, toFetch };
  }, [startDate, endDate, todayIso, loadedDates, skipWeekends, skipExisting]);

  const handleDayClick = (iso: string) => {
    if (disabled || iso > todayIso) return;
    if (!pickingEndFrom) {
      setPickingEndFrom(iso);
      setHoverIso(iso);
    } else {
      const nextStart = pickingEndFrom <= iso ? pickingEndFrom : iso;
      const nextEnd = pickingEndFrom <= iso ? iso : pickingEndFrom;
      setPickingEndFrom(null);
      setHoverIso(null);
      onChange(nextStart, nextEnd);
    }
  };

  const applyPreset = (start: string, end: string) => {
    if (disabled) return;
    setPickingEndFrom(null);
    setHoverIso(null);
    setViewYm(end.slice(0, 7));
    onChange(start, end);
  };

  const startDisp = formatShortDisplay(previewRange.start);
  const endDisp = formatShortDisplay(previewRange.end);
  const canGoNextMonth = viewYm < todayYm;
  const canGoNextYear = shiftMonth(viewYm, 12) <= todayYm;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Presets Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[0.6875rem] font-medium text-[var(--text-muted)]">
          {pickingEndFrom
            ? "Select end date on calendar"
            : "Click a day or choose a quick range"}
        </span>
        <div className="flex items-center gap-1">
          {presets.map((p) => {
            const active =
              !pickingEndFrom && startDate === p.start && endDate === p.end;
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                onClick={() => applyPreset(p.start, p.end)}
                className={`rounded border px-2 py-0.5 font-mono text-[0.6875rem] font-medium transition-colors disabled:opacity-50 ${
                  active
                    ? "border-transparent bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Start / End Readout */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setPickingEndFrom(null);
            if (startDate) setViewYm(startDate.slice(0, 7));
          }}
          className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left transition-colors ${
            !pickingEndFrom
              ? "border-[var(--border-strong)] bg-[var(--bg-surface)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
          }`}
        >
          <div>
            <div className="text-[0.625rem] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              From
            </div>
            <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
              {startDisp.main}
            </div>
          </div>
          <span className="font-mono text-[0.6875rem] text-[var(--text-muted)]">
            {startDisp.weekday}
          </span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (endDate) setViewYm(endDate.slice(0, 7));
            if (!pickingEndFrom && startDate) {
              setPickingEndFrom(startDate);
            }
          }}
          className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-left transition-colors ${
            pickingEndFrom
              ? "border-[var(--accent)] bg-[var(--bg-surface)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
          }`}
        >
          <div>
            <div className="text-[0.625rem] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              To
            </div>
            <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
              {endDisp.main}
            </div>
          </div>
          <span className="font-mono text-[0.6875rem] text-[var(--text-muted)]">
            {endDisp.weekday}
          </span>
        </button>
      </div>

      {/* Interactive Month Calendar */}
      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => setViewYm((ym) => shiftMonth(ym, -12))}
              aria-label="Previous year"
              title="Previous year"
              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setViewYm((ym) => shiftMonth(ym, -1))}
              aria-label="Previous month"
              title="Previous month"
              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="text-xs font-semibold text-[var(--text-primary)]">
            {calendarCells.title}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled || !canGoNextMonth}
              onClick={() => setViewYm((ym) => shiftMonth(ym, 1))}
              aria-label="Next month"
              title="Next month"
              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={disabled || !canGoNextYear}
              onClick={() => setViewYm((ym) => shiftMonth(ym, 12))}
              aria-label="Next year"
              title="Next year"
              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-30"
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-0.5 text-center">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="py-1 font-mono text-[0.625rem] font-medium uppercase text-[var(--text-muted)]"
            >
              {wd}
            </div>
          ))}

          {calendarCells.cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`blank-${idx}`} className="h-7" />;
            }
            const isStart = cell.iso === previewRange.start;
            const isEnd = cell.iso === previewRange.end;
            const isEndpoint = isStart || isEnd;
            const inRange =
              Boolean(previewRange.start && previewRange.end) &&
              cell.iso > previewRange.start &&
              cell.iso < previewRange.end;

            return (
              <button
                key={cell.iso}
                type="button"
                disabled={disabled || cell.isFuture}
                onClick={() => handleDayClick(cell.iso)}
                onMouseEnter={() => {
                  if (pickingEndFrom && !cell.isFuture) setHoverIso(cell.iso);
                }}
                title={
                  cell.isLoaded
                    ? `${cell.iso} (already loaded)`
                    : cell.isWeekend
                      ? `${cell.iso} (weekend)`
                      : cell.iso
                }
                className={`relative flex h-7 flex-col items-center justify-center rounded font-mono text-[0.75rem] tabular-nums transition-colors ${
                  cell.isFuture
                    ? "opacity-25"
                    : isEndpoint
                      ? "bg-[var(--sel-bg)] font-semibold text-[var(--sel-fg)]"
                      : inRange
                        ? "bg-[var(--accent-bg)] text-[var(--text-primary)]"
                        : cell.isWeekend
                          ? "text-[var(--text-muted)] opacity-65 hover:bg-[var(--bg-hover)]"
                          : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                }`}
              >
                <span>{cell.day}</span>
                {cell.isLoaded && (
                  <span
                    className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                      isEndpoint ? "bg-[var(--sel-fg)]" : "bg-[var(--bull)]"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Legend & Live Range Summary */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[0.6875rem]">
          <div className="flex items-center gap-3 text-[var(--text-muted)]">
            <span className="flex items-center gap-1">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--bull)]" />
              <span>Loaded</span>
            </span>
            {stats.totalDays > 0 && (
              <span className="font-mono">
                {stats.totalDays}d · {stats.weekdays} weekdays
              </span>
            )}
          </div>

          {stats.totalDays > MAX_RANGE_DAYS ? (
            <span className="font-medium text-[var(--bear)]">
              Max 5 years (~1830d) per fetch ({stats.totalDays}d selected)
            </span>
          ) : (
            <span className="font-mono text-[var(--text-secondary)]">
              {stats.toFetch.toLocaleString("en-IN")}{" "}
              {stats.toFetch === 1 ? "day" : "days"} queued
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
