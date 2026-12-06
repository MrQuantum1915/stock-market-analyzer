import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: "MarketBench - NSE Market Tools",
  description:
    "Modular Indian equity analysis suite featuring the NSE Bhavcopy Analyser",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans selection:bg-zinc-900 selection:text-white dark:selection:bg-white dark:selection:text-black">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
