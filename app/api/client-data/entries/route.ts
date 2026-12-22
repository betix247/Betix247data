import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../auth";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const username = (request.nextUrl.searchParams.get("username") || "").trim();
  const type = request.nextUrl.searchParams.get("type") || "";
  if (!username || username.length > 100 || !["deposit", "withdrawal", "bonus"].includes(type)) {
    return NextResponse.json({ error: "Invalid client entry request." }, { status: 400 });
  }
  if (type === "deposit") {
    const { data, error } = await user.supabase.from("deposits")
      .select("id,deposit_date,bank_short_name,username,amount,utr_number,remark,done_by")
      .ilike("username", username)
      .order("deposit_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Supabase client deposit detail failed.", error.code);
      return NextResponse.json({ error: "Could not load deposit entries." }, { status: 503 });
    }
    return NextResponse.json({ entries: data }, { headers: { "Cache-Control": "no-store" } });
  }
  if (type === "withdrawal") {
    const { data, error } = await user.supabase.from("withdrawals")
    .select("id,withdrawal_date,bank_short_name,username,amount,utr_number,remark,status,done_by")
    .ilike("username", username)
    .order("withdrawal_date", { ascending: false })
    .order("created_at", { ascending: false });
    if (error) {
      console.error("Supabase client withdrawal detail failed.", error.code);
      return NextResponse.json({ error: "Could not load withdrawal entries." }, { status: 503 });
    }
    return NextResponse.json({ entries: data }, { headers: { "Cache-Control": "no-store" } });
  }
  const { data, error } = await user.supabase.from("bonuses")
    .select("id,bonus_date,username,amount,remark,done_by")
    .ilike("username", username)
    .order("bonus_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Supabase client bonus detail failed.", error.code);
    return NextResponse.json({ error: "Could not load bonus entries." }, { status: 503 });
  }
  return NextResponse.json({ entries: data }, { headers: { "Cache-Control": "no-store" } });
}
