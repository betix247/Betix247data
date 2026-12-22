import type { SupabaseClient } from "@supabase/supabase-js";
import { buildClientData } from "../client-data/client-data";

export async function buildFollowUp(supabase: SupabaseClient, days: number) {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);
  const active = new Set<string>();
  for (const [table, dateColumn] of [["deposits", "deposit_date"], ["withdrawals", "withdrawal_date"]] as const) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from(table)
        .select("username").gte(dateColumn, startDate).lte(dateColumn, endDate).range(offset, offset + 999);
      if (error) throw new Error(error.code);
      if (!data) throw new Error("missing-data");
      for (const row of data) active.add(String(row.username).toLowerCase());
      if (data.length < 1000) break;
    }
  }
  const rows = await buildClientData(supabase);
  return { startDate, endDate, rows: rows.filter((row) => row.isActive && !active.has(row.username.toLowerCase())) };
}
