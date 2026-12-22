import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, userIdPattern } from "../auth";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  const search = (request.nextUrl.searchParams.get("search") || "").trim();
  const mobileFilter = request.nextUrl.searchParams.get("mobile") || "";
  const pageValue = request.nextUrl.searchParams.get("page") || "0";
  if (!/^\d{1,5}$/.test(pageValue) || search.length > 100 || !["", "missing", "added"].includes(mobileFilter)) {
    return NextResponse.json({ error: "Invalid client list filters." }, { status: 400 });
  }
  const offset = Number(pageValue) * 50;
  let query = admin.supabase.from("clients")
    .select("id,username,mobile_number,remark,is_active,created_at,updated_at", { count: "exact" });
  if (search) query = query.ilike("username", `%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`);
  if (mobileFilter === "missing") query = query.is("mobile_number", null);
  if (mobileFilter === "added") query = query.not("mobile_number", "is", null);
  const { data, error, count } = await query.order("username").order("id").range(offset, offset + 50);
  if (error || count === null || !data) {
    console.error("Supabase client list failed.", error?.code);
    return NextResponse.json({ error: "Could not load clients." }, { status: 503 });
  }
  return NextResponse.json(
    { clients: data.slice(0, 50), hasMore: data.length > 50, total: count },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (
    !body || typeof body !== "object" ||
    !("username" in body) || typeof body.username !== "string" ||
    !("mobile_number" in body) || typeof body.mobile_number !== "string" ||
    !("remark" in body) || typeof body.remark !== "string"
  ) {
    return NextResponse.json({ error: "Invalid client details." }, { status: 400 });
  }
  const username = body.username.trim();
  const mobileNumber = body.mobile_number.trim();
  const remark = body.remark.trim();
  if (!username || username.length > 100) {
    return NextResponse.json({ error: "Username must contain 1 to 100 characters." }, { status: 400 });
  }
  if (mobileNumber && !/^\d{7,15}$/.test(mobileNumber)) {
    return NextResponse.json({ error: "Mobile number must contain 7 to 15 digits." }, { status: 400 });
  }
  if (remark.length > 2000) {
    return NextResponse.json({ error: "Remark must contain at most 2000 characters." }, { status: 400 });
  }
  const { error } = await admin.supabase.from("clients").insert({
    username,
    mobile_number: mobileNumber || null,
    remark: remark || null,
    is_active: true,
  });
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "This client username already exists." }, { status: 409 });
    console.error("Supabase client creation failed.", error.code);
    return NextResponse.json({ error: "Could not add client." }, { status: 503 });
  }
  return NextResponse.json({ created: true }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (
    !body || typeof body !== "object" ||
    !("id" in body) || typeof body.id !== "string" || !userIdPattern.test(body.id)
  ) {
    return NextResponse.json({ error: "Invalid client details." }, { status: 400 });
  }
  if ("is_active" in body && Object.keys(body).length === 2) {
    if (typeof body.is_active !== "boolean") return NextResponse.json({ error: "Invalid client status." }, { status: 400 });
    const { data, error } = await admin.supabase.from("clients").update({ is_active: body.is_active }).eq("id", body.id).select("id");
    if (error) {
      console.error("Supabase client status update failed.", error.code);
      return NextResponse.json({ error: "Could not update client status." }, { status: 503 });
    }
    if (!data.length) return NextResponse.json({ error: "Client not found." }, { status: 404 });
    return NextResponse.json({ updated: true });
  }
  if (
    !("username" in body) || typeof body.username !== "string" ||
    !("mobile_number" in body) || typeof body.mobile_number !== "string" ||
    !("remark" in body) || typeof body.remark !== "string"
  ) {
    return NextResponse.json({ error: "Invalid client details." }, { status: 400 });
  }
  const username = body.username.trim();
  const mobileNumber = body.mobile_number.trim();
  const remark = body.remark.trim();
  if (!username || username.length > 100 || (mobileNumber && !/^\d{7,15}$/.test(mobileNumber)) || remark.length > 2000) {
    return NextResponse.json({ error: "Enter a valid username, mobile number and remark." }, { status: 400 });
  }
  const { data, error } = await admin.supabase.from("clients").update({
    username,
    mobile_number: mobileNumber || null,
    remark: remark || null,
  }).eq("id", body.id).select("id");
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "This client username already exists." }, { status: 409 });
    console.error("Supabase client update failed.", error.code);
    return NextResponse.json({ error: "Could not update client." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "Client not found." }, { status: 404 });
  return NextResponse.json({ updated: true });
}
