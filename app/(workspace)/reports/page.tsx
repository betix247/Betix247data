"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type ReportRow = {
  date: string; depositCount: number; depositAmount: number;
  withdrawalCount: number; withdrawalAmount: number; bonusAmount: number;
  bankPnl: number; masterPnl: number;
};

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function prior(days: number) {
  const date = new Date(`${today()}T00:00:00`); date.setDate(date.getDate() - days + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function money(value: number) {
  return value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function displayDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}-${month}-${year}`;
}

export default function Reports() {
  const router = useRouter();
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [period, setPeriod] = useState("1");
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(today());
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/reports?startDate=${startDate}&endDate=${endDate}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { rows?: ReportRow[]; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.rows) throw new Error(result.error || "Could not load report.");
        setRows(result.rows); setError("");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load report."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endDate, router, startDate]);

  function changePeriod(value: string) {
    setPeriod(value);
    if (value !== "custom") { setStartDate(prior(Number(value))); setEndDate(today()); }
    setLoading(true);
  }

  async function download() {
    setDownloading(true); setError("");
    try {
      const response = await fetch(`/api/reports/export?startDate=${startDate}&endDate=${endDate}`);
      if (response.status === 401) return router.replace("/");
      if (!response.ok) { const result: { error?: string } = await response.json(); throw new Error(result.error || "Could not download report."); }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `report-${startDate}-to-${endDate}.xls`; document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not download report."); }
    finally { setDownloading(false); }
  }

  return (
    <>
      <p className="dashboard-eyebrow">REPORTS</p>
      <h1>Daily P&L report</h1>
      <p className="dashboard-subtitle">Bank P&amp;L is deposit minus successful withdrawal. Master P&amp;L is deposit plus bonus minus successful withdrawal.</p>
      <section className="dashboard-empty user-list report-list" aria-labelledby="report-title">
        <div className="deposit-list-heading"><div><h2 id="report-title">Daily summary</h2><p>{displayDate(startDate)} to {displayDate(endDate)}</p></div><button type="button" className="user-action user-save" onClick={download} disabled={downloading || loading}>{downloading ? "Preparing..." : "Download Excel"}</button></div>
        <div className="deposit-filters report-filters">
          <label><span>Period</span><select value={period} onChange={(event) => changePeriod(event.target.value)} disabled={loading}><option value="1">Today</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="custom">Custom dates</option></select></label>
          <label><span>From date</span><input type="date" value={startDate} max={endDate} onChange={(event) => { setStartDate(event.target.value); setPeriod("custom"); setLoading(true); }} /></label>
          <label><span>To date</span><input type="date" value={endDate} min={startDate} max={today()} onChange={(event) => { setEndDate(event.target.value); setPeriod("custom"); setLoading(true); }} /></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loading ? <p>Loading report...</p> : <div className="user-table-wrap"><table className="user-table report-table"><thead><tr><th>Date</th><th>Deposit count</th><th>Deposit amount</th><th>Withdrawal count</th><th>Withdrawal amount</th><th>Bonus</th><th>Bank P&amp;L</th><th>Master P&amp;L</th></tr></thead><tbody>{rows.map((row) => <tr key={row.date}>
          <td>{displayDate(row.date)}</td><td>{row.depositCount}</td><td>{money(row.depositAmount)}</td><td>{row.withdrawalCount}</td><td>{money(row.withdrawalAmount)}</td><td>{money(row.bonusAmount)}</td>
          <td className={row.bankPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.bankPnl)}</td><td className={row.masterPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.masterPnl)}</td>
        </tr>)}</tbody></table></div>}
      </section>
    </>
  );
}
