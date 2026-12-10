import type { OhlcBar, SecurityRecord } from "../bhavcopy/types";

export type LevelGroupId = "swing_r" | "swing_s" | "pivots" | "cpr" | "delivery";

export type LevelKind =
  | "swing_r"
  | "swing_s"
  | "pivot"
  | "pivot_r"
  | "pivot_s"
  | "cpr"
  | "delivery"
  | "week52_h"
  | "week52_l";

export interface PriceLevel {
  id: string;
  group: LevelGroupId | "week52";
  kind: LevelKind;
  label: string;
  shortLabel: string;
  price: number;
  distancePct: number;
  side: "above" | "below" | "at";
  touches?: number;
  strength?: number; // 0-100
  detail?: string;
}

export interface PivotLevelsSummary {
  refDate: string;
  refHigh: number;
  refLow: number;
  refClose: number;
  p: number;
  bc: number;
  tc: number;
  cprLow: number;
  cprHigh: number;
  cprWidthPct: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
}

export interface ComputedLevelsReport {
  currentPrice: number;
  barCount: number;
  swingAvailable: boolean;
  minBarsForSwing: number;
  atr: number;
  tolerance: number;
  pivots: PivotLevelsSummary | null;
  swingResistances: PriceLevel[];
  swingSupports: PriceLevel[];
  deliveryAnchors: PriceLevel[];
  week52Levels: PriceLevel[];
  allLevels: PriceLevel[]; // Sorted high -> low for ladder UI
  nearestResistance: PriceLevel | null;
  nearestSupport: PriceLevel | null;
  riskRewardRatio: number | null;
}

const MIN_BARS_FOR_SWING = 5;

function roundPrice(p: number): number {
  return Number(p.toFixed(2));
}

function pctDiff(levelPrice: number, currentPrice: number): number {
  if (currentPrice <= 0) return 0;
  return ((levelPrice - currentPrice) / currentPrice) * 100;
}

function classifySide(
  price: number,
  currentPrice: number,
  atTolerance: number
): "above" | "below" | "at" {
  if (Math.abs(price - currentPrice) <= atTolerance) return "at";
  return price > currentPrice ? "above" : "below";
}

function computeAvgTrueRange(bars: OhlcBar[], period = 14): number {
  if (bars.length === 0) return 0;
  const slice = bars.slice(-Math.min(bars.length, period));
  let sum = 0;
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i];
    const prevC = i > 0 ? slice[i - 1].close : b.prevClose ?? b.open;
    const tr =
      prevC > 0
        ? Math.max(b.high - b.low, Math.abs(b.high - prevC), Math.abs(b.low - prevC))
        : b.high - b.low;
    sum += tr;
  }
  return sum / slice.length;
}

/**
 * Computes Standard Floor Pivots and Central Pivot Range (CPR)
 * from the latest completed bar (projecting next-session key levels).
 */
export function computeFloorPivots(bars: OhlcBar[]): PivotLevelsSummary | null {
  if (bars.length === 0) return null;
  const ref = bars[bars.length - 1];
  if (ref.high <= 0 || ref.low <= 0 || ref.close <= 0) return null;

  const h = ref.high;
  const l = ref.low;
  const c = ref.close;
  const range = Math.max(0, h - l);

  const p = (h + l + c) / 3;
  const bc = (h + l) / 2;
  const tc = 2 * p - bc;
  const cprLow = Math.min(bc, tc);
  const cprHigh = Math.max(bc, tc);
  const cprWidthPct = p > 0 ? ((cprHigh - cprLow) / p) * 100 : 0;

  return {
    refDate: ref.label ?? ref.time,
    refHigh: roundPrice(h),
    refLow: roundPrice(l),
    refClose: roundPrice(c),
    p: roundPrice(p),
    bc: roundPrice(bc),
    tc: roundPrice(tc),
    cprLow: roundPrice(cprLow),
    cprHigh: roundPrice(cprHigh),
    cprWidthPct: Number(cprWidthPct.toFixed(2)),
    r1: roundPrice(2 * p - l),
    r2: roundPrice(p + range),
    r3: roundPrice(h + 2 * (p - l)),
    s1: roundPrice(2 * p - h),
    s2: roundPrice(p - range),
    s3: roundPrice(l - 2 * (h - p)),
  };
}

interface SwingCandidate {
  index: number;
  price: number;
  kind: "high" | "low";
  weight: number;
}

/**
 * Detects local fractal swing highs/lows, clusters nearby prices within an
 * ATR-adaptive tolerance, scores clusters by touches + recency + volume/delivery,
 * and returns top non-overlapping Resistances and Supports.
 */
function computeSwingLevels(
  bars: OhlcBar[],
  currentPrice: number,
  tolerance: number
): { resistances: PriceLevel[]; supports: PriceLevel[] } {
  const n = bars.length;
  if (n < MIN_BARS_FOR_SWING || currentPrice <= 0) {
    return { resistances: [], supports: [] };
  }

  const window = n < 15 ? 1 : n < 40 ? 2 : 3;
  let totalVol = 0;
  for (const b of bars) totalVol += b.volume;
  const avgVol = totalVol / n;

  const candidates: SwingCandidate[] = [];

  for (let i = window; i < n - window; i++) {
    const bar = bars[i];
    let isHigh = true;
    let isLow = true;
    let strictlyHigher = false;
    let strictlyLower = false;

    for (let j = i - window; j <= i + window; j++) {
      if (j === i) continue;
      if (bars[j].high > bar.high) isHigh = false;
      else if (bars[j].high < bar.high) strictlyHigher = true;

      if (bars[j].low < bar.low) isLow = false;
      else if (bars[j].low > bar.low) strictlyLower = true;
    }

    const recencyWeight = 1 + 0.5 * (i / Math.max(1, n - 1));
    const volBoost = avgVol > 0 && bar.volume >= avgVol * 1.4 ? 1.25 : 1;
    const delivBoost = (bar.deliveryPct ?? 0) >= 55 ? 1.2 : 1;
    const weight = recencyWeight * volBoost * delivBoost;

    if (isHigh && strictlyHigher && bar.high > 0) {
      candidates.push({ index: i, price: bar.high, kind: "high", weight });
    }
    if (isLow && strictlyLower && bar.low > 0) {
      candidates.push({ index: i, price: bar.low, kind: "low", weight });
    }
  }

  // Always include overall period high / low if not already near the ends
  let maxBarIdx = 0;
  let minBarIdx = 0;
  for (let i = 1; i < n; i++) {
    if (bars[i].high > bars[maxBarIdx].high) maxBarIdx = i;
    if (bars[i].low < bars[minBarIdx].low) minBarIdx = i;
  }
  if (!candidates.some((c) => c.index === maxBarIdx && c.kind === "high")) {
    candidates.push({
      index: maxBarIdx,
      price: bars[maxBarIdx].high,
      kind: "high",
      weight: 1.35,
    });
  }
  if (!candidates.some((c) => c.index === minBarIdx && c.kind === "low")) {
    candidates.push({
      index: minBarIdx,
      price: bars[minBarIdx].low,
      kind: "low",
      weight: 1.35,
    });
  }

  // Sort candidates by price ascending and cluster adjacent levels within `tolerance`
  candidates.sort((a, b) => a.price - b.price);
  const clusters: SwingCandidate[][] = [];
  for (const c of candidates) {
    const lastCluster = clusters[clusters.length - 1];
    if (!lastCluster) {
      clusters.push([c]);
      continue;
    }
    const avgPrice =
      lastCluster.reduce((acc, x) => acc + x.price * x.weight, 0) /
      lastCluster.reduce((acc, x) => acc + x.weight, 0);
    if (Math.abs(c.price - avgPrice) <= tolerance) {
      lastCluster.push(c);
    } else {
      clusters.push([c]);
    }
  }

  // Evaluate each cluster's touches across all bars (spaced >= 2 bars apart)
  const scored: {
    price: number;
    touches: number;
    strength: number;
    highDelivTouches: number;
  }[] = [];

  for (const cluster of clusters) {
    const totalW = cluster.reduce((acc, x) => acc + x.weight, 0);
    const center = cluster.reduce((acc, x) => acc + x.price * x.weight, 0) / totalW;

    let touches = 0;
    let lastTouchIdx = -10;
    let highDelivTouches = 0;
    let maxRecency = 0;

    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (b.low - tolerance * 0.25 <= center && b.high + tolerance * 0.25 >= center) {
        if (i - lastTouchIdx >= 2) {
          touches++;
          lastTouchIdx = i;
          if ((b.deliveryPct ?? 0) >= 50) highDelivTouches++;
        }
        maxRecency = Math.max(maxRecency, i / Math.max(1, n - 1));
      }
    }

    const touchScore = Math.min(4, touches) * 18;
    const recencyScore = maxRecency * 16;
    const delivScore = Math.min(2, highDelivTouches) * 6;
    const strength = Math.min(100, Math.round(touchScore + recencyScore + delivScore));

    scored.push({
      price: roundPrice(center),
      touches: Math.max(1, touches),
      strength,
      highDelivTouches,
    });
  }

  const pickDistinct = (
    items: typeof scored,
    maxCount: number,
    isResistance: boolean
  ): PriceLevel[] => {
    // Prefer higher strength, breaking ties by proximity to currentPrice
    const ranked = items
      .slice()
      .sort(
        (a, b) =>
          b.strength - a.strength ||
          Math.abs(a.price - currentPrice) - Math.abs(b.price - currentPrice)
      );

    const chosen: typeof scored = [];
    for (const cand of ranked) {
      if (chosen.some((c) => Math.abs(c.price - cand.price) < tolerance)) continue;
      chosen.push(cand);
      if (chosen.length >= maxCount) break;
    }

    // Order closest to currentPrice first (R1 < R2 < R3; S1 > S2 > S3)
    chosen.sort((a, b) =>
      isResistance ? a.price - b.price : b.price - a.price
    );

    return chosen.map((item, idx) => {
      const tag = isResistance ? `Swing R${idx + 1}` : `Swing S${idx + 1}`;
      const shortTag = isResistance ? `SR${idx + 1}` : `SS${idx + 1}`;
      const detailParts = [`${item.touches} ${item.touches === 1 ? "touch" : "touches"}`];
      if (item.highDelivTouches > 0) {
        detailParts.push(`${item.highDelivTouches} high-deliv`);
      }
      return {
        id: `${isResistance ? "swing-r" : "swing-s"}-${idx + 1}`,
        group: isResistance ? "swing_r" : "swing_s",
        kind: isResistance ? "swing_r" : "swing_s",
        label: tag,
        shortLabel: shortTag,
        price: item.price,
        distancePct: pctDiff(item.price, currentPrice),
        side: isResistance ? "above" : "below",
        touches: item.touches,
        strength: item.strength,
        detail: detailParts.join(" · "),
      };
    });
  };

  const above = scored.filter((s) => s.price > currentPrice + tolerance * 0.2);
  const below = scored.filter((s) => s.price < currentPrice - tolerance * 0.2);

  return {
    resistances: pickDistinct(above, 3, true),
    supports: pickDistinct(below, 3, false),
  };
}

/**
 * Identifies up to 2 institutional cost-basis anchor levels using VWAP of sessions
 * with high relative volume and high delivery conviction (`DELIV_PER >= 50%`).
 */
function computeDeliveryAnchors(
  bars: OhlcBar[],
  currentPrice: number,
  tolerance: number
): PriceLevel[] {
  const candidates = bars.filter(
    (b) => !b.isIndex && (b.deliveryQty ?? 0) > 0 && (b.vwap ?? b.close) > 0
  );
  if (candidates.length === 0 || currentPrice <= 0) return [];

  const avgVol =
    candidates.reduce((acc, b) => acc + b.volume, 0) / candidates.length;

  const ranked = candidates
    .map((b, idx) => {
      const delivQty = b.deliveryQty ?? 0;
      const delivPct = b.deliveryPct ?? 0;
      const volRatio = avgVol > 0 ? b.volume / avgVol : 1;
      const anchorPrice = roundPrice(b.vwap && b.vwap > 0 ? b.vwap : b.close);
      const score =
        delivQty * (delivPct >= 50 ? 1.5 : 1) * Math.min(3, Math.max(0.5, volRatio));
      return {
        bar: b,
        idx,
        anchorPrice,
        delivQty,
        delivPct,
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  const picked: typeof ranked = [];
  for (const item of ranked) {
    if (picked.some((p) => Math.abs(p.anchorPrice - item.anchorPrice) < tolerance)) {
      continue;
    }
    picked.push(item);
    if (picked.length >= 2) break;
  }

  return picked.map((item, idx) => ({
    id: `del-anchor-${idx + 1}`,
    group: "delivery",
    kind: "delivery",
    label: idx === 0 ? "Delivery Anchor" : `Delivery Anchor ${idx + 1}`,
    shortLabel: idx === 0 ? "DEL VWAP" : `DEL${idx + 1}`,
    price: item.anchorPrice,
    distancePct: pctDiff(item.anchorPrice, currentPrice),
    side: classifySide(item.anchorPrice, currentPrice, tolerance * 0.25),
    detail: `${item.bar.label ?? item.bar.time} · ${item.delivPct.toFixed(1)}% del`,
  }));
}

export function computePriceLevels(
  security: SecurityRecord,
  bars: OhlcBar[]
): ComputedLevelsReport {
  const currentPrice =
    bars.length > 0 ? bars[bars.length - 1].close : security.close;
  const atr = computeAvgTrueRange(bars, 14);
  const tolerance = Math.max(currentPrice * 0.004, atr * 0.45, 0.05);

  const pivots = computeFloorPivots(bars);
  const swing = computeSwingLevels(bars, currentPrice, tolerance);
  const deliveryAnchors = computeDeliveryAnchors(bars, currentPrice, tolerance);

  const week52Levels: PriceLevel[] = [];
  if (security.high52w > 0) {
    week52Levels.push({
      id: "52w-high",
      group: "week52",
      kind: "week52_h",
      label: "52W High",
      shortLabel: "52W H",
      price: roundPrice(security.high52w),
      distancePct: pctDiff(security.high52w, currentPrice),
      side: classifySide(security.high52w, currentPrice, tolerance * 0.25),
      detail: "Exchange 52-week peak",
    });
  }
  if (security.low52w > 0) {
    week52Levels.push({
      id: "52w-low",
      group: "week52",
      kind: "week52_l",
      label: "52W Low",
      shortLabel: "52W L",
      price: roundPrice(security.low52w),
      distancePct: pctDiff(security.low52w, currentPrice),
      side: classifySide(security.low52w, currentPrice, tolerance * 0.25),
      detail: "Exchange 52-week trough",
    });
  }

  const pivotLevels: PriceLevel[] = [];
  if (pivots) {
    const entries: Array<{
      id: string;
      group: "pivots" | "cpr";
      kind: LevelKind;
      label: string;
      shortLabel: string;
      price: number;
      detail: string;
    }> = [
      {
        id: "piv-r3",
        group: "pivots",
        kind: "pivot_r",
        label: "Pivot R3",
        shortLabel: "R3",
        price: pivots.r3,
        detail: `From ${pivots.refDate}`,
      },
      {
        id: "piv-r2",
        group: "pivots",
        kind: "pivot_r",
        label: "Pivot R2",
        shortLabel: "R2",
        price: pivots.r2,
        detail: `From ${pivots.refDate}`,
      },
      {
        id: "piv-r1",
        group: "pivots",
        kind: "pivot_r",
        label: "Pivot R1",
        shortLabel: "R1",
        price: pivots.r1,
        detail: `From ${pivots.refDate}`,
      },
      {
        id: "cpr-tc",
        group: "cpr",
        kind: "cpr",
        label: "CPR Top",
        shortLabel: "TC",
        price: pivots.cprHigh,
        detail: `Width ${pivots.cprWidthPct.toFixed(2)}%`,
      },
      {
        id: "piv-p",
        group: "pivots",
        kind: "pivot",
        label: "Pivot (P)",
        shortLabel: "P",
        price: pivots.p,
        detail: `From ${pivots.refDate}`,
      },
      {
        id: "cpr-bc",
        group: "cpr",
        kind: "cpr",
        label: "CPR Bottom",
        shortLabel: "BC",
        price: pivots.cprLow,
        detail: `Width ${pivots.cprWidthPct.toFixed(2)}%`,
      },
      {
        id: "piv-s1",
        group: "pivots",
        kind: "pivot_s",
        label: "Pivot S1",
        shortLabel: "S1",
        price: pivots.s1,
        detail: `From ${pivots.refDate}`,
      },
      {
        id: "piv-s2",
        group: "pivots",
        kind: "pivot_s",
        label: "Pivot S2",
        shortLabel: "S2",
        price: pivots.s2,
        detail: `From ${pivots.refDate}`,
      },
      {
        id: "piv-s3",
        group: "pivots",
        kind: "pivot_s",
        label: "Pivot S3",
        shortLabel: "S3",
        price: pivots.s3,
        detail: `From ${pivots.refDate}`,
      },
    ];

    for (const e of entries) {
      if (e.price <= 0) continue;
      pivotLevels.push({
        id: e.id,
        group: e.group,
        kind: e.kind,
        label: e.label,
        shortLabel: e.shortLabel,
        price: e.price,
        distancePct: pctDiff(e.price, currentPrice),
        side: classifySide(e.price, currentPrice, tolerance * 0.25),
        detail: e.detail,
      });
    }
  }

  const allLevels = [
    ...swing.resistances,
    ...swing.supports,
    ...deliveryAnchors,
    ...pivotLevels,
    ...week52Levels,
  ].sort((a, b) => b.price - a.price);

  // Nearest actionable Resistance above CMP and Support below CMP
  // Prefer Swing S/R when available, otherwise Pivot R1/S1
  const actionableRPool =
    swing.resistances.length > 0
      ? swing.resistances
      : pivotLevels.filter((l) => l.group === "pivots" && l.price > currentPrice);
  const actionableSPool =
    swing.supports.length > 0
      ? swing.supports
      : pivotLevels.filter((l) => l.group === "pivots" && l.price < currentPrice);

  const nearestResistance =
    actionableRPool
      .filter((l) => l.price > currentPrice)
      .sort((a, b) => a.price - b.price)[0] ?? null;

  const nearestSupport =
    actionableSPool
      .filter((l) => l.price < currentPrice)
      .sort((a, b) => b.price - a.price)[0] ?? null;

  let riskRewardRatio: number | null = null;
  if (nearestResistance && nearestSupport) {
    const reward = nearestResistance.price - currentPrice;
    const risk = currentPrice - nearestSupport.price;
    if (reward > 0 && risk > 0) {
      riskRewardRatio = Number((reward / risk).toFixed(2));
    }
  }

  return {
    currentPrice,
    barCount: bars.length,
    swingAvailable: bars.length >= MIN_BARS_FOR_SWING,
    minBarsForSwing: MIN_BARS_FOR_SWING,
    atr: roundPrice(atr),
    tolerance: roundPrice(tolerance),
    pivots,
    swingResistances: swing.resistances,
    swingSupports: swing.supports,
    deliveryAnchors,
    week52Levels,
    allLevels,
    nearestResistance,
    nearestSupport,
    riskRewardRatio,
  };
}
