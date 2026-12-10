import type { OhlcBar } from "../bhavcopy/types";

export type IndicatorPlacement = "overlay" | "oscillator";

export type IndicatorCategory =
  | "Trend"
  | "Volatility"
  | "Momentum"
  | "Volume"
  | "Custom";

export type IndicatorParamValues = Record<string, number>;

export interface IndicatorParamSpec {
  key: string;
  label: string;
  shortLabel?: string;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}

export interface IndicatorPreset {
  label: string;
  values: IndicatorParamValues;
}

export interface IndicatorColorPair {
  light: string;
  dark: string;
}

export interface OverlayInstance {
  instanceId: string;
  indicatorId: string;
  params: IndicatorParamValues;
  colorIndex: number;
}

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

export interface IndicatorComputeContext {
  seriesId?: string;
  color?: IndicatorColorPair;
}

export interface IndicatorDefinition {
  id: string;
  name: string;
  shortName: string;
  placement: IndicatorPlacement;
  category: IndicatorCategory;
  minBars: number;
  swatchLight?: string;
  swatchDark?: string;
  palette?: IndicatorColorPair[];
  allowMultiple?: boolean;
  maxInstances?: number;
  defaultSequence?: IndicatorParamValues[];
  summary: string;
  howToRead: string;
  formula: string;
  defaultEnabled?: boolean;
  params?: IndicatorParamSpec[];
  presets?: IndicatorPreset[];
  validateParams?: (next: IndicatorParamValues) => IndicatorParamValues;
  getName?: (params: IndicatorParamValues) => string;
  getShortName?: (params: IndicatorParamValues) => string;
  getMinBars?: (params: IndicatorParamValues) => number;
  getFormula?: (params: IndicatorParamValues) => string;
  compute: (
    bars: OhlcBar[],
    isDark: boolean,
    params: IndicatorParamValues,
    ctx?: IndicatorComputeContext
  ) => IndicatorSeriesOutput[];
}
