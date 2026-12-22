import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../auth";
import { buildClientData } from "./client-data";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const search = (request.nextUrl.searchParams.get("search") || "").trim().toLowerCase();
  if (search.length > 100) return NextResponse.json({ error: "Invalid client search." }, { status: 400 });
  try {
    const rows = await buildClientData(user.supabase);
    return NextResponse.json(
      { rows: search ? rows.filter((row) => row.username.toLowerCase().includes(search)) : rows },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (cause) {
    console.error("Supabase client report failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not load client report." }, { status: 503 });
  }
}
