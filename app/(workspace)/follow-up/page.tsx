"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type FollowUpRow = {
  id: string; username: string; mobileNumber: string; depositCount: number; depositAmount: number;
  withdrawalCount: number; withdrawalAmount: number; bonusAmount: number; bankPnl: number; masterPnl: number;
};

function money(value: number) {
  return value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function FollowUp() {
  const router = useRouter();
  const [days, setDays] = useState("7");
  const [rows, setRows] = useState<FollowUpRow[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [range, setRange] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const accessController = new AbortController();
    fetch("/api/profile", { cache: "no-store", signal: accessController.signal })
      .then(async (response) => {
        if (response.status === 401) return router.replace("/");
        const result: { role?: string; error?: string } = await response.json();
        if (!response.ok || !result.role) throw new Error(result.error || "Could not verify access.");
        if (result.role !== "admin") {
          router.replace("/dashboard");
          return;
        }
        setAllowed(true);
      })
      .catch((cause: unknown) => {
        if (!accessController.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not verify access.");
      });
    return () => accessController.abort();
  }, [router]);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    fetch(`/api/follow-up?days=${days}&search=${encodeURIComponent(search)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { rows?: FollowUpRow[]; startDate?: string; endDate?: string; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.rows) throw new Error(result.error || "Could not load follow-up clients.");
        setRows(result.rows); setRange(`${result.startDate} to ${result.endDate}`); setError("");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load follow-up clients."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [allowed, days, router, search]);

  function searchClients(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setSearch(searchInput.trim());
  }

  async function download() {
    setDownloading(true); setError("");
    try {
      const response = await fetch(`/api/follow-up/export?days=${days}&search=${encodeURIComponent(search)}`);
      if (response.status === 401) return router.replace("/");
      if (!response.ok) { const result: { error?: string } = await response.json(); throw new Error(result.error || "Could not download follow-up data."); }
      const url = URL.createObjectURL(await response.blob()); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `follow-up-${days}-days.xls`; document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not download follow-up data."); }
    finally { setDownloading(false); }
  }

  if (!allowed) return <main className="dashboard-status">{error || "Checking access..."}</main>;

  return (
    <>
      <p className="dashboard-eyebrow">REPORTS</p><h1>Follow up</h1>
      <p className="dashboard-subtitle">Clients with no deposit or withdrawal in the selected inactivity period.</p>
      <section className="dashboard-empty user-list report-list" aria-labelledby="follow-up-title">
        <div className="deposit-list-heading">
          <div><h2 id="follow-up-title">Inactive clients</h2><p>{range} · {rows.length} clients</p></div>
          <button type="button" className="user-action user-save" onClick={download} disabled={loading || downloading}>{downloading ? "Preparing..." : "Download Excel"}</button>
        </div>
        <div className="deposit-filters report-filters">
          <label><span>No activity in</span><select value={days} onChange={(event) => { setDays(event.target.value); setLoading(true); }} disabled={loading}><option value="7">Last 7 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="60">Last 60 days</option><option value="90">Last 90 days</option></select></label>
          <form className="deposit-search" onSubmit={searchClients}><label htmlFor="follow-up-search">Search client</label><div><input id="follow-up-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Enter username" /><button type="submit" className="user-action" disabled={loading}>Search</button></div></form>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {loading ? <p>Loading follow-up clients...</p> : rows.length === 0 ? <p>No inactive clients found for this period.</p> : <div className="user-table-wrap"><table className="user-table client-report-table">
          <thead><tr><th>Username</th><th>Deposit count</th><th>Deposit amount</th><th>Withdraw count</th><th>Withdraw amount</th><th>Bonus</th><th>Bank P&amp;L</th><th>Master P&amp;L</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><td>{row.username}</td><td>{row.depositCount}</td><td>{money(row.depositAmount)}</td><td>{row.withdrawalCount}</td><td>{money(row.withdrawalAmount)}</td><td>{money(row.bonusAmount)}</td><td className={row.bankPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.bankPnl)}</td><td className={row.masterPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.masterPnl)}</td></tr>)}</tbody>
        </table></div>}
      </section>
    </>
  );
}
