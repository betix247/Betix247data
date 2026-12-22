import type { SupabaseClient } from "@supabase/supabase-js";

export type ClientReportRow = {
  id: string;
  username: string;
  mobileNumber: string;
  isActive: boolean;
  depositCount: number;
  depositAmount: number;
  withdrawalCount: number;
  withdrawalAmount: number;
  bonusAmount: number;
  bankPnl: number;
  masterPnl: number;
};

async function allRows(supabase: SupabaseClient, table: string, columns: string, successfulOnly = false) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase.from(table).select(columns);
    if (successfulOnly) query = query.eq("status", "success");
    const { data, error } = await query.range(offset, offset + 999);
    if (error) throw new Error(error.code);
    if (!data) throw new Error("missing-data");
    rows.push(...data.map((row) => row as unknown as Record<string, unknown>));
    if (data.length < 1000) break;
  }
  return rows;
}

export async function buildClientData(supabase: SupabaseClient) {
  const [clientRows, deposits, withdrawals, bonuses] = await Promise.all([
    allRows(supabase, "clients", "id,username,mobile_number,is_active"),
    allRows(supabase, "deposits", "username,amount"),
    allRows(supabase, "withdrawals", "username,amount", true),
    allRows(supabase, "bonuses", "username,amount"),
  ]);
  const reports = new Map<string, ClientReportRow>();
  for (const client of clientRows) {
    reports.set(String(client.username).toLowerCase(), {
      id: String(client.id), username: String(client.username), mobileNumber: String(client.mobile_number || ""), isActive: Boolean(client.is_active),
      depositCount: 0, depositAmount: 0, withdrawalCount: 0, withdrawalAmount: 0,
      bonusAmount: 0, bankPnl: 0, masterPnl: 0,
    });
  }
  for (const row of deposits) {
    const report = reports.get(String(row.username).toLowerCase());
    if (report) { report.depositCount++; report.depositAmount += Number(row.amount) || 0; }
  }
  for (const row of withdrawals) {
    const report = reports.get(String(row.username).toLowerCase());
    if (report) { report.withdrawalCount++; report.withdrawalAmount += Number(row.amount) || 0; }
  }
  for (const row of bonuses) {
    const report = reports.get(String(row.username).toLowerCase());
    if (report) report.bonusAmount += Number(row.amount) || 0;
  }
  const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  return [...reports.values()].map((report) => {
    report.depositAmount = round(report.depositAmount);
    report.withdrawalAmount = round(report.withdrawalAmount);
    report.bonusAmount = round(report.bonusAmount);
    report.bankPnl = round(report.withdrawalAmount - report.depositAmount);
    report.masterPnl = round(report.bankPnl - report.bonusAmount);
    return report;
  }).sort((a, b) => a.username.localeCompare(b.username));
}
