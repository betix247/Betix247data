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
  const customStartDate = request.nextUrl.searchParams.get("startDate") || "";
  const bankId = request.nextUrl.searchParams.get("bankId") || "";
  const search = (request.nextUrl.searchParams.get("search") || "").trim();
  if (!/^\d{1,5}$/.test(pageValue) || !allowedPageSizes.has(pageSizeValue) || !allowedDays.has(daysValue)) {
    return NextResponse.json({ error: "Invalid deposit list filters." }, { status: 400 });
  }
  if (bankId && !userIdPattern.test(bankId)) {
    return NextResponse.json({ error: "Invalid bank filter." }, { status: 400 });
  }
  if (search.length > 100 || (search && !/^[\p{L}\p{N} _@.+#-]+$/u.test(search))) {
    return NextResponse.json({ error: "Invalid search text." }, { status: 400 });
  }
  const parsedEndDate = new Date(`${endDate}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate.startsWith("0000-") ||
      Number.isNaN(parsedEndDate.getTime()) || parsedEndDate.toISOString().slice(0, 10) !== endDate) {
    return NextResponse.json({ error: "Invalid deposit end date." }, { status: 400 });
  }
  const parsedStartDate = customStartDate ? new Date(`${customStartDate}T00:00:00.000Z`) : null;
  if (parsedStartDate && (!/^\d{4}-\d{2}-\d{2}$/.test(customStartDate) || customStartDate.startsWith("0000-") ||
      Number.isNaN(parsedStartDate.getTime()) || parsedStartDate.toISOString().slice(0, 10) !== customStartDate ||
      customStartDate > endDate)) {
    return NextResponse.json({ error: "Invalid deposit start date." }, { status: 400 });
  }
  const startDate = parsedStartDate || new Date(parsedEndDate);
  if (!parsedStartDate) startDate.setUTCDate(startDate.getUTCDate() - Number(daysValue) + 1);
  const page = Number(pageValue);
  const pageSize = Number(pageSizeValue);
  const offset = page * pageSize;
  let query = user.supabase.from("deposits")
    .select("id,deposit_date,bank_id,bank_short_name,username,amount,utr_number,remark,done_by,created_at", { count: "exact" })
    .gte("deposit_date", startDate.toISOString().slice(0, 10))
    .lte("deposit_date", endDate);
  if (bankId) query = query.eq("bank_id", bankId);
  if (search) {
    const pattern = search.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
    query = query.or(`username.ilike.%${pattern}%,utr_number.ilike.%${pattern}%`);
  }
  const { data, error, count } = await query
    .order("deposit_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + pageSize - 1);
  if (error || count === null || !data) {
    console.error("Supabase deposit list failed.", error?.code);
    return NextResponse.json({ error: "Could not load deposit entries." }, { status: 503 });
  }
  return NextResponse.json(
    {
      deposits: data,
      total: count,
      startDate: startDate.toISOString().slice(0, 10),
      endDate,
      hasMore: offset + data.length < count,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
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
    !("bank_id" in body) || typeof body.bank_id !== "string" ||
    !("client_id" in body) || typeof body.client_id !== "string" ||
    !("username" in body) || typeof body.username !== "string" ||
    !("amount" in body) || typeof body.amount !== "string" ||
    !("utr" in body) || typeof body.utr !== "string" ||
    !("remark" in body) || typeof body.remark !== "string"
  ) {
    return NextResponse.json({ error: "Invalid deposit details." }, { status: 400 });
  }
  const date = body.date;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  const username = body.username.trim();
  const utr = body.utr.trim();
  const remark = body.remark.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000-") || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return NextResponse.json({ error: "Enter a valid deposit date." }, { status: 400 });
  }
  if (!userIdPattern.test(body.bank_id) || !userIdPattern.test(body.client_id)) {
    return NextResponse.json({ error: "Select a valid bank and client." }, { status: 400 });
  }
  if (!username || username.length > 100 || !utr || utr.length > 200 || remark.length > 2000) {
    return NextResponse.json({ error: "Enter a username and UTR number within the allowed limits." }, { status: 400 });
  }
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(body.amount) || !/[1-9]/.test(body.amount)) {
    return NextResponse.json({ error: "Enter a valid amount greater than zero, with up to two decimal places." }, { status: 400 });
  }
  const [{ data: bank, error: bankError }, { data: client, error: clientError }] = await Promise.all([
    user.supabase.from("bank_records").select("id,short_name").eq("id", body.bank_id).ilike("Status", "active").maybeSingle(),
    user.supabase.from("clients").select("id,username").eq("id", body.client_id).eq("is_active", true).maybeSingle(),
  ]);
  if (bankError || clientError) {
    console.error("Supabase deposit reference lookup failed.", bankError?.code || clientError?.code);
    return NextResponse.json({ error: "Could not verify the selected bank or client." }, { status: 503 });
  }
  if (!bank) {
    return NextResponse.json({ error: "The selected bank is no longer active. Refresh and select an active bank." }, { status: 400 });
  }
  if (!client || client.username.toLowerCase() !== username.toLowerCase()) {
    return NextResponse.json({ error: "Choose the client from the suggestions again." }, { status: 400 });
  }
  const { error } = await user.supabase.from("deposits").insert({
    deposit_date: date,
    bank_id: bank.id,
    bank_short_name: bank.short_name,
    username: client.username,
    amount: body.amount,
    utr_number: utr,
    remark: remark || null,
    done_by_user_id: user.userId,
    done_by: user.username,
  });
  if (error) {
    console.error("Supabase deposit insert failed.", error.code);
    return NextResponse.json({ error: "Could not confirm the deposit was saved. Check database entries before retrying." }, { status: 503 });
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
    !("bank_id" in body) || typeof body.bank_id !== "string" || !userIdPattern.test(body.bank_id) ||
    !("username" in body) || typeof body.username !== "string" ||
    !("amount" in body) || typeof body.amount !== "string" ||
    !("utr" in body) || typeof body.utr !== "string" ||
    !("remark" in body) || typeof body.remark !== "string"
  ) {
    return NextResponse.json({ error: "Invalid deposit details." }, { status: 400 });
  }
  const parsedDate = new Date(`${body.date}T00:00:00.000Z`);
  const username = body.username.trim();
  const utr = body.utr.trim();
  const remark = body.remark.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) || body.date.startsWith("0000-") ||
      Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== body.date) {
    return NextResponse.json({ error: "Enter a valid deposit date." }, { status: 400 });
  }
  if (!username || username.length > 100 || !utr || utr.length > 200 || remark.length > 2000) {
    return NextResponse.json({ error: "Enter valid username, UTR and remark." }, { status: 400 });
  }
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(body.amount) || !/[1-9]/.test(body.amount)) {
    return NextResponse.json({ error: "Enter a valid amount greater than zero, with up to two decimal places." }, { status: 400 });
  }
  const [{ data: bank, error: bankError }, { data: client, error: clientError }] = await Promise.all([
    user.supabase.from("bank_records").select("id,short_name").eq("id", body.bank_id).maybeSingle(),
    user.supabase.from("clients").select("id,username").eq("is_active", true).ilike("username", username).maybeSingle(),
  ]);
  if (bankError || clientError) {
    console.error("Supabase deposit edit reference lookup failed.", bankError?.code || clientError?.code);
    return NextResponse.json({ error: "Could not verify the selected bank or client." }, { status: 503 });
  }
  if (!bank) return NextResponse.json({ error: "Bank not found." }, { status: 404 });
  if (!client || client.username.toLowerCase() !== username.toLowerCase()) {
    return NextResponse.json({ error: "Choose the client from the suggestions again." }, { status: 400 });
  }
  const { data, error } = await user.supabase.from("deposits").update({
    deposit_date: body.date,
    bank_id: bank.id,
    bank_short_name: bank.short_name,
    username: client.username,
    amount: body.amount,
    utr_number: utr,
    remark: remark || null,
  }).eq("id", body.id).select("id");
  if (error) {
    console.error("Supabase deposit update failed.", error.code);
    if (error.code === "42501") {
      return NextResponse.json({ error: "Deposit edit permission is missing in the database. Grant UPDATE on the deposit fields." }, { status: 503 });
    }
    return NextResponse.json({ error: "Could not update deposit entry." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "Deposit entry not found." }, { status: 404 });
  return NextResponse.json({ updated: true });
}
