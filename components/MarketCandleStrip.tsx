"use client";

import { useMemo, useState } from "react";
import type { SecurityRecord } from "@/lib/bhavcopy/types";
import { fmtPct, fmtPrice } from "@/lib/format";
import { useAppContext } from "./Providers";

interface MarketCandleStripProps {
  securities: SecurityRecord[];
  selectedId: string;
  onSelect: (rec: SecurityRecord) => void;
}

type BasketMode = "indices" | "nifty50_top" | "nifty50_bottom";

const KEY_INDEX_NAMES = [
  "NIFTY 50",
  "NIFTY BANK",
  "NIFTY IT",
  "NIFTY NEXT 50",
  "NIFTY MIDCAP 100",
  "NIFTY SMLCAP 100",
  "NIFTY AUTO",
  "NIFTY PHARMA",
  "NIFTY METAL",
  "NIFTY FMCG",
  "NIFTY ENERGY",
  "NIFTY REALTY",
  "NIFTY PSU BANK",
  "NIFTY FIN SERVICE",
  "NIFTY INFRA",
  "INDIA VIX",
];

export function MarketCandleStrip({
  securities,
  selectedId,
  onSelect,
}: MarketCandleStripProps) {
  const { theme } = useAppContext();
  const [mode, setMode] = useState<BasketMode>("indices");
  const [hovered, setHovered] = useState<SecurityRecord | null>(null);

  const items = useMemo(() => {
    if (mode === "indices") {
      const indices = securities.filter((s) => s.isIndex);
      const picked: SecurityRecord[] = [];
      for (const name of KEY_INDEX_NAMES) {
        const found = indices.find(
          (i) => i.security.trim().toUpperCase() === name
        );
        if (found) picked.push(found);
      }
      return picked.length > 0 ? picked : indices.slice(0, 16);
    }

    const n50 = securities.filter((s) => s.section === "NIFTY_50");
    const sorted = [...n50].sort((a, b) => b.changePct - a.changePct);
    if (mode === "nifty50_top") return sorted.slice(0, 16);
    return sorted.slice(-16).reverse();
  }, [securities, mode]);

  const { minPct, maxPct } = useMemo(() => {
    let min = -1;
    let max = 1;
    for (const s of items) {
      if (s.prevClose <= 0) continue;
      const hiPct = ((s.high - s.prevClose) / s.prevClose) * 100;
      const loPct = ((s.low - s.prevClose) / s.prevClose) * 100;
      if (hiPct > max) max = hiPct;
      if (loPct < min) min = loPct;
    }
    const pad = Math.max(0.25, (max - min) * 0.1);
    return { minPct: min - pad, maxPct: max + pad };
  }, [items]);

  const activeHover =
    hovered ?? items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  const isDark = theme === "dark";
  const upColor = isDark ? "#10b981" : "#15803d";
  const downColor = isDark ? "#ef4444" : "#dc2626";
  const gridColor = isDark ? "#1e222b" : "#eef0f3";
  const zeroColor = isDark ? "#4b5563" : "#9ca3af";

  const width = 960;
  const height = 340;
  const padTop = 20;
  const padBottom = 70;
  const padLeft = 48;
  const padRight = 18;
  const plotH = height - padTop - padBottom;
  const plotW = width - padLeft - padRight;

  const yForPct = (pct: number) => {
    const ratio = (maxPct - pct) / Math.max(0.0001, maxPct - minPct);
    return padTop + ratio * plotH;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg-surface)]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          <span className="mr-1 text-[var(--text-muted)]">Basket:</span>
          {(
            [
              ["indices", "Key Indices"],
              ["nifty50_top", "Nifty 50 Top 16"],
              ["nifty50_bottom", "Nifty 50 Bottom 16"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setMode(k)}
              className={`rounded px-2 py-0.5 font-medium transition-colors ${
                mode === k
                  ? "bg-[var(--sel-bg)] text-[var(--sel-fg)] font-semibold"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeHover && (
          <div className="flex items-center gap-3 font-mono tabular-nums">
            <span className="font-semibold text-[var(--text-primary)]">
              {activeHover.symbol}
            </span>
            <span className="text-[var(--text-secondary)]">
              O {fmtPrice(activeHover.open)} H {fmtPrice(activeHover.high)} L{" "}
              {fmtPrice(activeHover.low)} C {fmtPrice(activeHover.close)}
            </span>
            <span
              className={
                activeHover.changePct >= 0
                  ? "text-[var(--bull)]"
                  : "text-[var(--bear)]"
              }
            >
              {fmtPct(activeHover.changePct)}
            </span>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 items-center overflow-x-auto p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-full max-h-[380px] w-full min-w-[680px] select-none"
        >
          {[maxPct, maxPct / 2, 0, minPct / 2, minPct].map((tick, idx) => {
            const y = yForPct(tick);
            const isZero = Math.abs(tick) < 0.001;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke={isZero ? zeroColor : gridColor}
                  strokeDasharray={isZero ? "4 3" : undefined}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill={isDark ? "#6b7280" : "#767f8e"}
                  className="text-[10px] font-mono"
                >
                  {tick >= 0 ? `+${tick.toFixed(1)}%` : `${tick.toFixed(1)}%`}
                </text>
              </g>
            );
          })}

          {items.map((item, idx) => {
            const slotW = plotW / Math.max(1, items.length);
            const cx = padLeft + slotW * idx + slotW / 2;
            const candleW = Math.min(20, slotW * 0.48);

            const base = item.prevClose > 0 ? item.prevClose : item.open;
            const oPct = ((item.open - base) / base) * 100;
            const hPct = ((item.high - base) / base) * 100;
            const lPct = ((item.low - base) / base) * 100;
            const cPct = ((item.close - base) / base) * 100;

            const yO = yForPct(oPct);
            const yH = yForPct(hPct);
            const yL = yForPct(lPct);
            const yC = yForPct(cPct);

            const up = item.close >= item.open;
            const color = up ? upColor : downColor;
            const isSelected = item.id === selectedId;
            const bodyTop = Math.min(yO, yC);
            const bodyH = Math.max(2, Math.abs(yC - yO));

            const shortLabel = item.symbol
              .replace(/^NIFTY\s+/i, "N.")
              .replace(/^INDIA\s+/i, "IND.")
              .slice(0, 11);

            return (
              <g
                key={item.id}
                className="cursor-pointer"
                onMouseEnter={() => setHovered(item)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect(item)}
              >
                {isSelected && (
                  <rect
                    x={cx - slotW * 0.42}
                    y={padTop - 4}
                    width={slotW * 0.84}
                    height={plotH + 8}
                    rx={3}
                    fill={isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(29, 78, 216, 0.08)"}
                    stroke={isDark ? "rgba(255, 255, 255, 0.5)" : "rgba(29, 78, 216, 0.4)"}
                    strokeWidth={1}
                  />
                )}
                <line
                  x1={cx}
                  x2={cx}
                  y1={yH}
                  y2={yL}
                  stroke={color}
                  strokeWidth={1.5}
                />
                <rect
                  x={cx - candleW / 2}
                  y={bodyTop}
                  width={candleW}
                  height={bodyH}
                  fill={color}
                  rx={1}
                />
                <text
                  x={cx}
                  y={height - 42}
                  textAnchor="end"
                  transform={`rotate(-30 ${cx} ${height - 42})`}
                  fill={
                    isSelected
                      ? isDark
                        ? "#ffffff"
                        : "#1d4ed8"
                      : isDark
                        ? "#a1a1aa"
                        : "#4b5563"
                  }
                  className="text-[10px] font-mono"
                >
                  {shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
