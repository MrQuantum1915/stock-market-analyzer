import type { OhlcBar } from "../bhavcopy/types";

export type IndicatorPlacement = "overlay" | "oscillator";

export type IndicatorCategory =
  | "Trend"
  | "Volatility"
  | "Momentum"
  | "Volume"
  | "Custom";

export interface IndicatorLinePoint {
  time: string;
  value: number;
  color?: string;
}

export interface IndicatorReferenceLine {
  price: number;
  title: string;
  tone: "bull" | "bear" | "neutral";
}

export interface IndicatorSeriesOutput {
  id: string;
  label: string;
  kind: "line" | "histogram";
  colorLight: string;
  colorDark: string;
  lineStyle?: "solid" | "dashed" | "dotted";
  lineWidth?: 1 | 2;
  showInLegend?: boolean;
  data: IndicatorLinePoint[];
  referenceLines?: IndicatorReferenceLine[];
}

export interface IndicatorDefinition {
  id: string;
  name: string;
  shortName: string;
  placement: IndicatorPlacement;
  category: IndicatorCategory;
  minBars: number;
  summary: string;
  howToRead: string;
  formula: string;
  defaultEnabled?: boolean;
  compute: (bars: OhlcBar[], isDark: boolean) => IndicatorSeriesOutput[];
}
