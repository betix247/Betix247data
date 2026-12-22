import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "../auth";
import { buildFollowUp } from "./follow-up";

export async function GET(request: NextRequest) {
  const user = await requireAdmin(request);
  if (user instanceof NextResponse) return user;
  const daysValue = request.nextUrl.searchParams.get("days") || "7";
  const search = (request.nextUrl.searchParams.get("search") || "").trim().toLowerCase();
  if (!["7", "15", "30", "60", "90"].includes(daysValue) || search.length > 100) {
    return NextResponse.json({ error: "Invalid follow-up filters." }, { status: 400 });
  }
  try {
    const result = await buildFollowUp(user.supabase, Number(daysValue));
    return NextResponse.json({
      startDate: result.startDate,
      endDate: result.endDate,
      rows: search ? result.rows.filter((row) => row.username.toLowerCase().includes(search)) : result.rows,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    console.error("Supabase follow-up report failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not load follow-up clients." }, { status: 503 });
  }
}
