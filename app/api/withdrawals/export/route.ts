import { NextRequest, NextResponse } from "next/server";
import { requireUser, userIdPattern } from "../../auth";

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function excelText(value: unknown) {
  return (value === null || value === undefined ? "" : String(value))
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const startDate = request.nextUrl.searchParams.get("startDate") || "";
  const endDate = request.nextUrl.searchParams.get("endDate") || "";
  const bankId = request.nextUrl.searchParams.get("bankId") || "";
  const status = request.nextUrl.searchParams.get("status") || "";
  const search = (request.nextUrl.searchParams.get("search") || "").trim();
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate ||
      (bankId && !userIdPattern.test(bankId)) ||
      (status && !["success", "pending", "failed"].includes(status)) || search.length > 100) {
    return NextResponse.json({ error: "Invalid export filters." }, { status: 400 });
  }
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = user.supabase.from("withdrawals")
      .select("withdrawal_date,bank_short_name,username,amount,utr_number,remark,status,done_by,created_at")
      .gte("withdrawal_date", startDate).lte("withdrawal_date", endDate);
    if (bankId) query = query.eq("bank_id", bankId);
    if (status) query = query.eq("status", status);
    if (search) query = query.or(`username.ilike.%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%,utr_number.ilike.%${search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`);
    const { data, error } = await query.order("withdrawal_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(offset, offset + 999);
    if (error || !data) {
      console.error("Supabase withdrawal export failed.", error?.code);
      return NextResponse.json({ error: "Could not export withdrawal data." }, { status: 503 });
    }
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const headers = ["Date", "Bank", "Username", "Amount", "UTR", "Remark", "Status", "Done By", "Created At"];
  const fields = ["withdrawal_date", "bank_short_name", "username", "amount", "utr_number", "remark", "status", "done_by", "created_at"];
  const xmlRows = [
    `<Row>${headers.map((value) => `<Cell><Data ss:Type="String">${excelText(value)}</Data></Cell>`).join("")}</Row>`,
    ...rows.map((row) => `<Row>${fields.map((field) => `<Cell><Data ss:Type="String">${excelText(row[field])}</Data></Cell>`).join("")}</Row>`),
  ].join("");
  const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Withdrawals"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/vnd.ms-excel; charset=utf-8",
      "Content-Disposition": `attachment; filename="withdraw-data-${startDate}-to-${endDate}.xls"`,
      "Cache-Control": "no-store",
    },
  });
}
