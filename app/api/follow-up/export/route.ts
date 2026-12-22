import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "../../auth";
import { buildFollowUp } from "../follow-up";

function text(value: unknown) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

export async function GET(request: NextRequest) {
  const user = await requireAdmin(request);
  if (user instanceof NextResponse) return user;
  const daysValue = request.nextUrl.searchParams.get("days") || "7";
  const search = (request.nextUrl.searchParams.get("search") || "").trim().toLowerCase();
  if (!["7", "15", "30", "60", "90"].includes(daysValue) || search.length > 100) {
    return NextResponse.json({ error: "Invalid follow-up filters." }, { status: 400 });
  }
  try {
    const result = await buildFollowUp(user.supabase, Number(daysValue));
    const rows = search ? result.rows.filter((row) => row.username.toLowerCase().includes(search)) : result.rows;
    const columns: [string, keyof (typeof rows)[number]][] = [
      ["Username", "username"], ["Mobile Number", "mobileNumber"], ["Deposit Count", "depositCount"], ["Deposit Amount", "depositAmount"],
      ["Withdrawal Count", "withdrawalCount"], ["Withdrawal Amount", "withdrawalAmount"], ["Bonus", "bonusAmount"],
      ["Bank P&L", "bankPnl"], ["Master P&L", "masterPnl"],
    ];
    const xmlRows = [
      `<Row>${columns.map(([label]) => `<Cell><Data ss:Type="String">${text(label)}</Data></Cell>`).join("")}</Row>`,
      ...rows.map((row) => `<Row>${columns.map(([, field]) => `<Cell><Data ss:Type="String">${text(row[field])}</Data></Cell>`).join("")}</Row>`),
    ].join("");
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Follow Up"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    return new NextResponse(xml, {
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="follow-up-${daysValue}-days.xls"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (cause) {
    console.error("Supabase follow-up export failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not export follow-up clients." }, { status: 503 });
  }
}
