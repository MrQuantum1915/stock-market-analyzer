import { NextResponse } from "next/server";
import { fetchNseBhavcopyRange } from "@/lib/bhavcopy/nse-fetch";

export const maxDuration = 60;

interface FetchRangeRequestBody {
  startDate?: unknown;
  endDate?: unknown;
  skipWeekends?: unknown;
  skipHolidayCheck?: unknown;
  skipDates?: unknown;
  saveToDisk?: unknown;
  overwriteCache?: unknown;
}

let inFlightFetch = false;

export async function POST(request: Request) {
  if (inFlightFetch) {
    return NextResponse.json(
      { error: "An NSE archive fetch is already in progress. Please wait." },
      { status: 429, headers: { "Retry-After": "1" } }
    );
  }

  let body: FetchRangeRequestBody;
  try {
    body = (await request.json()) as FetchRangeRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const startDate = typeof body.startDate === "string" ? body.startDate : "";
  const endDate = typeof body.endDate === "string" ? body.endDate : "";
  if (!startDate || !endDate) {
    return NextResponse.json(
      { error: "Both startDate and endDate (YYYY-MM-DD) are required." },
      { status: 400 }
    );
  }

  const skipDates = Array.isArray(body.skipDates)
    ? body.skipDates.filter((d): d is string => typeof d === "string")
    : [];

  inFlightFetch = true;

  try {
    const result = await fetchNseBhavcopyRange({
      startDate,
      endDate,
      skipWeekends:
        typeof body.skipWeekends === "boolean" ? body.skipWeekends : true,
      skipHolidayCheck:
        typeof body.skipHolidayCheck === "boolean"
          ? body.skipHolidayCheck
          : false,
      skipDates,
      saveToDisk:
        typeof body.saveToDisk === "boolean" ? body.saveToDisk : true,
      overwriteCache:
        typeof body.overwriteCache === "boolean" ? body.overwriteCache : false,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch Bhavcopy range.",
      },
      { status: 400 }
    );
  } finally {
    inFlightFetch = false;
  }
}
