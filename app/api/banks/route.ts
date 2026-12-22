import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, requireUser, userIdPattern } from "../auth";

const bankColumns = "id,short_name,bank_name,holder_name,account_number,ifsc_code,buy_date,start_date,end_date,vendor_name,rent,opening_balance,banking_username,banking_password,card_number,card_expiry,atm_pin,atm_cvv,upi_pin,login_pin,t_pin,created_at,Status";

export async function GET(request: NextRequest) {
  const actor = await requireUser(request);
  if (actor instanceof NextResponse) return actor;
  const pageValue = request.nextUrl.searchParams.get("page") || "0";
  if (!/^\d{1,5}$/.test(pageValue)) {
    return NextResponse.json({ error: "Invalid page." }, { status: 400 });
  }
  const offset = Number(pageValue) * 25;
  const canManage = actor.role === "admin";
  const columns = canManage
    ? bankColumns
    : "id,short_name,bank_name,holder_name,account_number,ifsc_code,buy_date,start_date,end_date,vendor_name,rent,opening_balance,banking_username,banking_password,card_number,card_expiry,atm_pin,atm_cvv,upi_pin,login_pin,t_pin,created_at,Status";
  const { data, error } = await actor.supabase.from("bank_records")
    .select(columns).order("created_at", { ascending: false }).order("id").range(offset, offset + 25);
  if (error) {
    console.error("Supabase bank list failed.", error.code);
    return NextResponse.json({ error: "Could not load banks. Check database permissions." }, { status: 503 });
  }
  return NextResponse.json(
    { banks: data.slice(0, 25), hasMore: data.length > 25, canManage },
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
  const requiredFields = ["short_name", "bank_name", "holder_name", "account_number", "ifsc_code", "buy_date", "start_date"] as const;
  const optionalFields = ["end_date", "vendor_name", "rent", "opening_balance", "banking_username", "card_expiry", "transaction_pin", "banking_password", "card_last_four", "atm_pin", "cvv", "upi_pin", "login_pin"] as const;
  if (!body || typeof body !== "object" || requiredFields.some((field) => !(field in body) || typeof body[field as keyof typeof body] !== "string") ||
      optionalFields.some((field) => !(field in body) || typeof body[field as keyof typeof body] !== "string")) {
    return NextResponse.json({ error: "Invalid bank details." }, { status: 400 });
  }
  const bank = Object.fromEntries(
    [...requiredFields, ...optionalFields].map((field) => [field, (body[field as keyof typeof body] as string).trim()]),
  ) as Record<typeof requiredFields[number] | typeof optionalFields[number], string>;
  const textLimits: Partial<Record<keyof typeof bank, number>> = {
    short_name: 50, bank_name: 100, holder_name: 200, account_number: 30, ifsc_code: 11,
    vendor_name: 200, banking_username: 200,
  };
  if (requiredFields.some((field) => !bank[field])) {
    return NextResponse.json({ error: "Complete all required bank fields." }, { status: 400 });
  }
  if ((Object.entries(textLimits) as [keyof typeof bank, number][]).some(([field, limit]) => bank[field].length > limit)) {
    return NextResponse.json({ error: "One or more bank fields are too long." }, { status: 400 });
  }
  if (!/^\d{6,30}$/.test(bank.account_number)) {
    return NextResponse.json({ error: "Account number must contain 6 to 30 digits." }, { status: 400 });
  }
  if (!/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(bank.ifsc_code)) {
    return NextResponse.json({ error: "Enter a valid IFSC code." }, { status: 400 });
  }
  if (bank.card_last_four && !/^\d{12,20}$/.test(bank.card_last_four)) {
    return NextResponse.json({ error: "Card number must contain 12 to 20 digits without spaces." }, { status: 400 });
  }
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(bank.buy_date) || !validDate(bank.start_date) || (bank.end_date && !validDate(bank.end_date))) {
    return NextResponse.json({ error: "Enter valid bank dates." }, { status: 400 });
  }
  if (bank.end_date && bank.end_date < bank.start_date) {
    return NextResponse.json({ error: "End date cannot be before start date." }, { status: 400 });
  }
  if (bank.card_expiry && !/^\d{4}-(0[1-9]|1[0-2])$/.test(bank.card_expiry)) {
    return NextResponse.json({ error: "Enter a valid card expiry." }, { status: 400 });
  }
  const validMoney = (value: string) => !value || /^-?\d{1,12}(?:\.\d{1,2})?$/.test(value);
  if (!validMoney(bank.rent) || !validMoney(bank.opening_balance)) {
    return NextResponse.json({ error: "Rent and opening balance must be valid amounts with up to two decimal places." }, { status: 400 });
  }
  const { error } = await admin.supabase.from("bank_records").insert({
    short_name: bank.short_name,
    bank_name: bank.bank_name,
    holder_name: bank.holder_name,
    account_number: bank.account_number,
    ifsc_code: bank.ifsc_code.toUpperCase(),
    buy_date: bank.buy_date,
    start_date: bank.start_date,
    end_date: bank.end_date || null,
    vendor_name: bank.vendor_name || null,
    rent: bank.rent || null,
    opening_balance: bank.opening_balance || null,
    banking_username: bank.banking_username || null,
    card_expiry: bank.card_expiry || null,
    Status: "Active",
    t_pin: bank.transaction_pin || null,
    banking_password: bank.banking_password || null,
    card_number: bank.card_last_four || null,
    atm_pin: bank.atm_pin || null,
    atm_cvv: bank.cvv || null,
    upi_pin: bank.upi_pin || null,
    login_pin: bank.login_pin || null,
  });
  if (error) {
    console.error("Supabase bank creation failed.", error.code, error.message);
    if (error.code === "42501") {
      return NextResponse.json({ error: "Database permission denied. Grant service_role INSERT access on the required bank_records columns." }, { status: 503 });
    }
    if (error.code === "23505") {
      return NextResponse.json({ error: "A bank with one of these unique details already exists." }, { status: 409 });
    }
    if (error.code === "23514" || error.code === "22001" || error.code === "22007" || error.code === "22P02") {
      if (error.code === "23514" && error.message.includes("bank_records_card_number_check")) {
        return NextResponse.json({ error: "The database still has an old 4-digit card-number rule. Run the card_number constraint migration shown in README." }, { status: 400 });
      }
      return NextResponse.json({ error: "One or more bank details are invalid for the database. Check dates, amounts, and field values." }, { status: 400 });
    }
    return NextResponse.json({ error: "Could not save the bank. Check the database settings and try again." }, { status: 503 });
  }
  return NextResponse.json({ saved: true }, { status: 201 });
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
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "string" || !userIdPattern.test(body.id)) {
    return NextResponse.json({ error: "Invalid bank." }, { status: 400 });
  }
  let updates: Record<string, string | number | null> = {};
  if ("status" in body) {
    if (body.status !== "active" && body.status !== "inactive") {
      return NextResponse.json({ error: "Invalid bank status." }, { status: 400 });
    }
    updates = { Status: body.status === "active" ? "Active" : "Inactive" };
  } else {
    const fields = ["short_name", "bank_name", "holder_name", "account_number", "ifsc_code", "buy_date", "start_date", "end_date", "vendor_name", "rent", "opening_balance", "banking_username", "banking_password", "card_number", "card_expiry", "atm_pin", "atm_cvv", "upi_pin", "login_pin", "t_pin"] as const;
    if (fields.some((field) => !(field in body) || body[field as keyof typeof body] == null || typeof body[field as keyof typeof body] !== "string")) {
      return NextResponse.json({ error: "Invalid bank details." }, { status: 400 });
    }
    const value = (field: typeof fields[number]) => (body[field as keyof typeof body] as string).trim();
    const shortName = value("short_name");
    const bankName = value("bank_name");
    const holderName = value("holder_name");
    const accountNumber = value("account_number");
    const ifscCode = value("ifsc_code");
    const buyDate = value("buy_date");
    const startDate = value("start_date");
    const endDate = value("end_date");
    const validDate = (date: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000-")) return false;
      const parsed = new Date(`${date}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
    };
    if (!shortName || !bankName || !holderName || !/^\d{6,30}$/.test(accountNumber) ||
        !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(ifscCode) || shortName.length > 50 ||
        bankName.length > 100 || holderName.length > 200 ||
        !validDate(buyDate) || !validDate(startDate) || (endDate && (!validDate(endDate) || endDate < startDate))) {
      return NextResponse.json({ error: "Complete valid bank details." }, { status: 400 });
    }
    const rent = value("rent");
    const openingBalance = value("opening_balance");
    const cardNumber = value("card_number");
    if (cardNumber && !/^\d{12,20}$/.test(cardNumber)) {
      return NextResponse.json({ error: "Card number must contain 12 to 20 digits without spaces." }, { status: 400 });
    }
    const validMoney = (amount: string) => !amount || /^-?\d{1,12}(?:\.\d{1,2})?$/.test(amount);
    if (!validMoney(rent) || !validMoney(openingBalance)) {
      return NextResponse.json({ error: "Enter valid rent and opening balance." }, { status: 400 });
    }
    updates = {
      short_name: shortName,
      bank_name: bankName,
      holder_name: holderName,
      account_number: accountNumber,
      ifsc_code: ifscCode.toUpperCase(),
      buy_date: buyDate,
      start_date: startDate,
      end_date: endDate || null,
      vendor_name: value("vendor_name") || null,
      rent: rent || null,
      opening_balance: openingBalance || null,
      banking_username: value("banking_username") || null,
      banking_password: value("banking_password") || null,
      card_number: cardNumber || null,
      card_expiry: value("card_expiry") || null,
      atm_pin: value("atm_pin") || null,
      atm_cvv: value("atm_cvv") || null,
      upi_pin: value("upi_pin") || null,
      login_pin: value("login_pin") || null,
      t_pin: value("t_pin") || null,
    };
  }
  const { data, error } = await admin.supabase.from("bank_records").update(updates).eq("id", body.id).select("id");
  if (error) {
    console.error("Supabase bank update failed.", error.code, error.message);
    if (error.code === "23505") {
      return NextResponse.json({ error: "A bank with one of these unique details already exists." }, { status: 409 });
    }
    if (error.code === "23514" || error.code === "22001" || error.code === "22007" || error.code === "22P02") {
      return NextResponse.json({ error: "One or more bank details are invalid for the database." }, { status: 400 });
    }
    return NextResponse.json({ error: "Could not update bank. Check database permissions." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "Bank not found." }, { status: 404 });
  return NextResponse.json({ updated: true });
}

export async function DELETE(request: NextRequest) {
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
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "string" || !userIdPattern.test(body.id)) {
    return NextResponse.json({ error: "Invalid bank." }, { status: 400 });
  }
  const { data, error } = await admin.supabase.from("bank_records").delete().eq("id", body.id).select("id");
  if (error) {
    if (error.code === "23503") return NextResponse.json({ error: "This bank is linked to transactions and cannot be deleted." }, { status: 409 });
    console.error("Supabase bank deletion failed.", error.code);
    return NextResponse.json({ error: "Could not delete bank." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "Bank not found." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
