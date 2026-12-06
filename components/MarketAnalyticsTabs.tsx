"use client";

import { useMemo, useState } from "react";
import type { BhavcopySession, SecurityRecord } from "@/lib/bhavcopy/types";
import { fmtCompactQty, fmtCr, fmtPct, fmtPrice } from "@/lib/format";

export type AnalyticsSection = "movers" | "extremes" | "filings";

interface MarketAnalyticsViewProps {
  session: BhavcopySession;
  section: AnalyticsSection;
  onSelectSecurity: (rec: SecurityRecord) => void;
}

export function MarketAnalyticsView({
  session,
  section,
  onSelectSecurity,
}: MarketAnalyticsViewProps) {
  const [glGroup, setGlGroup] = useState<"Nifty 50" | "Nifty Next 50" | "Other">(
    "Nifty 50"
  );
  const [extremesTab, setExtremesTab] = useState<
    "hl" | "bands" | "etf" | "sme" | "bonds"
  >("hl");
  const [filingFilter, setFilingFilter] = useState("");

  const findAndSelect = (symbolOrName: string) => {
    const key = symbolOrName.trim().toUpperCase();
    const bySym = session.securities.find((s) => s.symbol.toUpperCase() === key);
    if (bySym) {
      onSelectSecurity(bySym);
      return;
    }
    const byName = session.securities.find(
      (s) => s.security.trim().toUpperCase() === key
    );
    if (byName) onSelectSecurity(byName);
  };

  const gainers = useMemo(
    () =>
      session.gainersLosers.filter(
        (r) => r.group === glGroup && r.type === "G"
      ),
    [session.gainersLosers, glGroup]
  );

  const losers = useMemo(
    () =>
      session.gainersLosers.filter(
        (r) => r.group === glGroup && r.type === "L"
      ),
    [session.gainersLosers, glGroup]
  );

  const advPct =
    session.summary.totalEquities > 0
      ? (session.summary.advances / session.summary.totalEquities) * 100
      : 50;

  const filteredAnnouncements = useMemo(() => {
    const q = filingFilter.trim().toLowerCase();
    if (!q) return session.announcements.slice(0, 100);
    return session.announcements
      .filter(
        (a) =>
          a.symbol.toLowerCase().includes(q) ||
          a.company.toLowerCase().includes(q) ||
          a.subject.toLowerCase().includes(q) ||
          a.details.toLowerCase().includes(q)
      )
      .slice(0, 100);
  }, [session.announcements, filingFilter]);

  if (section === "movers") {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] p-3 gap-3">
        {/* Compact Breadth Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
          <div className="flex items-center gap-1.5">
            {(["Nifty 50", "Nifty Next 50", "Other"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGlGroup(g)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  glGroup === g
                    ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-[var(--bull)]">
              Adv {session.summary.advances.toLocaleString("en-IN")}
            </span>
            <div className="flex h-1.5 w-28 overflow-hidden rounded bg-[var(--bg-muted)]">
              <div className="bg-[var(--bull)]" style={{ width: `${advPct}%` }} />
              <div
                className="bg-[var(--bear)]"
                style={{ width: `${100 - advPct}%` }}
              />
            </div>
            <span className="text-[var(--bear)]">
              Dec {session.summary.declines.toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {/* Three independent scrolling panels locked inside viewport */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--bull)]">
              Gainers · {glGroup} ({gainers.length})
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
              {gainers.slice(0, 60).map((r, i) => (
                <button
                  key={`g-${i}`}
                  type="button"
                  onClick={() => findAndSelect(r.security)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
                >
                  <span className="truncate pr-2 text-[var(--text-primary)]">
                    {r.security}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-[var(--bull)]">
                    {fmtPrice(r.close)} ({fmtPct(r.pctChange)})
                  </span>
                </button>
              ))}
              {gainers.length === 0 && (
                <div className="p-4 text-[0.8125rem] text-[var(--text-muted)]">
                  No gainers in this group.
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--bear)]">
              Losers · {glGroup} ({losers.length})
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
              {losers.slice(0, 60).map((r, i) => (
                <button
                  key={`l-${i}`}
                  type="button"
                  onClick={() => findAndSelect(r.security)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
                >
                  <span className="truncate pr-2 text-[var(--text-primary)]">
                    {r.security}
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-[var(--bear)]">
                    {fmtPrice(r.close)} ({fmtPct(r.pctChange)})
                  </span>
                </button>
              ))}
              {losers.length === 0 && (
                <div className="p-4 text-[0.8125rem] text-[var(--text-muted)]">
                  No losers in this group.
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]">
              Top 25 by Traded Value
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
              {session.topTraded.map((t, i) => (
                <button
                  key={`tt-${i}`}
                  type="button"
                  onClick={() => findAndSelect(t.security)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {t.security}
                    </div>
                    <div className="font-mono text-[0.6875rem] tabular-nums text-[var(--text-muted)]">
                      Qty {fmtCompactQty(t.qty)}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className="text-[var(--text-primary)]">
                      ₹{fmtCr(t.value / 1e7)}
                    </div>
                    <div
                      className={`text-xs ${
                        t.pctChange >= 0
                          ? "text-[var(--bull)]"
                          : "text-[var(--bear)]"
                      }`}
                    >
                      {fmtPrice(t.close)} ({fmtPct(t.pctChange)})
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === "extremes") {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] p-3 gap-3">
        <div className="flex shrink-0 flex-wrap items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
          {(
            [
              ["hl", `52W High / Low (${session.highLow.length})`],
              ["bands", `Price Bands (${session.priceBands.length})`],
              ["etf", `ETFs (${session.etfs.length})`],
              ["sme", `SME (${session.sme.length})`],
              ["bonds", `Corporate Bonds (${session.corpBonds.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setExtremesTab(k)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                extremesTab === k
                  ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]/60">
          {extremesTab === "hl" &&
            session.highLow.map((row, idx) => (
              <button
                key={`hl-${idx}`}
                type="button"
                onClick={() => findAndSelect(row.security)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-mono text-[0.6875rem] font-semibold ${
                      row.status === "H"
                        ? "text-[var(--bull)]"
                        : "text-[var(--bear)]"
                    }`}
                  >
                    {row.status === "H" ? "52W HIGH" : "52W LOW"}
                  </span>
                  <span className="truncate text-[var(--text-primary)]">
                    {row.security}
                  </span>
                </div>
                <div className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  New{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {fmtPrice(row.newPrice)}
                  </span>{" "}
                  · Prev {fmtPrice(row.prevPrice)}
                </div>
              </button>
            ))}

          {extremesTab === "bands" &&
            session.priceBands.map((row, idx) => (
              <button
                key={`bh-${idx}`}
                type="button"
                onClick={() => findAndSelect(row.symbol)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`font-mono text-[0.6875rem] font-semibold ${
                      row.status === "H"
                        ? "text-[var(--bull)]"
                        : "text-[var(--bear)]"
                    }`}
                  >
                    {row.status === "H" ? "UPPER" : "LOWER"}
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {row.symbol}
                  </span>
                  <span className="font-mono text-[0.6875rem] text-[var(--text-muted)]">
                    {row.series}
                  </span>
                </div>
                <span className="truncate pl-3 text-[var(--text-secondary)]">
                  {row.security}
                </span>
              </button>
            ))}

          {extremesTab === "etf" &&
            session.etfs
              .slice()
              .sort((a, b) => b.netTrdVal - a.netTrdVal)
              .map((r, i) => {
                const chg =
                  r.prevClose > 0
                    ? ((r.close - r.prevClose) / r.prevClose) * 100
                    : 0;
                return (
                  <button
                    key={`etf-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.symbol)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {r.symbol}
                      </span>
                      <span className="ml-2 text-[var(--text-muted)]">
                        {r.underlying || r.security}
                      </span>
                    </div>
                    <div className="shrink-0 font-mono tabular-nums">
                      <span className="text-[var(--text-primary)]">
                        {fmtPrice(r.close)}
                      </span>{" "}
                      <span
                        className={
                          chg >= 0 ? "text-[var(--bull)]" : "text-[var(--bear)]"
                        }
                      >
                        ({fmtPct(chg)})
                      </span>
                    </div>
                  </button>
                );
              })}

          {extremesTab === "sme" &&
            session.sme
              .slice()
              .sort((a, b) => b.netTrdVal - a.netTrdVal)
              .map((r, i) => {
                const chg =
                  r.prevClose > 0
                    ? ((r.close - r.prevClose) / r.prevClose) * 100
                    : 0;
                return (
                  <button
                    key={`sme-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.symbol)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0 pr-2">
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {r.symbol}
                      </span>
                      <span className="ml-2 text-[var(--text-muted)]">
                        {r.security}
                      </span>
                    </div>
                    <div className="shrink-0 font-mono tabular-nums">
                      <span className="text-[var(--text-primary)]">
                        {fmtPrice(r.close)}
                      </span>{" "}
                      <span
                        className={
                          chg >= 0 ? "text-[var(--bull)]" : "text-[var(--bear)]"
                        }
                      >
                        ({fmtPct(chg)})
                      </span>
                    </div>
                  </button>
                );
              })}

          {extremesTab === "bonds" &&
            session.corpBonds
              .slice()
              .sort((a, b) => b.netTrdVal - a.netTrdVal)
              .map((r, i) => (
                <button
                  key={`cb-${i}`}
                  type="button"
                  onClick={() => findAndSelect(r.symbol)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0 pr-2">
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {r.symbol}
                    </span>
                    <span className="ml-2 text-[var(--text-muted)]">
                      {r.security}
                    </span>
                  </div>
                  <div className="shrink-0 font-mono tabular-nums text-[var(--text-secondary)]">
                    <span className="text-[var(--text-primary)]">
                      {fmtPrice(r.close)}
                    </span>{" "}
                    · Qty {r.netTrdQty.toLocaleString("en-IN")}
                  </div>
                </button>
              ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden bg-[var(--bg-canvas)] p-3 lg:grid-cols-2">
      <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
          <span className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
            Announcements ({session.announcements.length})
          </span>
          <input
            type="text"
            value={filingFilter}
            onChange={(e) => setFilingFilter(e.target.value)}
            placeholder="Filter symbol or keyword..."
            className="h-8 w-52 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
          {filteredAnnouncements.map((a, idx) => (
            <div key={`an-${idx}`} className="px-3 py-2 text-[0.8125rem]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => findAndSelect(a.symbol)}
                  className="font-mono text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  {a.symbol}
                </button>
                <span className="font-medium text-[var(--text-primary)]">
                  {a.subject}
                </span>
              </div>
              {a.details && (
                <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                  {a.details}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid min-h-0 grid-rows-2 gap-3">
        <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-[0.8125rem] font-semibold text-[var(--text-primary)]">
            Board Meetings ({session.boardMeetings.length})
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
            {session.boardMeetings.map((bm, idx) => (
              <div key={`bm-${idx}`} className="px-3 py-2 text-[0.8125rem]">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => findAndSelect(bm.symbol)}
                    className="font-mono font-semibold text-[var(--accent)] hover:underline"
                  >
                    {bm.symbol}
                  </button>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    {bm.date}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {bm.purpose}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-[0.8125rem] font-semibold text-[var(--text-primary)]">
            Corporate Actions ({session.corpActions.length})
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
            {session.corpActions.slice(0, 100).map((ca, idx) => (
              <button
                key={`ca-${idx}`}
                type="button"
                onClick={() => findAndSelect(ca.symbol)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--bg-hover)]"
              >
                <div className="min-w-0 truncate">
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {ca.symbol}
                  </span>{" "}
                  <span className="text-[var(--text-secondary)]">
                    {ca.purpose}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[0.6875rem] text-[var(--text-muted)]">
                  Ex {ca.exDate || ca.recordDate || "—"}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
