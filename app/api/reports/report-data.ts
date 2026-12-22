import type { SupabaseClient } from "@supabase/supabase-js";

export type ReportRow = {
  date: string;
  depositCount: number;
  depositAmount: number;
  withdrawalCount: number;
  withdrawalAmount: number;
  bonusAmount: number;
  bankPnl: number;
  masterPnl: number;
};

export function reportDates(requestUrl: string) {
  const url = new URL(requestUrl);
  const endDate = url.searchParams.get("endDate") || "";
  const startDate = url.searchParams.get("startDate") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return null;
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (
    Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ||
    start.toISOString().slice(0, 10) !== startDate || end.toISOString().slice(0, 10) !== endDate ||
    startDate > endDate
  ) return null;
  const dayCount = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
  if (dayCount > 366) return null;
  return { startDate, endDate, start, dayCount };
}

async function allRows(supabase: SupabaseClient, table: string, dateColumn: string, startDate: string, endDate: string, columns: string, successfulOnly = false) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 1000) {
    let query = supabase.from(table).select(columns).gte(dateColumn, startDate).lte(dateColumn, endDate);
    if (successfulOnly) query = query.eq("status", "success");
    const { data, error } = await query.order(dateColumn).range(offset, offset + 999);
    if (error) throw new Error(error.code);
    if (!data) throw new Error("missing-data");
    rows.push(...data.map((row) => row as unknown as Record<string, unknown>));
    if (data.length < 1000) break;
  }
  return rows;
}

export async function buildReport(supabase: SupabaseClient, startDate: string, endDate: string, start: Date, dayCount: number) {
  const [deposits, withdrawals, bonuses] = await Promise.all([
    allRows(supabase, "deposits", "deposit_date", startDate, endDate, "deposit_date,amount"),
    allRows(supabase, "withdrawals", "withdrawal_date", startDate, endDate, "withdrawal_date,amount", true),
    allRows(supabase, "bonuses", "bonus_date", startDate, endDate, "bonus_date,amount"),
  ]);
  const byDate = new Map<string, ReportRow>();
  for (let index = 0; index < dayCount; index++) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    byDate.set(key, {
      date: key, depositCount: 0, depositAmount: 0, withdrawalCount: 0,
      withdrawalAmount: 0, bonusAmount: 0, bankPnl: 0, masterPnl: 0,
    });
  }
  for (const row of deposits) {
    const report = byDate.get(String(row.deposit_date));
    if (report) {
      report.depositCount++;
      report.depositAmount += Number(row.amount) || 0;
    }
  }
  for (const row of withdrawals) {
    const report = byDate.get(String(row.withdrawal_date));
    if (report) {
      report.withdrawalCount++;
      report.withdrawalAmount += Number(row.amount) || 0;
    }
  }
  for (const row of bonuses) {
    const report = byDate.get(String(row.bonus_date));
    if (report) report.bonusAmount += Number(row.amount) || 0;
  }
  return [...byDate.values()].reverse().map((row) => {
    const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    row.depositAmount = round(row.depositAmount);
    row.withdrawalAmount = round(row.withdrawalAmount);
    row.bonusAmount = round(row.bonusAmount);
    row.bankPnl = round(row.depositAmount - row.withdrawalAmount);
    row.masterPnl = round(row.depositAmount + row.bonusAmount - row.withdrawalAmount);
    return row;
  });
}
