"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { BhavcopySession, SecurityRecord } from "@/lib/bhavcopy/types";
import { fmtCompactQty, fmtCr, fmtPct, fmtPrice } from "@/lib/format";

export type AnalyticsSection = "movers" | "extremes";

interface MarketAnalyticsViewProps {
  session: BhavcopySession;
  section: AnalyticsSection | null;
  selectedId?: string;
  onSelectSecurity: (rec: SecurityRecord) => void;
}

function resolveSymbolFromMap(
  byName: Map<string, SecurityRecord>,
  name: string
): string {
  const key = name.trim().replace(/\s+/g, " ").toUpperCase();
  return byName.get(key)?.symbol ?? "";
}

export function MarketAnalyticsView({
  session,
  section,
  selectedId,
  onSelectSecurity,
}: MarketAnalyticsViewProps) {
  const [glGroup, setGlGroup] = useState<"Nifty 50" | "Nifty Next 50" | "Other">(
    "Nifty 50"
  );
  const [extremesTab, setExtremesTab] = useState<
    "hl" | "bands" | "delivery" | "etf" | "sme" | "bonds"
  >("hl");
  const [moversQuery, setMoversQuery] = useState("");
  const [extremesQuery, setExtremesQuery] = useState("");

  const scrollPositionsRef = useRef<Record<string, number>>({});
  const gainersListRef = useRef<HTMLDivElement | null>(null);
  const losersListRef = useRef<HTMLDivElement | null>(null);
  const topTradedListRef = useRef<HTMLDivElement | null>(null);
  const extremesListRef = useRef<HTMLDivElement | null>(null);

  const nameToSecurity = useMemo(() => {
    const byName = new Map<string, SecurityRecord>();
    const bySymbol = new Map<string, SecurityRecord>();
    for (const s of session.securities) {
      const symKey = s.symbol.trim().toUpperCase();
      if (!bySymbol.has(symKey)) bySymbol.set(symKey, s);
      const nameKey = s.security.trim().replace(/\s+/g, " ").toUpperCase();
      if (!byName.has(nameKey)) byName.set(nameKey, s);
    }
    return { byName, bySymbol };
  }, [session.securities]);

  const isSelectedName = (symbolOrName: string): boolean => {
    if (!selectedId) return false;
    const key = symbolOrName.trim().replace(/\s+/g, " ").toUpperCase();
    const match =
      nameToSecurity.bySymbol.get(key) ?? nameToSecurity.byName.get(key);
    return match?.id === selectedId;
  };

  const findAndSelect = (symbolOrName: string) => {
    const key = symbolOrName.trim().replace(/\s+/g, " ").toUpperCase();
    const match =
      nameToSecurity.bySymbol.get(key) ?? nameToSecurity.byName.get(key);
    if (match) onSelectSecurity(match);
  };

  const mq = moversQuery.trim().toLowerCase();

  const gainers = useMemo(() => {
    const base = session.gainersLosers.filter(
      (r) => r.group === glGroup && r.type === "G"
    );
    if (!mq) return base;
    return base.filter((r) => {
      const resolvedSym = resolveSymbolFromMap(
        nameToSecurity.byName,
        r.security
      ).toLowerCase();
      return (
        r.security.toLowerCase().includes(mq) || resolvedSym.includes(mq)
      );
    });
  }, [session.gainersLosers, glGroup, mq, nameToSecurity.byName]);

  const losers = useMemo(() => {
    const base = session.gainersLosers.filter(
      (r) => r.group === glGroup && r.type === "L"
    );
    if (!mq) return base;
    return base.filter((r) => {
      const resolvedSym = resolveSymbolFromMap(
        nameToSecurity.byName,
        r.security
      ).toLowerCase();
      return (
        r.security.toLowerCase().includes(mq) || resolvedSym.includes(mq)
      );
    });
  }, [session.gainersLosers, glGroup, mq, nameToSecurity.byName]);

  const filteredTopTraded = useMemo(() => {
    if (!mq) return session.topTraded;
    return session.topTraded.filter((t) => {
      const resolvedSym = resolveSymbolFromMap(
        nameToSecurity.byName,
        t.security
      ).toLowerCase();
      return (
        t.security.toLowerCase().includes(mq) || resolvedSym.includes(mq)
      );
    });
  }, [session.topTraded, mq, nameToSecurity.byName]);

  const advPct =
    session.summary.totalEquities > 0
      ? (session.summary.advances / session.summary.totalEquities) * 100
      : 50;

  const eq = extremesQuery.trim().toLowerCase();

  const deliveryLeaders = useMemo(
    () =>
      session.securities
        .filter((s) => !s.isIndex && s.deliveryPct != null && s.netTrdVal > 0)
        .sort(
          (a, b) =>
            (b.deliveryPct ?? 0) - (a.deliveryPct ?? 0) ||
            b.netTrdVal - a.netTrdVal
        )
        .slice(0, 150),
    [session.securities]
  );

  const filteredHighLow = useMemo(() => {
    if (!eq) return session.highLow;
    return session.highLow.filter((r) => {
      const resolvedSym = resolveSymbolFromMap(
        nameToSecurity.byName,
        r.security
      ).toLowerCase();
      return (
        r.security.toLowerCase().includes(eq) || resolvedSym.includes(eq)
      );
    });
  }, [session.highLow, eq, nameToSecurity.byName]);

  const filteredBands = useMemo(() => {
    if (!eq) return session.priceBands;
    return session.priceBands.filter(
      (r) =>
        r.symbol.toLowerCase().includes(eq) ||
        r.security.toLowerCase().includes(eq) ||
        r.series.toLowerCase().includes(eq)
    );
  }, [session.priceBands, eq]);

  const filteredDelivery = useMemo(() => {
    if (!eq) return deliveryLeaders;
    return deliveryLeaders.filter(
      (r) =>
        r.symbol.toLowerCase().includes(eq) ||
        r.security.toLowerCase().includes(eq) ||
        r.series.toLowerCase().includes(eq)
    );
  }, [deliveryLeaders, eq]);

  const filteredEtfs = useMemo(() => {
    const sorted = session.etfs.slice().sort((a, b) => b.netTrdVal - a.netTrdVal);
    if (!eq) return sorted;
    return sorted.filter(
      (r) =>
        r.symbol.toLowerCase().includes(eq) ||
        r.security.toLowerCase().includes(eq) ||
        r.underlying.toLowerCase().includes(eq)
    );
  }, [session.etfs, eq]);

  const filteredSme = useMemo(() => {
    const sorted = session.sme.slice().sort((a, b) => b.netTrdVal - a.netTrdVal);
    if (!eq) return sorted;
    return sorted.filter(
      (r) =>
        r.symbol.toLowerCase().includes(eq) ||
        r.security.toLowerCase().includes(eq)
    );
  }, [session.sme, eq]);

  const filteredBonds = useMemo(() => {
    const sorted = session.corpBonds
      .slice()
      .sort((a, b) => b.netTrdVal - a.netTrdVal);
    if (!eq) return sorted;
    return sorted.filter(
      (r) =>
        r.symbol.toLowerCase().includes(eq) ||
        r.security.toLowerCase().includes(eq)
    );
  }, [session.corpBonds, eq]);

  // Restore scroll positions when switching subtabs or unhiding a section
  useLayoutEffect(() => {
    if (section === "movers") {
      if (gainersListRef.current) {
        gainersListRef.current.scrollTop =
          scrollPositionsRef.current[`movers:g:${glGroup}`] ?? 0;
      }
      if (losersListRef.current) {
        losersListRef.current.scrollTop =
          scrollPositionsRef.current[`movers:l:${glGroup}`] ?? 0;
      }
      if (topTradedListRef.current) {
        topTradedListRef.current.scrollTop =
          scrollPositionsRef.current["movers:tt"] ?? 0;
      }
    } else if (section === "extremes") {
      if (extremesListRef.current) {
        extremesListRef.current.scrollTop =
          scrollPositionsRef.current[`extremes:${extremesTab}`] ?? 0;
      }
    }
  }, [section, glGroup, extremesTab]);

  return (
    <>
      {/* Movers & Breadth (kept mounted when hidden to preserve scroll & state) */}
      <div
        className={
          section === "movers"
            ? "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-[var(--bg-canvas)] p-3"
            : "hidden"
        }
      >
        {/* Compact Breadth Header + Search */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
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

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={moversQuery}
                onChange={(e) => setMoversQuery(e.target.value)}
                placeholder="Search symbol or name..."
                aria-label="Search movers"
                className="h-7 w-52 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-7 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--border-strong)]"
              />
              {moversQuery && (
                <button
                  type="button"
                  onClick={() => setMoversQuery("")}
                  aria-label="Clear movers search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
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
            <div
              ref={gainersListRef}
              onScroll={(e) => {
                scrollPositionsRef.current[`movers:g:${glGroup}`] =
                  e.currentTarget.scrollTop;
              }}
              className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60"
            >
              {gainers.slice(0, 60).map((r, i) => {
                const selected = isSelectedName(r.security);
                return (
                  <button
                    key={`g-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.security)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <span
                      className={`truncate pr-2 ${
                        selected ? "font-semibold text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {r.security}
                    </span>
                    <span
                      className={`shrink-0 font-mono tabular-nums ${
                        selected ? "text-[var(--sel-fg)]" : "text-[var(--bull)]"
                      }`}
                    >
                      {fmtPrice(r.close)} ({fmtPct(r.pctChange)})
                    </span>
                  </button>
                );
              })}
              {gainers.length === 0 && (
                <div className="p-4 text-[0.8125rem] text-[var(--text-muted)]">
                  No matching gainers in this group.
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--bear)]">
              Losers · {glGroup} ({losers.length})
            </div>
            <div
              ref={losersListRef}
              onScroll={(e) => {
                scrollPositionsRef.current[`movers:l:${glGroup}`] =
                  e.currentTarget.scrollTop;
              }}
              className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60"
            >
              {losers.slice(0, 60).map((r, i) => {
                const selected = isSelectedName(r.security);
                return (
                  <button
                    key={`l-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.security)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <span
                      className={`truncate pr-2 ${
                        selected ? "font-semibold text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {r.security}
                    </span>
                    <span
                      className={`shrink-0 font-mono tabular-nums ${
                        selected ? "text-[var(--sel-fg)]" : "text-[var(--bear)]"
                      }`}
                    >
                      {fmtPrice(r.close)} ({fmtPct(r.pctChange)})
                    </span>
                  </button>
                );
              })}
              {losers.length === 0 && (
                <div className="p-4 text-[0.8125rem] text-[var(--text-muted)]">
                  No matching losers in this group.
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]">
              Top 25 by Traded Value ({filteredTopTraded.length})
            </div>
            <div
              ref={topTradedListRef}
              onScroll={(e) => {
                scrollPositionsRef.current["movers:tt"] =
                  e.currentTarget.scrollTop;
              }}
              className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60"
            >
              {filteredTopTraded.map((t, i) => {
                const selected = isSelectedName(t.security);
                return (
                  <button
                    key={`tt-${i}`}
                    type="button"
                    onClick={() => findAndSelect(t.security)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <div
                        className={`truncate font-medium ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {t.security}
                      </div>
                      <div
                        className={`font-mono text-[0.6875rem] tabular-nums ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        Qty {fmtCompactQty(t.qty)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div
                        className={
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }
                      >
                        ₹{fmtCr(t.value / 1e7)}
                      </div>
                      <div
                        className={`text-xs ${
                          selected
                            ? "text-[var(--sel-muted)]"
                            : t.pctChange >= 0
                              ? "text-[var(--bull)]"
                              : "text-[var(--bear)]"
                        }`}
                      >
                        {fmtPrice(t.close)} ({fmtPct(t.pctChange)})
                      </div>
                    </div>
                  </button>
                );
              })}
              {filteredTopTraded.length === 0 && (
                <div className="p-4 text-[0.8125rem] text-[var(--text-muted)]">
                  No matching securities in Top 25.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Extremes & Segments (kept mounted when hidden to preserve scroll & state) */}
      <div
        className={
          section === "extremes"
            ? "flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-[var(--bg-canvas)] p-3"
            : "hidden"
        }
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["hl", `52W High / Low (${filteredHighLow.length})`],
                ["bands", `Price Bands (${filteredBands.length})`],
                ["delivery", `Delivery Leaders (${filteredDelivery.length})`],
                ["etf", `ETFs (${filteredEtfs.length})`],
                ["sme", `SME (${filteredSme.length})`],
                ["bonds", `Corporate Bonds (${filteredBonds.length})`],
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

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={extremesQuery}
              onChange={(e) => setExtremesQuery(e.target.value)}
              placeholder="Search symbol or name..."
              aria-label="Search extremes and segments"
              className="h-7 w-52 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-7 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--border-strong)]"
            />
            {extremesQuery && (
              <button
                type="button"
                onClick={() => setExtremesQuery("")}
                aria-label="Clear extremes search"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div
          ref={extremesListRef}
          onScroll={(e) => {
            scrollPositionsRef.current[`extremes:${extremesTab}`] =
              e.currentTarget.scrollTop;
          }}
          className="min-h-0 flex-1 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]/60"
        >
          {extremesTab === "hl" &&
            (filteredHighLow.length === 0 ? (
              <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                No matching 52W high/low entries.
              </div>
            ) : (
              filteredHighLow.map((row, idx) => {
                const selected = isSelectedName(row.security);
                return (
                  <button
                    key={`hl-${idx}`}
                    type="button"
                    onClick={() => findAndSelect(row.security)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`font-mono text-[0.6875rem] font-semibold ${
                          selected
                            ? "text-[var(--sel-fg)]"
                            : row.status === "H"
                              ? "text-[var(--bull)]"
                              : "text-[var(--bear)]"
                        }`}
                      >
                        {row.status === "H" ? "52W HIGH" : "52W LOW"}
                      </span>
                      <span
                        className={`truncate ${
                          selected ? "font-semibold text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {row.security}
                      </span>
                    </div>
                    <div
                      className={`shrink-0 font-mono text-xs tabular-nums ${
                        selected ? "text-[var(--sel-muted)]" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      New{" "}
                      <span
                        className={`font-semibold ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {fmtPrice(row.newPrice)}
                      </span>{" "}
                      · Prev {fmtPrice(row.prevPrice)}
                    </div>
                  </button>
                );
              })
            ))}

          {extremesTab === "bands" &&
            (filteredBands.length === 0 ? (
              <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                No matching price band entries.
              </div>
            ) : (
              filteredBands.map((row, idx) => {
                const selected = isSelectedName(row.symbol);
                return (
                  <button
                    key={`bh-${idx}`}
                    type="button"
                    onClick={() => findAndSelect(row.symbol)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`font-mono text-[0.6875rem] font-semibold ${
                          selected
                            ? "text-[var(--sel-fg)]"
                            : row.status === "H"
                              ? "text-[var(--bull)]"
                              : "text-[var(--bear)]"
                        }`}
                      >
                        {row.status === "H" ? "UPPER" : "LOWER"}
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {row.symbol}
                      </span>
                      <span
                        className={`font-mono text-[0.6875rem] ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {row.series}
                      </span>
                    </div>
                    <span
                      className={`truncate pl-3 ${
                        selected ? "text-[var(--sel-muted)]" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {row.security}
                    </span>
                  </button>
                );
              })
            ))}

          {extremesTab === "delivery" &&
            (filteredDelivery.length === 0 ? (
              <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                {deliveryLeaders.length === 0 ? (
                  <>
                    No delivery data in this session. Auto-fetch a date range or import a{" "}
                    <span className="font-mono">sec_bhavdata_full_*.csv</span> file.
                  </>
                ) : (
                  "No matching delivery leaders."
                )}
              </div>
            ) : (
              filteredDelivery.map((rec) => {
                const selected = rec.id === selectedId;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onSelectSecurity(rec)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <span
                        className={`font-mono font-semibold ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {rec.symbol}
                      </span>
                      <span
                        className={`ml-1.5 font-mono text-[0.6875rem] ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {rec.series}
                      </span>
                      <span
                        className={`ml-2 ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {rec.security}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums">
                      <span
                        className={
                          selected
                            ? "text-[var(--sel-muted)]"
                            : rec.changePct >= 0
                              ? "text-[var(--bull)]"
                              : "text-[var(--bear)]"
                        }
                      >
                        {fmtPrice(rec.close)} ({fmtPct(rec.changePct)})
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          selected
                            ? "border border-current/25 text-[var(--sel-fg)]"
                            : "bg-[var(--bg-muted)] text-[var(--text-primary)]"
                        }`}
                      >
                        {rec.deliveryPct?.toFixed(1)}%
                        {rec.deliveryQty != null
                          ? ` · ${fmtCompactQty(rec.deliveryQty)}`
                          : ""}
                      </span>
                    </div>
                  </button>
                );
              })
            ))}

          {extremesTab === "etf" &&
            (filteredEtfs.length === 0 ? (
              <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                No matching ETFs.
              </div>
            ) : (
              filteredEtfs.map((r, i) => {
                const chg =
                  r.prevClose > 0
                    ? ((r.close - r.prevClose) / r.prevClose) * 100
                    : 0;
                const selected = isSelectedName(r.symbol);
                return (
                  <button
                    key={`etf-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.symbol)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <span
                        className={`font-mono font-semibold ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {r.symbol}
                      </span>
                      <span
                        className={`ml-2 ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {r.underlying || r.security}
                      </span>
                    </div>
                    <div className="shrink-0 font-mono tabular-nums">
                      <span
                        className={
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }
                      >
                        {fmtPrice(r.close)}
                      </span>{" "}
                      <span
                        className={
                          selected
                            ? "text-[var(--sel-muted)]"
                            : chg >= 0
                              ? "text-[var(--bull)]"
                              : "text-[var(--bear)]"
                        }
                      >
                        ({fmtPct(chg)})
                      </span>
                    </div>
                  </button>
                );
              })
            ))}

          {extremesTab === "sme" &&
            (filteredSme.length === 0 ? (
              <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                No matching SME instruments.
              </div>
            ) : (
              filteredSme.map((r, i) => {
                const chg =
                  r.prevClose > 0
                    ? ((r.close - r.prevClose) / r.prevClose) * 100
                    : 0;
                const selected = isSelectedName(r.symbol);
                return (
                  <button
                    key={`sme-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.symbol)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <span
                        className={`font-mono font-semibold ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {r.symbol}
                      </span>
                      <span
                        className={`ml-2 ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {r.security}
                      </span>
                    </div>
                    <div className="shrink-0 font-mono tabular-nums">
                      <span
                        className={
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }
                      >
                        {fmtPrice(r.close)}
                      </span>{" "}
                      <span
                        className={
                          selected
                            ? "text-[var(--sel-muted)]"
                            : chg >= 0
                              ? "text-[var(--bull)]"
                              : "text-[var(--bear)]"
                        }
                      >
                        ({fmtPct(chg)})
                      </span>
                    </div>
                  </button>
                );
              })
            ))}

          {extremesTab === "bonds" &&
            (filteredBonds.length === 0 ? (
              <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                No matching corporate bonds.
              </div>
            ) : (
              filteredBonds.map((r, i) => {
                const selected = isSelectedName(r.symbol);
                return (
                  <button
                    key={`cb-${i}`}
                    type="button"
                    onClick={() => findAndSelect(r.symbol)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-[0.8125rem] ${
                      selected
                        ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                        : "hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <span
                        className={`font-mono font-semibold ${
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }`}
                      >
                        {r.symbol}
                      </span>
                      <span
                        className={`ml-2 ${
                          selected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                        }`}
                      >
                        {r.security}
                      </span>
                    </div>
                    <div
                      className={`shrink-0 font-mono tabular-nums ${
                        selected ? "text-[var(--sel-muted)]" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <span
                        className={
                          selected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                        }
                      >
                        {fmtPrice(r.close)}
                      </span>{" "}
                      · Qty {r.netTrdQty.toLocaleString("en-IN")}
                    </div>
                  </button>
                );
              })
            ))}
        </div>
      </div>
    </>
  );
}
