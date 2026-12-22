"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Withdrawal = {
  id: string; withdrawal_date: string; bank_id: string; bank_short_name: string;
  client_id: string; username: string; amount: number; utr_number: string;
  remark: string | null; status: "success" | "pending" | "failed"; done_by: string;
};
type Bank = { id: string; short_name: string };
type Client = { id: string; username: string };

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}
function amount(value: number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export default function WithdrawList({ revision }: { revision: number }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Withdrawal[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [days, setDays] = useState(1);
  const [bankId, setBankId] = useState("");
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Withdrawal | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page), pageSize: String(pageSize), days: String(days), endDate: localToday(),
      ...(bankId ? { bankId } : {}), ...(status ? { status } : {}), ...(search ? { search } : {}),
    });
    fetch(`/api/withdrawals?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { withdrawals?: Withdrawal[]; total?: number; startDate?: string; hasMore?: boolean; error?: string } = await response.json();
        if (response.status === 401) return router.replace("/");
        if (!response.ok || !result.withdrawals) throw new Error(result.error || "Could not load withdrawals.");
        setRows(result.withdrawals); setTotal(result.total || 0); setStartDate(result.startDate || localToday());
        setHasMore(!!result.hasMore); setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setRows([]); setTotal(0); setHasMore(false);
          setError(cause instanceof Error ? cause.message : "Could not load withdrawals.");
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [bankId, days, page, pageSize, refresh, revision, router, search, status]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/banks/options?includeInactive=1", { cache: "no-store", signal: controller.signal }),
      fetch("/api/clients/options", { cache: "no-store", signal: controller.signal }),
    ]).then(async ([bankResponse, clientResponse]) => {
      if (bankResponse.status === 401 || clientResponse.status === 401) return router.replace("/");
      const bankData: { banks?: Bank[]; error?: string } = await bankResponse.json();
      const clientData: { clients?: Client[]; error?: string } = await clientResponse.json();
      if (!bankResponse.ok || !bankData.banks) throw new Error(bankData.error || "Could not load banks.");
      if (!clientResponse.ok || !clientData.clients) throw new Error(clientData.error || "Could not load clients.");
      setBanks(bankData.banks); setClients(clientData.clients);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load filters.");
    });
    return () => controller.abort();
  }, [router]);

  useEffect(() => { if (editing && !dialogRef.current?.open) dialogRef.current?.showModal(); }, [editing]);
  function resetPage() { setLoading(true); setPage(0); }
  function closeDialog() { dialogRef.current?.close(); setEditing(null); setActionError(""); }

  async function updateStatus(row: Withdrawal, status: string) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/withdrawals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, status }) });
      const result: { error?: string } = await response.json();
      if (response.status === 401) return router.replace("/");
      if (!response.ok) return setError(result.error || "Could not update status.");
      setNotice("Withdrawal status updated.");
      setRefresh((value) => value + 1);
    } catch { setError("Could not connect to the server."); }
    finally { setSaving(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const data = new FormData(event.currentTarget);
    const client = clients.find((item) => item.id === data.get("client_id"));
    if (!client) return setActionError("Choose a valid client.");
    setSaving(true); setActionError("");
    try {
      const response = await fetch("/api/withdrawals", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id, date: data.get("date"), bank_id: data.get("bank_id"),
          client_id: client.id, username: client.username, amount: data.get("amount"),
          utr: data.get("utr"), remark: data.get("remark"), status: data.get("status"),
        }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) return router.replace("/");
      if (!response.ok) return setActionError(result.error || "Could not update withdrawal.");
      closeDialog(); setNotice("Withdrawal updated successfully."); resetPage(); setRefresh((value) => value + 1);
    } catch { setActionError("Could not connect to the server."); }
    finally { setSaving(false); }
  }

  return (
    <section className="dashboard-empty user-list deposit-list" aria-labelledby="withdrawals-title">
      <div className="deposit-list-heading">
        <div><h2 id="withdrawals-title">Withdrawal entries</h2><p>{startDate ? `${startDate} to ${localToday()} · ${total} entries` : "Loading date range..."}</p></div>
        <div className="deposit-filters">
          <label><span>Bank</span><select value={bankId} onChange={(event) => { setBankId(event.target.value); resetPage(); }} disabled={loading}><option value="">All banks</option>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.short_name}</option>)}</select></label>
          <label><span>Status</span><select className={status ? `status-${status}` : ""} value={status} onChange={(event) => { setStatus(event.target.value); resetPage(); }} disabled={loading}><option value="">All status</option><option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option></select></label>
          <label><span>Period</span><select value={days} onChange={(event) => { setDays(Number(event.target.value)); resetPage(); }} disabled={loading}><option value={1}>Today</option><option value={3}>Last 3 days</option><option value={7}>Last 7 days</option><option value={15}>Last 15 days</option><option value={30}>Last 30 days</option></select></label>
          <label><span>Rows</span><select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); resetPage(); }} disabled={loading}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
          <form className="deposit-search" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); resetPage(); }}><label htmlFor="withdraw-search">Search username or UTR</label><div><input id="withdraw-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Username or UTR" /><button className="user-action" type="submit" disabled={loading}>Search</button></div></form>
          {(bankId || status || search) && <button type="button" className="user-action deposit-clear-filter" disabled={loading} onClick={() => { setBankId(""); setStatus(""); setSearchInput(""); setSearch(""); resetPage(); }}>Clear</button>}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
      {loading ? <p>Loading withdrawals...</p> : !error && rows.length === 0 ? <p>No withdrawal entries found for this period.</p> : <div className="user-table-wrap"><table className="user-table">
        <thead><tr><th>Date</th><th>Bank</th><th>Username</th><th>Amount</th><th>UTR</th><th>Remark</th><th>Status</th><th>Done by</th><th>Action</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <td>{row.withdrawal_date}</td><td>{row.bank_short_name}</td><td>{row.username}</td><td>{amount(row.amount)}</td><td>{row.utr_number}</td><td>{row.remark || "—"}</td>
          <td><select className={`withdraw-status status-${row.status}`} value={row.status} disabled={saving} onChange={(event) => updateStatus(row, event.target.value)} aria-label={`Status for ${row.username}`}><option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option></select></td>
          <td>{row.done_by}</td><td><button type="button" className="user-action" disabled={saving} onClick={() => { setEditing(row); setActionError(""); }}>Edit</button></td>
        </tr>)}</tbody>
      </table></div>}
      <div className="user-pagination"><button type="button" className="user-action" disabled={page === 0 || loading} onClick={() => { setPage(page - 1); setLoading(true); }}>Previous</button><span>Page {page + 1}</span><button type="button" className="user-action" disabled={!hasMore || loading} onClick={() => { setPage(page + 1); setLoading(true); }}>Next</button></div>
      <dialog ref={dialogRef} className="bank-dialog" onCancel={() => { setEditing(null); setActionError(""); }}>
        {editing && <form onSubmit={save}>
          <div className="bank-dialog-heading"><div><h2>Edit withdrawal</h2><p>Done by: {editing.done_by}</p></div><button type="button" className="dialog-close" onClick={closeDialog} aria-label="Close edit withdrawal">&times;</button></div>
          <div className="bank-form-grid">
            <div><label htmlFor="edit-withdraw-date">Date *</label><input id="edit-withdraw-date" name="date" type="date" defaultValue={editing.withdrawal_date} required /></div>
            <div><label htmlFor="edit-withdraw-bank">Bank *</label><select id="edit-withdraw-bank" name="bank_id" defaultValue={editing.bank_id} required>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.short_name}</option>)}</select></div>
            <div><label htmlFor="edit-withdraw-client">Client *</label><select id="edit-withdraw-client" name="client_id" defaultValue={editing.client_id} required>{clients.map((client) => <option key={client.id} value={client.id}>{client.username}</option>)}</select></div>
            <div><label htmlFor="edit-withdraw-amount">Amount *</label><input id="edit-withdraw-amount" name="amount" type="number" min="0.01" max="999999999999.99" step="0.01" defaultValue={editing.amount} required /></div>
            <div><label htmlFor="edit-withdraw-utr">UTR *</label><input id="edit-withdraw-utr" name="utr" defaultValue={editing.utr_number} maxLength={200} required /></div>
            <div><label htmlFor="edit-withdraw-remark">Remark</label><input id="edit-withdraw-remark" name="remark" defaultValue={editing.remark || ""} maxLength={2000} /></div>
            <div><label htmlFor="edit-withdraw-status">Status *</label><select id="edit-withdraw-status" name="status" defaultValue={editing.status}><option value="success">Success</option><option value="pending">Pending</option><option value="failed">Failed</option></select></div>
          </div>
          {actionError && <p className="error" role="alert">{actionError}</p>}
          <div className="user-actions bank-dialog-actions"><button type="submit" className="user-action user-save" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button><button type="button" className="user-action" onClick={closeDialog} disabled={saving}>Cancel</button></div>
        </form>}
      </dialog>
    </section>
  );
}
