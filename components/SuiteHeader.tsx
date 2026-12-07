"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Moon,
  Plus,
  Sun,
  Upload,
} from "lucide-react";
import { useAppContext } from "./Providers";
import { SelectMenu } from "./SelectMenu";
import { UploadModal } from "./UploadModal";

const NAV_ITEMS = [
  { href: "/", label: "Tools" },
  { href: "/tools/bhavcopy", label: "Bhavcopy Analyser" },
];

export function SuiteHeader({
  rightSlot,
}: {
  rightSlot?: React.ReactNode;
}) {
  const pathname = usePathname();
  const {
    theme,
    toggleTheme,
    uiScale,
    setUiScale,
    stepUiScale,
    sessions,
    activeSession,
    setActiveDate,
    setUploadOpen,
  } = useAppContext();

  const pct = Math.round(uiScale * 100);
  const activeIdx = activeSession
    ? sessions.findIndex((s) => s.tradeDate === activeSession.tradeDate)
    : -1;

  return (
    <>
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4">
        <div className="flex items-center gap-5">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)]"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded bg-[var(--text-primary)] font-mono text-[0.6875rem] font-bold text-[var(--bg-surface)]">
              MB
            </span>
            <span>MarketBench</span>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-2.5 py-1 text-[0.8125rem] font-medium transition-colors ${
                    active
                      ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {rightSlot}

          {sessions.length > 0 && (
            <div className="flex items-center gap-1">
              {sessions.length > 1 && (
                <button
                  type="button"
                  disabled={activeIdx <= 0}
                  onClick={() => {
                    if (activeIdx > 0) setActiveDate(sessions[activeIdx - 1].tradeDate);
                  }}
                  title="Previous loaded session"
                  aria-label="Previous loaded session"
                  className="flex h-8 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              )}
              <SelectMenu
                value={activeSession?.tradeDate ?? ""}
                onChange={setActiveDate}
                ariaLabel="Active trading session"
                align="right"
                options={sessions.map((s) => ({
                  value: s.tradeDate,
                  label: s.displayDate,
                  badge: s.folderLabel,
                }))}
              />
              {sessions.length > 1 && (
                <button
                  type="button"
                  disabled={activeIdx < 0 || activeIdx >= sessions.length - 1}
                  onClick={() => {
                    if (activeIdx >= 0 && activeIdx < sessions.length - 1) {
                      setActiveDate(sessions[activeIdx + 1].tradeDate);
                    }
                  }}
                  title="Next loaded session"
                  aria-label="Next loaded session"
                  className="flex h-8 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span className="hidden md:inline">Import</span>
          </button>

          {/* UI Scale Adjuster */}
          <div
            className="flex h-8 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            title="UI Scale (click % to reset to Medium 100%)"
          >
            <button
              type="button"
              onClick={() => stepUiScale(-0.05)}
              disabled={uiScale <= 0.85}
              aria-label="Decrease UI scale"
              className="flex h-full w-7 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setUiScale(1)}
              className="flex h-full min-w-[3.1rem] items-center justify-center border-x border-[var(--border-subtle)] px-1.5 font-mono text-xs tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              {pct}%
            </button>
            <button
              type="button"
              onClick={() => stepUiScale(0.05)}
              disabled={uiScale >= 1.3}
              aria-label="Increase UI scale"
              className="flex h-full w-7 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>
      <UploadModal />
    </>
  );
}
