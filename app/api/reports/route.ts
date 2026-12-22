import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../auth";
import { buildReport, reportDates } from "./report-data";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const dates = reportDates(request.url);
  if (!dates) {
    return NextResponse.json({ error: "Choose a valid range of up to 366 days." }, { status: 400 });
  }
  try {
    const rows = await buildReport(user.supabase, dates.startDate, dates.endDate, dates.start, dates.dayCount);
    return NextResponse.json({ rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("Supabase report failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not load report totals." }, { status: 503 });
  }
}
