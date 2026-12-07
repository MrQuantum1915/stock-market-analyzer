import { NextResponse } from "next/server";
import { fetchNseBhavcopyRange } from "@/lib/bhavcopy/nse-fetch";

interface FetchRangeRequestBody {
  startDate?: unknown;
  endDate?: unknown;
  skipWeekends?: unknown;
  skipDates?: unknown;
  saveToDisk?: unknown;
  overwriteCache?: unknown;
}

let inFlightFetch = false;
let lastRemoteFetchAt = 0;
const MIN_COOLDOWN_MS = 1500;

export async function POST(request: Request) {
  if (inFlightFetch) {
    return NextResponse.json(
      { error: "An NSE archive fetch is already in progress. Please wait." },
      { status: 429 }
    );
  }

  const now = Date.now();
  if (now - lastRemoteFetchAt < MIN_COOLDOWN_MS) {
    return NextResponse.json(
      { error: "Please wait a moment before starting another NSE fetch." },
      { status: 429, headers: { "Retry-After": "2" } }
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
  lastRemoteFetchAt = now;

  try {
    const result = await fetchNseBhavcopyRange({
      startDate,
      endDate,
      skipWeekends:
        typeof body.skipWeekends === "boolean" ? body.skipWeekends : true,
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
