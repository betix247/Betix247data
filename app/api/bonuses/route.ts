import { NextRequest, NextResponse } from "next/server";
import { requireUser, userIdPattern } from "../auth";

const allowedDays = new Set(["1", "3", "7", "15", "30"]);
const allowedPageSizes = new Set(["10", "25", "50", "100"]);

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const pageValue = request.nextUrl.searchParams.get("page") || "0";
  const pageSizeValue = request.nextUrl.searchParams.get("pageSize") || "10";
  const daysValue = request.nextUrl.searchParams.get("days") || "1";
  const endDate = request.nextUrl.searchParams.get("endDate") || "";
  const clientId = request.nextUrl.searchParams.get("clientId") || "";
  const search = (request.nextUrl.searchParams.get("search") || "").trim();
  if (!/^\d{1,5}$/.test(pageValue) || !allowedPageSizes.has(pageSizeValue) || !allowedDays.has(daysValue) ||
      search.length > 100 || (clientId && !userIdPattern.test(clientId))) {
    return NextResponse.json({ error: "Invalid bonus list filters." }, { status: 400 });
  }
  const parsedEndDate = new Date(`${endDate}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate.startsWith("0000-") ||
      Number.isNaN(parsedEndDate.getTime()) || parsedEndDate.toISOString().slice(0, 10) !== endDate) {
    return NextResponse.json({ error: "Invalid bonus end date." }, { status: 400 });
  }
  const startDate = new Date(parsedEndDate);
  startDate.setUTCDate(startDate.getUTCDate() - Number(daysValue) + 1);
  const page = Number(pageValue);
  const pageSize = Number(pageSizeValue);
  const offset = page * pageSize;
  let query = user.supabase.from("bonuses")
    .select("id,bonus_date,client_id,username,amount,remark,done_by,created_at", { count: "exact" })
    .gte("bonus_date", startDate.toISOString().slice(0, 10))
    .lte("bonus_date", endDate);
  if (clientId) query = query.eq("client_id", clientId);
  if (search) query = query.ilike("username", `%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`);
  const { data, error, count } = await query
    .order("bonus_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + pageSize - 1);
  if (error || count === null || !data) {
    console.error("Supabase bonus list failed.", error?.code);
    return NextResponse.json({ error: "Could not load bonus entries." }, { status: 503 });
  }
  return NextResponse.json({
    bonuses: data,
    total: count,
    startDate: startDate.toISOString().slice(0, 10),
    endDate,
    hasMore: offset + data.length < count,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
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
    !("date" in body) || typeof body.date !== "string" ||
    !("client_id" in body) || typeof body.client_id !== "string" ||
    !("username" in body) || typeof body.username !== "string" ||
    !("amount" in body) || typeof body.amount !== "string" ||
    !("remark" in body) || typeof body.remark !== "string"
  ) {
    return NextResponse.json({ error: "Invalid bonus details." }, { status: 400 });
  }
  const parsedDate = new Date(`${body.date}T00:00:00.000Z`);
  const username = body.username.trim();
  const remark = body.remark.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) || body.date.startsWith("0000-") ||
      Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== body.date) {
    return NextResponse.json({ error: "Enter a valid bonus date." }, { status: 400 });
  }
  if (!userIdPattern.test(body.client_id) || !username || username.length > 100) {
    return NextResponse.json({ error: "Choose a client from the suggestions." }, { status: 400 });
  }
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(body.amount) || !/[1-9]/.test(body.amount)) {
    return NextResponse.json({ error: "Enter a valid amount greater than zero, with up to two decimal places." }, { status: 400 });
  }
  if (remark.length > 2000) {
    return NextResponse.json({ error: "Remark must contain at most 2000 characters." }, { status: 400 });
  }
  const { data: client, error: clientError } = await user.supabase.from("clients")
    .select("id,username").eq("id", body.client_id).eq("is_active", true).maybeSingle();
  if (clientError) {
    console.error("Supabase bonus client lookup failed.", clientError.code);
    return NextResponse.json({ error: "Could not verify the client." }, { status: 503 });
  }
  if (!client || client.username.toLowerCase() !== username.toLowerCase()) {
    return NextResponse.json({ error: "Choose the client from the suggestions again." }, { status: 400 });
  }
  const { error } = await user.supabase.from("bonuses").insert({
    bonus_date: body.date,
    client_id: client.id,
    username: client.username,
    amount: body.amount,
    remark: remark || null,
    done_by_user_id: user.userId,
    done_by: user.username,
  });
  if (error) {
    console.error("Supabase bonus insert failed.", error.code);
    return NextResponse.json({ error: "Could not save the bonus. Run the bonuses table SQL and permissions." }, { status: 503 });
  }
  return NextResponse.json({ saved: true }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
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
    !("id" in body) || typeof body.id !== "string" || !userIdPattern.test(body.id) ||
    !("date" in body) || typeof body.date !== "string" ||
    !("client_id" in body) || typeof body.client_id !== "string" || !userIdPattern.test(body.client_id) ||
    !("username" in body) || typeof body.username !== "string" ||
    !("amount" in body) || typeof body.amount !== "string" ||
    !("remark" in body) || typeof body.remark !== "string"
  ) {
    return NextResponse.json({ error: "Invalid bonus details." }, { status: 400 });
  }
  const parsedDate = new Date(`${body.date}T00:00:00.000Z`);
  const username = body.username.trim();
  const remark = body.remark.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) || body.date.startsWith("0000-") ||
      Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== body.date) {
    return NextResponse.json({ error: "Enter a valid bonus date." }, { status: 400 });
  }
  if (!username || username.length > 100 || remark.length > 2000 ||
      !/^\d{1,12}(?:\.\d{1,2})?$/.test(body.amount) || !/[1-9]/.test(body.amount)) {
    return NextResponse.json({ error: "Enter valid client, amount and remark." }, { status: 400 });
  }
  const { data: client, error: clientError } = await user.supabase.from("clients")
    .select("id,username").eq("id", body.client_id).eq("is_active", true).maybeSingle();
  if (clientError) {
    console.error("Supabase bonus edit client lookup failed.", clientError.code);
    return NextResponse.json({ error: "Could not verify the client." }, { status: 503 });
  }
  if (!client || client.username.toLowerCase() !== username.toLowerCase()) {
    return NextResponse.json({ error: "Choose the client from the suggestions again." }, { status: 400 });
  }
  const { data, error } = await user.supabase.from("bonuses").update({
    bonus_date: body.date,
    client_id: client.id,
    username: client.username,
    amount: body.amount,
    remark: remark || null,
  }).eq("id", body.id).select("id");
  if (error) {
    console.error("Supabase bonus update failed.", error.code);
    return NextResponse.json({ error: "Could not update bonus entry." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "Bonus entry not found." }, { status: 404 });
  return NextResponse.json({ updated: true });
}
