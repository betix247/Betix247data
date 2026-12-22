"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type ClientReport = {
  id: string; username: string; depositCount: number; depositAmount: number;
  withdrawalCount: number; withdrawalAmount: number; bonusAmount: number;
  bankPnl: number; masterPnl: number;
};

function money(value: number) {
  return value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ClientData() {
  const router = useRouter();
  const [rows, setRows] = useState<ClientReport[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/client-data?search=${encodeURIComponent(search)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { rows?: ClientReport[]; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.rows) throw new Error(result.error || "Could not load client data.");
        setRows(result.rows); setError("");
      })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load client data."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [router, search]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setSearch(searchInput.trim());
  }

  async function download() {
    setDownloading(true); setError("");
    try {
      const response = await fetch(`/api/client-data/export?search=${encodeURIComponent(search)}`);
      if (response.status === 401) return router.replace("/");
      if (!response.ok) { const result: { error?: string } = await response.json(); throw new Error(result.error || "Could not download client data."); }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = "client-data.xls"; document.body.append(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not download client data."); }
    finally { setDownloading(false); }
  }

  return (
    <>
      <p className="dashboard-eyebrow">REPORTS</p>
      <h1>Client data</h1>
      <p className="dashboard-subtitle">All-time client-wise deposit, withdrawal and P&amp;L totals.</p>
      <section className="dashboard-empty user-list report-list" aria-labelledby="client-report-title">
        <div className="deposit-list-heading">
          <div><h2 id="client-report-title">Client summary</h2><p>{rows.length} clients</p></div>
          <button type="button" className="user-action user-save" onClick={download} disabled={downloading || loading}>{downloading ? "Preparing..." : "Download Excel"}</button>
        </div>
        <form className="deposit-search client-report-search" onSubmit={submitSearch}>
          <label htmlFor="client-report-search">Search client</label>
          <div><input id="client-report-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Enter username" /><button className="user-action" type="submit" disabled={loading}>Search</button></div>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {loading ? <p>Loading client data...</p> : rows.length === 0 ? <p>No clients found.</p> : <div className="user-table-wrap"><table className="user-table client-report-table">
          <thead><tr><th>Username</th><th>Deposit count</th><th>Deposit amount</th><th>Withdraw count</th><th>Withdraw amount</th><th>Bonus</th><th>Bank P&amp;L</th><th>Master P&amp;L</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}>
            <td>{row.username}</td><td>{row.depositCount}</td><td>{money(row.depositAmount)}</td><td>{row.withdrawalCount}</td><td>{money(row.withdrawalAmount)}</td><td>{money(row.bonusAmount)}</td>
            <td className={row.bankPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.bankPnl)}</td><td className={row.masterPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.masterPnl)}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </>
  );
}
