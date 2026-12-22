import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../auth";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const search = (request.nextUrl.searchParams.get("search") || "").trim();
  if (search.length > 100) {
    return NextResponse.json({ error: "Invalid client search." }, { status: 400 });
  }
  let query = user.supabase.from("clients").select("id,username").eq("is_active", true).order("username").order("id").limit(20);
  if (search) query = query.ilike("username", `%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`);
  const { data, error } = await query;
  if (error) {
    console.error("Supabase client options failed.", error.code);
    return NextResponse.json({ error: "Could not load client suggestions. Run the clients table SQL and permissions." }, { status: 503 });
  }
  return NextResponse.json({ clients: data }, { headers: { "Cache-Control": "no-store" } });
}
