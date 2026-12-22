"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Deposit = {
  id: string; deposit_date: string; bank_id: string; bank_short_name: string;
  username: string; amount: number; utr_number: string; remark: string | null; done_by: string;
};
type Bank = { id: string; short_name: string };

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}
function priorDate(days: number) {
  const date = new Date(`${localToday()}T00:00:00`);
  date.setDate(date.getDate() - days + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function DepositData() {
  const router = useRouter();
  const [rows, setRows] = useState<Deposit[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [period, setPeriod] = useState("1");
  const [startDate, setStartDate] = useState(localToday());
  const [endDate, setEndDate] = useState(localToday());
  const [bankId, setBankId] = useState("");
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
      startDate, endDate, ...(bankId ? { bankId } : {}), ...(search ? { search } : {}),
    });
    fetch(`/api/deposits?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { deposits?: Deposit[]; total?: number; hasMore?: boolean; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.deposits) throw new Error(result.error || "Could not load deposit data.");
        setRows(result.deposits); setTotal(result.total || 0); setHasMore(!!result.hasMore); setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load deposit data.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [bankId, endDate, page, pageSize, period, router, search, startDate]);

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

  function changePeriod(value: string) {
    setPeriod(value);
    if (value !== "custom") {
      setStartDate(priorDate(Number(value)));
      setEndDate(localToday());
    }
    setLoading(true); setPage(0);
  }

  function searchDeposits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSearch(searchInput.trim()); setLoading(true); setPage(0);
  }

  async function download() {
    setDownloading(true); setError("");
    const params = new URLSearchParams({ startDate, endDate, ...(bankId ? { bankId } : {}), ...(search ? { search } : {}) });
    try {
      const response = await fetch(`/api/deposits/export?${params}`);
      if (response.status === 401) return router.replace("/");
      if (!response.ok) {
        const result: { error?: string } = await response.json();
        throw new Error(result.error || "Could not download deposit data.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `deposit-data-${startDate}-to-${endDate}.xls`;
      document.body.append(anchor); anchor.click(); anchor.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not download deposit data.");
    } finally { setDownloading(false); }
  }

  return (
    <>
      <p className="dashboard-eyebrow">REPORTS</p>
      <h1>Deposit data</h1>
      <p className="dashboard-subtitle">View and export deposit entries for any date range.</p>
      <section className="dashboard-empty user-list deposit-list" aria-labelledby="deposit-report-title">
        <div className="deposit-list-heading">
          <div><h2 id="deposit-report-title">All deposit entries</h2><p>{startDate} to {endDate} · {total} entries</p></div>
          <div className="report-actions">
            <button type="button" className="user-action user-save" onClick={download} disabled={downloading || loading}>{downloading ? "Preparing..." : "Download Excel"}</button>
          </div>
        </div>
        <div className="deposit-filters report-filters">
          <label><span>Period</span><select value={period} onChange={(event) => changePeriod(event.target.value)} disabled={loading}><option value="1">Today</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="custom">Custom dates</option></select></label>
          <label><span>From date</span><input type="date" value={startDate} max={endDate} onChange={(event) => { setStartDate(event.target.value); setPeriod("custom"); setLoading(true); setPage(0); }} /></label>
          <label><span>To date</span><input type="date" value={endDate} min={startDate} max={localToday()} onChange={(event) => { setEndDate(event.target.value); setPeriod("custom"); setLoading(true); setPage(0); }} /></label>
          <label><span>Bank</span><select value={bankId} onChange={(event) => { setBankId(event.target.value); setLoading(true); setPage(0); }}><option value="">All banks</option>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.short_name}</option>)}</select></label>
          <label><span>Rows</span><select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setLoading(true); setPage(0); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
          <form className="deposit-search" onSubmit={searchDeposits}><label htmlFor="report-search">Search username or UTR</label><div><input id="report-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Username or UTR" /><button className="user-action" type="submit" disabled={loading}>Search</button></div></form>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loading ? <p>Loading deposit data...</p> : rows.length === 0 ? <p>No deposits found for these filters.</p> : <div className="user-table-wrap"><table className="user-table"><thead><tr><th>Date</th><th>Bank</th><th>Username</th><th>Amount</th><th>UTR</th><th>Remark</th><th>Done by</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.deposit_date}</td><td>{row.bank_short_name}</td><td>{row.username}</td><td>{Number(row.amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td><td>{row.utr_number}</td><td>{row.remark || "—"}</td><td>{row.done_by}</td></tr>)}</tbody></table></div>}
        <div className="user-pagination"><button type="button" className="user-action" disabled={page === 0 || loading} onClick={() => { setPage(page - 1); setLoading(true); }}>Previous</button><span>Page {page + 1}</span><button type="button" className="user-action" disabled={!hasMore || loading} onClick={() => { setPage(page + 1); setLoading(true); }}>Next</button></div>
      </section>
    </>
  );
}
