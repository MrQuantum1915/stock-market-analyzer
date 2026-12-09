import type { OhlcBar } from "./types";

export type ChartTimeframe = "daily" | "monthly" | "yearly";

const MONTHS = [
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

function formatBucketLabel(bucketKey: string, timeframe: "monthly" | "yearly"): string {
  if (timeframe === "yearly") return bucketKey;
  const [yyyy, mm] = bucketKey.split("-");
  const monthIdx = Number.parseInt(mm, 10) - 1;
  const monthName = MONTHS[monthIdx] ?? mm;
  return `${monthName} ${yyyy}`;
}

/**
 * Aggregates chronological daily OhlcBar[] into Monthly or Yearly candles.
 * Each aggregated candle keeps the last trading date in its period as `time`
 * (`YYYY-MM-DD`) so lightweight-charts and indicator maps remain date-indexed.
 */
export function aggregateBarsByTimeframe(
  dailyBars: OhlcBar[],
  timeframe: ChartTimeframe
): OhlcBar[] {
  if (timeframe === "daily" || dailyBars.length === 0) {
    return dailyBars;
  }

  const buckets = new Map<string, OhlcBar[]>();
  for (const bar of dailyBars) {
    const key = timeframe === "monthly" ? bar.time.slice(0, 7) : bar.time.slice(0, 4);
    let group = buckets.get(key);
    if (!group) {
      group = [];
      buckets.set(key, group);
    }
    group.push(bar);
  }

  const out: OhlcBar[] = [];
  for (const [key, group] of buckets) {
    const first = group[0];
    const last = group[group.length - 1];
    let high = first.high;
    let low = first.low;
    let volume = 0;
    let value = 0;
    let deliveryQty = 0;
    let hasDelivery = false;

    for (const b of group) {
      if (b.high > high) high = b.high;
      if (b.low < low) low = b.low;
      volume += b.volume;
      value += b.value ?? 0;
      if (b.deliveryQty !== null && b.deliveryQty !== undefined) {
        deliveryQty += b.deliveryQty;
        hasDelivery = true;
      }
    }

    let vwap: number | null = null;
    if (!first.isIndex && volume > 0 && value > 0) {
      const candidate = value / volume;
      if (low > 0 && high > 0 && candidate >= low * 0.5 && candidate <= high * 2) {
        vwap = candidate;
      }
    }

    const deliveryPct =
      hasDelivery && volume > 0
        ? Math.min(100, (deliveryQty / volume) * 100)
        : null;

    out.push({
      time: last.time,
      label: formatBucketLabel(key, timeframe),
      sessionCount: group.length,
      open: first.open,
      high,
      low,
      close: last.close,
      volume,
      value,
      prevClose: first.prevClose,
      vwap,
      deliveryQty: hasDelivery ? deliveryQty : null,
      deliveryPct,
      isIndex: first.isIndex,
    });
  }

  return out;
}
