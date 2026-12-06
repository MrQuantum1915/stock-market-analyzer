"use client";

import Link from "next/link";
import { ArrowRight, CandlestickChart, FolderUp } from "lucide-react";
import { SUITE_TOOLS } from "@/lib/tools-registry";
import { fmtCr, fmtPct, fmtPrice } from "@/lib/format";
import { useAppContext } from "@/components/Providers";
import { SuiteHeader } from "@/components/SuiteHeader";

export default function SuiteHomePage() {
  const { activeSession, sessions, setUploadOpen } = useAppContext();

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <SuiteHeader />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8">
        {/* Compact Workspace Status */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              NSE Equity Workbench
            </h1>
            <p className="mt-0.5 text-[0.8125rem] text-[var(--text-secondary)]">
              Modular browser tools for daily NSE market reports, technical charting, and session screening.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
            >
              <FolderUp className="h-4 w-4 text-[var(--text-secondary)]" />
              <span>Import PR Data</span>
            </button>
            <Link
              href="/tools/bhavcopy"
              className="flex items-center gap-1.5 rounded-md bg-[var(--text-primary)] px-3 py-2 text-xs font-medium text-[var(--bg-surface)] hover:opacity-90"
            >
              <span>Open Analyser</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {/* Active Session Snapshot (only if loaded) */}
        {activeSession && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryTile
              label="Active Session"
              value={activeSession.displayDate}
              sub={`${sessions.length} ${sessions.length === 1 ? "day" : "days"} in storage`}
            />
            <SummaryTile
              label="Nifty 50"
              value={
                activeSession.summary.nifty50Close !== null
                  ? fmtPrice(activeSession.summary.nifty50Close)
                  : "—"
              }
              sub={
                activeSession.summary.nifty50ChgPct !== null
                  ? fmtPct(activeSession.summary.nifty50ChgPct)
                  : undefined
              }
              subTone={
                (activeSession.summary.nifty50ChgPct ?? 0) >= 0 ? "bull" : "bear"
              }
            />
            <SummaryTile
              label="Market Breadth"
              value={`${activeSession.summary.advances} / ${activeSession.summary.declines}`}
              sub="Advances / Declines"
            />
            <SummaryTile
              label="Cash Turnover"
              value={`₹${fmtCr(activeSession.summary.totalTurnoverCr)}`}
              sub={`${activeSession.summary.totalSecurities.toLocaleString("en-IN")} instruments`}
            />
          </section>
        )}

        {/* Tool Directory */}
        <section className="flex flex-col gap-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Tools
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {SUITE_TOOLS.map((tool) => {
              const Icon = CandlestickChart;

              return (
                <Link
                  key={tool.id}
                  href={tool.href}
                  className="group flex flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                        {tool.category}
                      </span>
                    </div>

                    <h2 className="mt-3 text-[0.9375rem] font-semibold text-[var(--text-primary)]">
                      {tool.name}
                    </h2>
                    <p className="mt-1 text-[0.8125rem] leading-relaxed text-[var(--text-secondary)]">
                      {tool.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-1 text-[0.8125rem] font-medium text-[var(--accent)]">
                    <span>Launch</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  sub,
  subTone,
}: {
  label: string;
  value: string;
  sub?: string;
  subTone?: "bull" | "bear";
}) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
      <div className="text-xs text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
        {value}
      </div>
      {sub && (
        <div
          className={`mt-0.5 font-mono text-xs tabular-nums ${
            subTone === "bull"
              ? "text-[var(--bull)]"
              : subTone === "bear"
                ? "text-[var(--bear)]"
                : "text-[var(--text-muted)]"
          }`}
        >
          {sub}
        </div>
      )}
    </div>
  );
}
