import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../auth";

type DashboardCache = {
  value: unknown;
  expires: number;
};
type DashboardGlobal = typeof globalThis & {
  __betix247DashboardCache?: Map<string, DashboardCache>;
  __betix247DashboardPending?: Map<string, Promise<unknown>>;
};
const sharedGlobal = globalThis as DashboardGlobal;
const dashboardCache = sharedGlobal.__betix247DashboardCache ??= new Map<string, DashboardCache>();
const dashboardPending = sharedGlobal.__betix247DashboardPending ??= new Map<string, Promise<unknown>>();
const cacheLifetimeMs = 15_000;

async function allRows<T>(queryFactory: () => { range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code: string } | null }> }) {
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

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  const daysValue = request.nextUrl.searchParams.get("days") || "1";
  if (!["1", "3", "7", "15", "30", "all"].includes(daysValue)) {
    return NextResponse.json({ error: "Invalid dashboard period." }, { status: 400 });
  }
  const today = request.nextUrl.searchParams.get("endDate") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
    return NextResponse.json({ error: "Invalid dashboard date." }, { status: 400 });
  }
  const end = new Date(`${today}T00:00:00.000Z`);
  if (Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== today) {
    return NextResponse.json({ error: "Invalid dashboard date." }, { status: 400 });
  }
  const isAllTime = daysValue === "all";
  let start = new Date(end);
  if (!isAllTime) start.setUTCDate(start.getUTCDate() - Number(daysValue) + 1);
  let startDate = start.toISOString().slice(0, 10);
  const cacheKey = `${daysValue}:${today}:${user.userId}`;
  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
  const cached = dashboardCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expires > Date.now()) {
    return NextResponse.json(cached.value, { headers: { "Cache-Control": "no-store" } });
  }
  const pending = dashboardPending.get(cacheKey);
  if (pending) {
    return NextResponse.json(await pending, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const build = Promise.all([
      allRows<{ id: string; deposit_date: string; bank_id: string; bank_short_name: string; username: string; amount: number; utr_number: string; created_at: string }>(() =>
        (isAllTime ? user.supabase.from("deposits").select("id,deposit_date,bank_id,bank_short_name,username,amount,utr_number,created_at") : user.supabase.from("deposits").select("id,deposit_date,bank_id,bank_short_name,username,amount,utr_number,created_at").gte("deposit_date", startDate)).lte("deposit_date", today).order("created_at", { ascending: false })),
      allRows<{ id: string; withdrawal_date: string; bank_id: string; bank_short_name: string; username: string; amount: number; utr_number: string; status: string; created_at: string }>(() =>
        (isAllTime ? user.supabase.from("withdrawals").select("id,withdrawal_date,bank_id,bank_short_name,username,amount,utr_number,status,created_at") : user.supabase.from("withdrawals").select("id,withdrawal_date,bank_id,bank_short_name,username,amount,utr_number,status,created_at").gte("withdrawal_date", startDate)).lte("withdrawal_date", today).order("created_at", { ascending: false })),
      allRows<{ id: string; bonus_date: string; username: string; amount: number; created_at: string }>(() =>
        (isAllTime ? user.supabase.from("bonuses").select("id,bonus_date,username,amount,created_at") : user.supabase.from("bonuses").select("id,bonus_date,username,amount,created_at").gte("bonus_date", startDate)).lte("bonus_date", today).order("created_at", { ascending: false })),
      allRows<{ id: string; short_name: string; Status: string }>(() =>
        user.supabase.from("bank_records").select("id,short_name,Status").order("short_name")),
      allRows<{ id: string; username: string; mobile_number: string | null }>(() =>
        user.supabase.from("clients").select("id,username,mobile_number").order("username")),
    ]).then(([deposits, withdrawals, bonuses, banks, clients]) => {
    const successful = withdrawals.filter((row) => row.status === "success");
    const pending = withdrawals.filter((row) => row.status === "pending");
    const failed = withdrawals.filter((row) => row.status === "failed");
    const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + (Number(row.amount) || 0), 0);
    const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
    const depositAmount = round(sum(deposits));
    const withdrawalAmount = round(sum(successful));
    const pendingAmount = round(sum(pending));
    const bonusAmount = round(sum(bonuses));
    const daily = new Map<string, { date: string; deposit: number; withdrawal: number; bonus: number; bankPnl: number; masterPnl: number }>();
    if (isAllTime) {
      const dates = [
        ...deposits.map((row) => row.deposit_date),
        ...withdrawals.map((row) => row.withdrawal_date),
        ...bonuses.map((row) => row.bonus_date),
      ].filter(Boolean).sort();
      startDate = dates[0] || today;
      start = new Date(`${startDate}T00:00:00.000Z`);
    }
    const dayCount = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
    for (let index = 0; index < dayCount; index++) {
      const date = new Date(start); date.setUTCDate(date.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      daily.set(key, { date: key, deposit: 0, withdrawal: 0, bonus: 0, bankPnl: 0, masterPnl: 0 });
    }
    for (const row of deposits) { const day = daily.get(row.deposit_date); if (day) day.deposit += Number(row.amount) || 0; }
    for (const row of successful) { const day = daily.get(row.withdrawal_date); if (day) day.withdrawal += Number(row.amount) || 0; }
    for (const row of bonuses) { const day = daily.get(row.bonus_date); if (day) day.bonus += Number(row.amount) || 0; }
    const series = [...daily.values()].map((day) => ({
      ...day,
      deposit: round(day.deposit), withdrawal: round(day.withdrawal), bonus: round(day.bonus),
      bankPnl: round(day.deposit - day.withdrawal),
      masterPnl: round(day.deposit + day.bonus - day.withdrawal),
    }));
    const byBank = new Map<string, { bank: string; deposit: number; withdrawal: number }>();
    for (const row of deposits) {
      const item = byBank.get(row.bank_id) || { bank: row.bank_short_name, deposit: 0, withdrawal: 0 };
      item.deposit += Number(row.amount) || 0; byBank.set(row.bank_id, item);
    }
    for (const row of successful) {
      const item = byBank.get(row.bank_id) || { bank: row.bank_short_name, deposit: 0, withdrawal: 0 };
      item.withdrawal += Number(row.amount) || 0; byBank.set(row.bank_id, item);
    }
    const recent = [
      ...deposits.slice(0, 10).map((row) => ({ id: `deposit-${row.id}`, type: "Deposit", date: row.deposit_date, reference: row.utr_number, username: row.username, amount: Number(row.amount), status: "success", createdAt: row.created_at })),
      ...withdrawals.slice(0, 10).map((row) => ({ id: `withdraw-${row.id}`, type: "Withdraw", date: row.withdrawal_date, reference: row.utr_number, username: row.username, amount: Number(row.amount), status: row.status, createdAt: row.created_at })),
      ...bonuses.slice(0, 10).map((row) => ({ id: `bonus-${row.id}`, type: "Bonus", date: row.bonus_date, reference: "", username: row.username, amount: Number(row.amount), status: "success", createdAt: row.created_at })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);
    const responseBody = {
      period: { startDate, endDate: today, days: isAllTime ? "all" : Number(daysValue) },
      summary: {
        depositCount: deposits.length, depositAmount, successfulWithdrawCount: successful.length,
        withdrawalAmount, pendingCount: pending.length, pendingAmount, failedCount: failed.length,
        bonusAmount, bankPnl: round(depositAmount - withdrawalAmount),
        masterPnl: round(depositAmount + bonusAmount - withdrawalAmount),
        activeBanks: banks.filter((bank) => bank.Status?.toLowerCase() === "active").length,
        inactiveBanks: banks.filter((bank) => bank.Status?.toLowerCase() !== "active").length,
        clientCount: clients.length,
        clientsWithoutMobile: clients.filter((client) => !client.mobile_number).length,
      },
      series,
      banks: [...byBank.values()].map((item) => ({ ...item, deposit: round(item.deposit), withdrawal: round(item.withdrawal) })).sort((a, b) => b.deposit - a.deposit).slice(0, 8),
      recent,
    };
      dashboardCache.set(cacheKey, { value: responseBody, expires: Date.now() + cacheLifetimeMs });
      return responseBody;
    });
    dashboardPending.set(cacheKey, build);
    try {
      return NextResponse.json(await build, { headers: { "Cache-Control": "no-store" } });
    } finally {
      if (dashboardPending.get(cacheKey) === build) dashboardPending.delete(cacheKey);
    }
  } catch (cause) {
    console.error("Supabase dashboard failed.", cause instanceof Error ? cause.message : "unknown");
    return NextResponse.json({ error: "Could not load dashboard data." }, { status: 503 });
  }
}
