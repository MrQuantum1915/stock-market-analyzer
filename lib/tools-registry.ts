export interface SuiteToolDefinition {
  id: string;
  name: string;
  shortName: string;
  href: string;
  description: string;
  category: "Market Data" | "Analytics";
}

export const SUITE_TOOLS: SuiteToolDefinition[] = [
  {
    id: "bhavcopy",
    name: "Bhavcopy Analyser",
    shortName: "Bhavcopy",
    href: "/tools/bhavcopy",
    description:
      "Daily NSE PR archive parser, candlestick charts, drawing tools, technical indicators, market breadth, and corporate filings.",
    category: "Market Data",
  },
];
