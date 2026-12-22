import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../auth";

function excelText(value: unknown) {
  return (value === null || value === undefined ? "" : String(value))
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

async function allRows<T>(
  queryFactory: () => { range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code: string } | null }> },
) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await queryFactory().range(offset, offset + 999);
    if (error) throw new Error(error.code);
    if (!data) throw new Error("missing-data");
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

function sheet(name: string, headers: string[], fields: string[], rows: Record<string, unknown>[]) {
  const xmlRows = [
    `<Row>${headers.map((header) => `<Cell><Data ss:Type="String">${excelText(header)}</Data></Cell>`).join("")}</Row>`,
    ...rows.map((row) => `<Row>${fields.map((field) => `<Cell><Data ss:Type="String">${excelText(row[field])}</Data></Cell>`).join("")}</Row>`),
  ].join("");
  return `<Worksheet ss:Name="${name}"><Table>${xmlRows}</Table></Worksheet>`;
}

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const daysValue = request.nextUrl.searchParams.get("days") || "1";
  const endDate = request.nextUrl.searchParams.get("endDate") || "";
  if (!["1", "3", "7", "15", "30", "all"].includes(daysValue) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return NextResponse.json({ error: "Invalid dashboard export filters." }, { status: 400 });
  }
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== endDate) {
    return NextResponse.json({ error: "Invalid dashboard export date." }, { status: 400 });
  }
  const isAllTime = daysValue === "all";
  const start = new Date(end);
  if (!isAllTime) start.setUTCDate(start.getUTCDate() - Number(daysValue) + 1);
  const startDate = start.toISOString().slice(0, 10);
  try {
    const deposits = await allRows<Record<string, unknown>>(() => {
      let query = user.supabase.from("deposits")
        .select("deposit_date,bank_short_name,username,amount,utr_number,remark,done_by,created_at")
        .lte("deposit_date", endDate);
      if (!isAllTime) query = query.gte("deposit_date", startDate);
      return query.order("deposit_date", { ascending: false }).order("created_at", { ascending: false });
    });
    const withdrawals = await allRows<Record<string, unknown>>(() => {
      let query = user.supabase.from("withdrawals")
        .select("withdrawal_date,bank_short_name,username,amount,utr_number,remark,status,done_by,created_at")
        .lte("withdrawal_date", endDate);
      if (!isAllTime) query = query.gte("withdrawal_date", startDate);
      return query.order("withdrawal_date", { ascending: false }).order("created_at", { ascending: false });
    });
    const bonuses = await allRows<Record<string, unknown>>(() => {
      let query = user.supabase.from("bonuses")
        .select("bonus_date,username,amount,remark,done_by,created_at")
        .lte("bonus_date", endDate);
      if (!isAllTime) query = query.gte("bonus_date", startDate);
      return query.order("bonus_date", { ascending: false }).order("created_at", { ascending: false });
    });
    const clients = await allRows<Record<string, unknown>>(() =>
      user.supabase.from("clients").select("username,mobile_number,remark,is_active,created_at").order("username"),
    );
    const worksheets = [
      sheet("Deposits", ["Date", "Bank", "Username", "Amount", "UTR", "Remark", "Done By", "Created At"], ["deposit_date", "bank_short_name", "username", "amount", "utr_number", "remark", "done_by", "created_at"], deposits),
      sheet("Withdrawals", ["Date", "Bank", "Username", "Amount", "UTR", "Remark", "Status", "Done By", "Created At"], ["withdrawal_date", "bank_short_name", "username", "amount", "utr_number", "remark", "status", "done_by", "created_at"], withdrawals),
      sheet("Bonuses", ["Date", "Username", "Amount", "Remark", "Done By", "Created At"], ["bonus_date", "username", "amount", "remark", "done_by", "created_at"], bonuses),
      sheet("Clients", ["Username", "Mobile Number", "Remark", "Active", "Created At"], ["username", "mobile_number", "remark", "is_active", "created_at"], clients),
    ].join("");
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${worksheets}</Workbook>`;
    return new NextResponse(xml, {
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="dashboard-${daysValue}-${endDate}.xls"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (cause) {
    console.error("Supabase dashboard export failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not export dashboard data." }, { status: 503 });
  }
}
