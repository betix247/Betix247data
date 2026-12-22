import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../auth";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const includeInactive = request.nextUrl.searchParams.get("includeInactive") === "1";
  const banks: { id: string; short_name: string }[] = [];
  let offset = 0;
  while (true) {
    let query = user.supabase.from("bank_records")
      .select("id,short_name", { count: "exact" });
    if (!includeInactive) query = query.ilike("Status", "active");
    const { data, error, count } = await query.order("short_name").order("id").range(offset, offset + 499);
    if (error || count === null || !data || (data.length === 0 && offset < count)) {
      console.error("Supabase bank options lookup failed.", error?.code);
      return NextResponse.json({ error: "Could not load banks. Check the bank table and server permissions." }, { status: 503 });
    }
    banks.push(...data);
    offset += data.length;
    if (offset >= count) break;
  }
  return NextResponse.json({ banks }, { headers: { "Cache-Control": "no-store" } });
}
