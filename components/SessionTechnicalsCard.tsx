"use client";

import type { SecurityRecord } from "@/lib/bhavcopy/types";
import { fmtCompactQty, fmtCr, fmtPct, fmtPrice } from "@/lib/format";

interface SessionTechnicalsCardProps {
  security: SecurityRecord;
  showSessionStrip: boolean;
  showCandleAnatomy: boolean;
}

export function SessionTechnicalsCard({
  security,
  showSessionStrip,
  showCandleAnatomy,
}: SessionTechnicalsCardProps) {
  if (!showSessionStrip && !showCandleAnatomy) return null;

  const trueRange =
    security.prevClose > 0
      ? Math.max(
          security.high - security.low,
          Math.abs(security.high - security.prevClose),
          Math.abs(security.low - security.prevClose)
        )
      : security.high - security.low;

  const rangeSpan = security.high - security.low;
  const openPos =
    rangeSpan > 0 ? ((security.open - security.low) / rangeSpan) * 100 : 50;
  const closePos =
    rangeSpan > 0 ? ((security.close - security.low) / rangeSpan) * 100 : 50;
  const bodyLeft = Math.min(openPos, closePos);
  const bodyWidth = Math.max(2, Math.abs(closePos - openPos));
  const isBull = security.close >= security.open;

  const deliveryLabel =
    security.deliveryPct != null
      ? security.deliveryQty != null
        ? `${security.deliveryPct.toFixed(1)}% · ${fmtCompactQty(security.deliveryQty)}`
        : `${security.deliveryPct.toFixed(1)}%`
      : "—";

  return (
    <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {showSessionStrip && (
        <div className="grid grid-cols-3 gap-x-4 gap-y-2 px-3 py-2 font-mono tabular-nums sm:grid-cols-4 lg:grid-cols-7">
          <StatItem label="Prev Close" value={fmtPrice(security.prevClose)} />
          <StatItem
            label="VWAP"
            value={security.vwap ? fmtPrice(security.vwap) : "—"}
          />
          <StatItem
            label="IBS / True Range"
            value={`${security.ibs !== null ? security.ibs.toFixed(2) : "—"} · ${fmtPrice(trueRange)}`}
          />
          <StatItem
            label="Turnover"
            value={
              security.netTrdVal > 0 ? `₹${fmtCr(security.netTrdVal / 1e7)}` : "—"
            }
          />
          <StatItem
            label="Volume"
            value={fmtCompactQty(security.netTrdQty)}
          />
          <StatItem label="Delivery" value={deliveryLabel} />
          <StatItem
            label="Market Cap"
            value={security.mcapCr ? `₹${fmtCr(security.mcapCr)}` : "—"}
          />
        </div>
      )}

      {showCandleAnatomy && (
        <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] px-3 py-2 sm:grid-cols-2">
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-xs text-[var(--text-muted)]">
              Candle ({security.candlePattern})
            </span>
            <div className="relative h-2 flex-1">
              <div className="absolute top-1/2 left-0 right-0 h-[1.5px] -translate-y-1/2 bg-[var(--border-strong)]" />
              <div
                className={`absolute top-0 h-2 rounded-[1px] ${
                  isBull ? "bg-[var(--bull)]" : "bg-[var(--bear)]"
                }`}
                style={{ left: `${bodyLeft}%`, width: `${bodyWidth}%` }}
              />
            </div>
            <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {fmtPrice(security.low)}–{fmtPrice(security.high)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="shrink-0 text-xs text-[var(--text-muted)]">
              52W Range
            </span>
            <div className="relative h-1.5 flex-1 rounded bg-[var(--bg-muted)]">
              {security.pos52w !== null && (
                <div
                  className="absolute top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-[var(--accent)]"
                  style={{
                    left: `${Math.max(0, Math.min(100, security.pos52w * 100))}%`,
                  }}
                />
              )}
            </div>
            <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              {security.dist52wHighPct !== null
                ? `${fmtPct(security.dist52wHighPct)} from H`
                : "—"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function StatItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[0.6875rem] text-[var(--text-muted)]">{label}</div>
      <div className="truncate text-[0.8125rem] font-medium text-[var(--text-primary)]">
        {value}
      </div>
    </div>
  );
}
