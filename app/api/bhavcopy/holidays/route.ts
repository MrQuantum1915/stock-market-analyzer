import { NextResponse } from "next/server";
import { fetchNseTradingHolidays } from "@/lib/bhavcopy/nse-fetch";

export const maxDuration = 15;

export async function GET(request: Request) {
  void request.url;
  try {
    const holidays = await fetchNseTradingHolidays();
    return NextResponse.json({ holidays });
  } catch {
    return NextResponse.json({ holidays: [] });
  }
}
