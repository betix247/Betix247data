"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Withdrawal = {
  id: string; withdrawal_date: string; bank_short_name: string; username: string;
  amount: number; utr_number: string; remark: string | null; status: "success" | "pending" | "failed"; done_by: string;
};
type Bank = { id: string; short_name: string };

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function prior(days: number) {
  const date = new Date(`${today()}T00:00:00`); date.setDate(date.getDate() - days + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function WithdrawData() {
  const router = useRouter();
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [period, setPeriod] = useState("1");
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(today());
  const [bankId, setBankId] = useState("");
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page), pageSize: String(pageSize), days: period === "custom" ? "1" : period,
      startDate, endDate, ...(bankId ? { bankId } : {}), ...(status ? { status } : {}), ...(search ? { search } : {}),
    });
    fetch(`/api/withdrawals?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { withdrawals?: Withdrawal[]; total?: number; hasMore?: boolean; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.withdrawals) throw new Error(result.error || "Could not load withdrawal data.");
        setRows(result.withdrawals); setTotal(result.total || 0); setHasMore(!!result.hasMore); setError("");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load withdrawal data."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [bankId, endDate, page, pageSize, period, router, search, startDate, status]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/banks/options?includeInactive=1", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { banks?: Bank[]; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.banks) throw new Error(result.error || "Could not load banks.");
        setBanks(result.banks);
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load banks."); });
    return () => controller.abort();
  }, [router]);

  function reset() { setLoading(true); setPage(0); }
  function periodChanged(value: string) {
    setPeriod(value);
    if (value !== "custom") { setStartDate(prior(Number(value))); setEndDate(today()); }
    reset();
  }
  function searchWithdrawals(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setSearch(searchInput.trim()); reset(); }

  async function download() {
    setDownloading(true); setError("");
    const params = new URLSearchParams({ startDate, endDate, ...(bankId ? { bankId } : {}), ...(status ? { status } : {}), ...(search ? { search } : {}) });
    try {
      const response = await fetch(`/api/withdrawals/export?${params}`);
      if (response.status === 401) return router.replace("/");
      if (!response.ok) { const result: { error?: string } = await response.json(); throw new Error(result.error || "Could not download withdrawal data."); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `withdraw-data-${startDate}-to-${endDate}.xls`; document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not download withdrawal data."); }
    finally { setDownloading(false); }
  }

  return (
    <>
      <p className="dashboard-eyebrow">REPORTS</p><h1>Withdraw data</h1><p className="dashboard-subtitle">View and export withdrawal entries for any date range.</p>
      <section className="dashboard-empty user-list deposit-list" aria-labelledby="withdraw-report-title">
        <div className="deposit-list-heading"><div><h2 id="withdraw-report-title">All withdrawal entries</h2><p>{startDate} to {endDate} · {total} entries</p></div><div className="report-actions"><button type="button" className="user-action user-save" onClick={download} disabled={downloading || loading}>{downloading ? "Preparing..." : "Download Excel"}</button></div></div>
        <div className="deposit-filters report-filters">
          <label><span>Period</span><select value={period} onChange={(event) => periodChanged(event.target.value)} disabled={loading}><option value="1">Today</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="custom">Custom dates</option></select></label>
          <label><span>From date</span><input type="date" value={startDate} max={endDate} onChange={(event) => { setStartDate(event.target.value); setPeriod("custom"); reset(); }} /></label>
          <label><span>To date</span><input type="date" value={endDate} min={startDate} max={today()} onChange={(event) => { setEndDate(event.target.value); setPeriod("custom"); reset(); }} /></label>
          <label><span>Bank</span><select value={bankId} onChange={(event) => { setBankId(event.target.value); reset(); }}><option value="">All banks</option>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.short_name}</option>)}</select></label>
          <label><span>Status</span><select className={status ? `status-${status}` : ""} value={status} onChange={(event) => { setStatus(event.target.value); reset(); }}><option value="">All status</option><option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option></select></label>
          <label><span>Rows</span><select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); reset(); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
          <form className="deposit-search" onSubmit={searchWithdrawals}><label htmlFor="withdraw-report-search">Search username or UTR</label><div><input id="withdraw-report-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Username or UTR" /><button className="user-action" type="submit" disabled={loading}>Search</button></div></form>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loading ? <p>Loading withdrawal data...</p> : rows.length === 0 ? <p>No withdrawals found for these filters.</p> : <div className="user-table-wrap"><table className="user-table"><thead><tr><th>Date</th><th>Bank</th><th>Username</th><th>Amount</th><th>UTR</th><th>Remark</th><th>Status</th><th>Done by</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.withdrawal_date}</td><td>{row.bank_short_name}</td><td>{row.username}</td><td>{row.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td>{row.utr_number}</td><td>{row.remark || "—"}</td><td><span className={`withdraw-status-label status-${row.status}`}>{row.status[0].toUpperCase() + row.status.slice(1)}</span></td><td>{row.done_by}</td></tr>)}</tbody></table></div>}
        <div className="user-pagination"><button type="button" className="user-action" disabled={page === 0 || loading} onClick={() => { setPage(page - 1); setLoading(true); }}>Previous</button><span>Page {page + 1}</span><button type="button" className="user-action" disabled={!hasMore || loading} onClick={() => { setPage(page + 1); setLoading(true); }}>Next</button></div>
      </section>
    </>
  );
}
