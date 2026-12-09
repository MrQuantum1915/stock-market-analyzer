"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { SecurityRecord } from "@/lib/bhavcopy/types";
import { fmtCr, fmtPct, fmtPrice } from "@/lib/format";
import { SelectMenu } from "./SelectMenu";

export type SegmentFilter =
  | "ALL"
  | "INDEX"
  | "NIFTY_50"
  | "NIFTY_NEXT_50"
  | "EQUITY"
  | "ETF"
  | "SME"
  | "HL"
  | "BAND";

export type SortKey =
  | "turnover"
  | "changePctDesc"
  | "changePctAsc"
  | "delivery"
  | "mcap"
  | "trades"
  | "ibs";

interface SecurityListRailProps {
  securities: SecurityRecord[];
  selectedId: string;
  onSelect: (rec: SecurityRecord) => void;
}

export function SecurityListRail({
  securities,
  selectedId,
  onSelect,
}: SecurityListRailProps) {
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<SegmentFilter>("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("turnover");
  const [limit, setLimit] = useState(120);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = securities.filter((s) => {
      if (segment === "INDEX" && !s.isIndex) return false;
      if (segment === "NIFTY_50" && s.section !== "NIFTY_50") return false;
      if (segment === "NIFTY_NEXT_50" && s.section !== "NIFTY_NEXT_50") return false;
      if (segment === "EQUITY" && (s.isIndex || s.series !== "EQ")) return false;
      if (segment === "ETF" && s.section !== "ETF") return false;
      if (segment === "SME" && s.section !== "SME") return false;
      if (segment === "HL" && !s.new52wStatus) return false;
      if (segment === "BAND" && !s.priceBandHit) return false;

      if (!q) return true;
      return (
        s.symbol.toLowerCase().includes(q) ||
        s.security.toLowerCase().includes(q) ||
        s.series.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case "changePctDesc":
          return b.changePct - a.changePct;
        case "changePctAsc":
          return a.changePct - b.changePct;
        case "delivery":
          return (
            (b.deliveryPct ?? -1) - (a.deliveryPct ?? -1) ||
            b.netTrdVal - a.netTrdVal
          );
        case "mcap":
          return (b.mcapCr ?? -1) - (a.mcapCr ?? -1);
        case "trades":
          return b.trades - a.trades;
        case "ibs":
          return (b.ibs ?? -1) - (a.ibs ?? -1);
        case "turnover":
        default:
          return b.netTrdVal - a.netTrdVal || (b.mcapCr ?? 0) - (a.mcapCr ?? 0);
      }
    });

    return sorted;
  }, [securities, segment, query, sortBy]);

  const visible = filtered.slice(0, limit);

  return (
    <aside className="flex h-72 shrink-0 flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:h-full lg:w-80 lg:border-r lg:border-b-0">
      <div className="flex shrink-0 flex-col gap-2 border-b border-[var(--border-subtle)] p-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(120);
            }}
            placeholder="Filter symbol or name ( / )"
            className="h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-7 pl-8 text-[0.8125rem] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              ×
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <SelectMenu
            value={segment}
            onChange={(val) => {
              setSegment(val as SegmentFilter);
              setLimit(120);
            }}
            ariaLabel="Segment filter"
            options={[
              { value: "ALL", label: "All", badge: String(securities.length) },
              { value: "INDEX", label: "Indices" },
              { value: "NIFTY_50", label: "Nifty 50" },
              { value: "NIFTY_NEXT_50", label: "Nifty Next 50" },
              { value: "EQUITY", label: "Equities (EQ)" },
              { value: "ETF", label: "ETFs" },
              { value: "SME", label: "SME" },
              { value: "HL", label: "52W High / Low" },
              { value: "BAND", label: "Price Bands" },
            ]}
          />

          <SelectMenu
            value={sortBy}
            onChange={(val) => setSortBy(val as SortKey)}
            prefix="Sort:"
            align="right"
            ariaLabel="Sort order"
            options={[
              { value: "turnover", label: "Turnover" },
              { value: "changePctDesc", label: "Gainers %" },
              { value: "changePctAsc", label: "Losers %" },
              { value: "delivery", label: "Delivery %" },
              { value: "mcap", label: "Market Cap" },
              { value: "trades", label: "Trades" },
              { value: "ibs", label: "IBS" },
            ]}
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[0.6875rem] font-medium uppercase tracking-wider text-[var(--text-muted)]">
        <span>Instrument ({filtered.length.toLocaleString("en-IN")})</span>
        <span>Close / Chg</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]/60">
        {visible.length === 0 ? (
          <div className="p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
            No matching instruments.
          </div>
        ) : (
          visible.map((rec) => {
            const isSelected = rec.id === selectedId;
            const up = rec.changePct >= 0;

            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onSelect(rec)}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                  isSelected
                    ? "bg-[var(--sel-bg)] text-[var(--sel-fg)]"
                    : "hover:bg-[var(--bg-hover)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`truncate font-mono text-[0.8125rem] font-semibold ${
                        isSelected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                      }`}
                    >
                      {rec.symbol}
                    </span>
                    <span
                      className={`text-[0.6875rem] font-mono ${
                        isSelected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {rec.series}
                    </span>
                  </div>
                  <div
                    className={`mt-0.5 flex items-center gap-2 text-xs ${
                      isSelected ? "text-[var(--sel-muted)]" : "text-[var(--text-muted)]"
                    }`}
                  >
                    <span className="truncate">{rec.security}</span>
                    {rec.netTrdVal > 0 && (
                      <span className="shrink-0 font-mono tabular-nums">
                        · ₹{fmtCr(rec.netTrdVal / 1e7)}
                      </span>
                    )}
                    {rec.deliveryPct != null && (
                      <span className="shrink-0 font-mono tabular-nums">
                        · Del {rec.deliveryPct.toFixed(0)}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono tabular-nums">
                  <div
                    className={`text-[0.8125rem] font-medium ${
                      isSelected ? "text-[var(--sel-fg)]" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {fmtPrice(rec.close)}
                  </div>
                  <div
                    className={`mt-0.5 text-xs font-semibold ${
                      isSelected
                        ? up
                          ? "text-emerald-400 dark:text-emerald-700"
                          : "text-rose-400 dark:text-red-700"
                        : up
                          ? "text-[var(--bull)]"
                          : "text-[var(--bear)]"
                    }`}
                  >
                    {fmtPct(rec.changePct)}
                  </div>
                </div>
              </button>
            );
          })
        )}

        {filtered.length > visible.length && (
          <button
            type="button"
            onClick={() => setLimit((prev) => prev + 150)}
            className="w-full py-2.5 text-center text-xs font-medium text-[var(--accent)] hover:bg-[var(--bg-hover)]"
          >
            Load more ({filtered.length - visible.length} remaining)
          </button>
        )}
      </div>
    </aside>
  );
}
