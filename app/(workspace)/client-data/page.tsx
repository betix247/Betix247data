"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type ClientReport = {
  id: string; username: string; depositCount: number; depositAmount: number;
  withdrawalCount: number; withdrawalAmount: number; bonusAmount: number;
  bankPnl: number; masterPnl: number;
};
type ClientEntry = {
  id: string;
  deposit_date?: string;
  withdrawal_date?: string;
  bonus_date?: string;
  bank_short_name?: string;
  username: string;
  amount: number;
  utr_number?: string;
  remark: string | null;
  status?: string;
  done_by: string;
};

function money(value: number) {
  return value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ClientData() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<ClientReport[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [detailType, setDetailType] = useState<"deposit" | "withdrawal" | "bonus">("deposit");
  const [detailUser, setDetailUser] = useState("");
  const [detailEntries, setDetailEntries] = useState<ClientEntry[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (detailUser && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [detailUser]);

  async function openEntries(client: ClientReport, type: "deposit" | "withdrawal" | "bonus") {
    setDetailType(type);
    setDetailUser(client.username);
    setDetailEntries([]);
    setDetailLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/client-data/entries?username=${encodeURIComponent(client.username)}&type=${type}`, { cache: "no-store" });
      if (response.status === 401) return router.replace("/");
      const result: { entries?: ClientEntry[]; error?: string } = await response.json();
      if (!response.ok || !result.entries) throw new Error(result.error || "Could not load entries.");
      setDetailEntries(result.entries);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load entries.");
      dialogRef.current?.close();
      setDetailUser("");
    } finally {
      setDetailLoading(false);
    }
  }

  function closeEntries() {
    dialogRef.current?.close();
    setDetailUser("");
    setDetailEntries([]);
  }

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
            <td>{row.username}</td><td>{row.depositCount}</td><td><button type="button" className="amount-link" onClick={() => openEntries(row, "deposit")}>{money(row.depositAmount)}</button></td><td>{row.withdrawalCount}</td><td><button type="button" className="amount-link" onClick={() => openEntries(row, "withdrawal")}>{money(row.withdrawalAmount)}</button></td><td><button type="button" className="amount-link" onClick={() => openEntries(row, "bonus")}>{money(row.bonusAmount)}</button></td>
            <td className={row.bankPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.bankPnl)}</td><td className={row.masterPnl < 0 ? "pnl-negative" : "pnl-positive"}>{money(row.masterPnl)}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>
      <dialog ref={dialogRef} className="bank-dialog client-entry-dialog" onCancel={() => { setDetailUser(""); setDetailEntries([]); }}>
        <div className="bank-dialog-heading">
          <div><h2>{detailUser}</h2><p>{detailType[0].toUpperCase() + detailType.slice(1)} entries</p></div>
          <button type="button" className="dialog-close" onClick={closeEntries} aria-label="Close client entries">&times;</button>
        </div>
        {detailLoading ? <p>Loading entries...</p> : detailEntries.length === 0 ? <p>No entries found.</p> : <div className="user-table-wrap"><table className="user-table">
          <thead><tr><th>Date</th><th>Bank</th><th>Amount</th><th>UTR</th><th>Status</th><th>Remark</th><th>Done by</th></tr></thead>
          <tbody>{detailEntries.map((entry) => <tr key={entry.id}>
            <td>{entry.deposit_date || entry.withdrawal_date || entry.bonus_date}</td><td>{entry.bank_short_name || "—"}</td><td>{money(entry.amount)}</td><td>{entry.utr_number || "—"}</td>
            <td>{entry.status ? <span className={`withdraw-status-label status-${entry.status}`}>{entry.status[0].toUpperCase() + entry.status.slice(1)}</span> : "—"}</td>
            <td>{entry.remark || "—"}</td><td>{entry.done_by}</td>
          </tr>)}</tbody>
        </table></div>}
      </dialog>
    </>
  );
}
