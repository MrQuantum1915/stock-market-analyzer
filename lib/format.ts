export function fmtPrice(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return val.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtPct(val: number | null | undefined, signed = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const prefix = signed && val > 0 ? "+" : "";
  return `${prefix}${val.toFixed(2)}%`;
}

export function fmtCr(valCr: number | null | undefined): string {
  if (valCr === null || valCr === undefined || !Number.isFinite(valCr) || valCr <= 0)
    return "—";
  if (valCr >= 100000) return `${(valCr / 100000).toFixed(2)}L Cr`;
  if (valCr >= 1000)
    return `${valCr.toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;
  if (valCr >= 10) return `${valCr.toFixed(1)} Cr`;
  return `${valCr.toFixed(2)} Cr`;
}

export function fmtCompactQty(qty: number | null | undefined): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty) || qty <= 0)
    return "—";
  if (qty >= 1e7) return `${(qty / 1e7).toFixed(2)} Cr`;
  if (qty >= 1e5) return `${(qty / 1e5).toFixed(2)} L`;
  if (qty >= 1e3) return `${(qty / 1e3).toFixed(1)} K`;
  return qty.toLocaleString("en-IN");
}
