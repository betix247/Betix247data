import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../auth";
import { buildClientData } from "../client-data";

function text(value: unknown) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const search = (request.nextUrl.searchParams.get("search") || "").trim().toLowerCase();
  if (search.length > 100) return NextResponse.json({ error: "Invalid client search." }, { status: 400 });
  try {
    let rows = await buildClientData(user.supabase);
    if (search) rows = rows.filter((row) => row.username.toLowerCase().includes(search));
    const columns: [string, keyof (typeof rows)[number]][] = [
      ["Username", "username"], ["Mobile Number", "mobileNumber"], ["Deposit Count", "depositCount"], ["Deposit Amount", "depositAmount"],
      ["Withdrawal Count", "withdrawalCount"], ["Withdrawal Amount", "withdrawalAmount"],
      ["Bonus", "bonusAmount"], ["Bank P&L", "bankPnl"], ["Master P&L", "masterPnl"],
    ];
    const xmlRows = [
      `<Row>${columns.map(([label]) => `<Cell><Data ss:Type="String">${text(label)}</Data></Cell>`).join("")}</Row>`,
      ...rows.map((row) => `<Row>${columns.map(([, field]) => `<Cell><Data ss:Type="String">${text(row[field])}</Data></Cell>`).join("")}</Row>`),
    ].join("");
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Client Data"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    return new NextResponse(xml, {
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": "attachment; filename=\"client-data.xls\"",
        "Cache-Control": "no-store",
      },
    });
  } catch (cause) {
    console.error("Supabase client report export failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not export client report." }, { status: 503 });
  }
}
