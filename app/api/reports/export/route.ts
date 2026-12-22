import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../auth";
import { buildReport, reportDates } from "../report-data";

function text(value: unknown) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const dates = reportDates(request.url);
  if (!dates) return NextResponse.json({ error: "Choose a valid range of up to 366 days." }, { status: 400 });
  try {
    const rows = await buildReport(user.supabase, dates.startDate, dates.endDate, dates.start, dates.dayCount);
    const columns: [string, keyof (typeof rows)[number]][] = [
      ["Date", "date"], ["Deposit Count", "depositCount"], ["Deposit Amount", "depositAmount"],
      ["Withdrawal Count", "withdrawalCount"], ["Withdrawal Amount", "withdrawalAmount"],
      ["Bonus", "bonusAmount"], ["Bank P&L", "bankPnl"], ["Master P&L", "masterPnl"],
    ];
    const xmlRows = [
      `<Row>${columns.map(([label]) => `<Cell><Data ss:Type="String">${text(label)}</Data></Cell>`).join("")}</Row>`,
      ...rows.map((row) => `<Row>${columns.map(([, field]) => `<Cell><Data ss:Type="String">${text(row[field])}</Data></Cell>`).join("")}</Row>`),
    ].join("");
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    return new NextResponse(xml, {
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="report-${dates.startDate}-to-${dates.endDate}.xls"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (cause) {
    console.error("Supabase report export failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not export report." }, { status: 503 });
  }
}
