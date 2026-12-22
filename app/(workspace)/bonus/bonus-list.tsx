"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Bonus = {
  id: string;
  bonus_date: string;
  client_id: string;
  username: string;
  amount: number;
  remark: string | null;
  done_by: string;
};
type Client = { id: string; username: string };

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function formatAmount(amount: number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

export default function BonusList({ revision }: { revision: number }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [days, setDays] = useState(1);
  const [clientId, setClientId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [startDate, setStartDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Bonus | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page), pageSize: String(pageSize), days: String(days), endDate: localToday(),
      ...(clientId ? { clientId } : {}),
      ...(search ? { search } : {}),
    });
    fetch(`/api/bonuses?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { bonuses?: Bonus[]; total?: number; startDate?: string; hasMore?: boolean; error?: string } = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !result.bonuses) throw new Error(result.error || "Could not load bonus entries.");
        setBonuses(result.bonuses);
        setTotal(result.total || 0);
        setStartDate(result.startDate || localToday());
        setHasMore(!!result.hasMore);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setBonuses([]);
          setTotal(0);
          setHasMore(false);
          setError(cause instanceof Error ? cause.message : "Could not load bonus entries.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [clientId, days, page, pageSize, refresh, revision, router, search]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/clients/options", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { clients?: Client[]; error?: string } = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !result.clients) throw new Error(result.error || "Could not load clients.");
        setClients(result.clients);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load clients.");
      });
    return () => controller.abort();
  }, [router]);

  useEffect(() => {
    if (editing && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [editing]);

  function resetPage() {
    setLoading(true);
    setPage(0);
  }

  async function saveBonus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving) return;
    const data = new FormData(event.currentTarget);
    const selected = clients.find((client) => client.id === data.get("client_id"));
    if (!selected) {
      setActionError("Choose a valid client.");
      return;
    }
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch("/api/bonuses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          date: data.get("date"),
          client_id: selected.id,
          username: selected.username,
          amount: data.get("amount"),
          remark: data.get("remark"),
        }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setActionError(result.error || "Could not update bonus entry.");
        return;
      }
      dialogRef.current?.close();
      setEditing(null);
      setNotice("Bonus entry updated successfully.");
      resetPage();
      setRefresh((value) => value + 1);
    } catch {
      setActionError("Could not connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-empty user-list deposit-list" aria-labelledby="bonuses-title">
      <div className="deposit-list-heading">
        <div><h2 id="bonuses-title">Bonus entries</h2><p>{startDate ? `${startDate} to ${localToday()} · ${total} entries` : "Loading date range..."}</p></div>
        <div className="deposit-filters">
          <label><span>Client</span><select value={clientId} onChange={(event) => { setClientId(event.target.value); resetPage(); }} disabled={loading}>
            <option value="">All clients</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.username}</option>)}
          </select></label>
          <label><span>Period</span><select value={days} onChange={(event) => { setDays(Number(event.target.value)); resetPage(); }} disabled={loading}>
            <option value={1}>Today</option><option value={3}>Last 3 days</option><option value={7}>Last 7 days</option><option value={15}>Last 15 days</option><option value={30}>Last 30 days</option>
          </select></label>
          <label><span>Rows</span><select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); resetPage(); }} disabled={loading}>
            <option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
          </select></label>
          <form className="deposit-search" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); resetPage(); }}>
            <label htmlFor="bonus-search">Search client</label><div><input id="bonus-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Client username" /><button className="user-action" type="submit" disabled={loading}>Search</button></div>
          </form>
          {(clientId || search) && <button type="button" className="user-action deposit-clear-filter" disabled={loading} onClick={() => { setClientId(""); setSearchInput(""); setSearch(""); resetPage(); }}>Clear</button>}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {loading ? <p>Loading bonuses...</p> : !error && bonuses.length === 0 ? <p>No bonus entries found for this period.</p> : (
        <div className="user-table-wrap"><table className="user-table">
          <thead><tr><th>Date</th><th>Client username</th><th>Amount</th><th>Remark</th><th>Done by</th><th>Action</th></tr></thead>
          <tbody>{bonuses.map((bonus) => <tr key={bonus.id}>
            <td>{bonus.bonus_date}</td><td>{bonus.username}</td><td>{formatAmount(bonus.amount)}</td><td>{bonus.remark || "—"}</td><td>{bonus.done_by}</td>
            <td><button type="button" className="user-action" onClick={() => { setEditing(bonus); setActionError(""); setNotice(""); }}>Edit</button></td>
          </tr>)}</tbody>
        </table></div>
      )}
      <div className="user-pagination">
        <button type="button" className="user-action" disabled={page === 0 || loading} onClick={() => { setPage(page - 1); setLoading(true); }}>Previous</button>
        <span>Page {page + 1}</span>
        <button type="button" className="user-action" disabled={!hasMore || loading} onClick={() => { setPage(page + 1); setLoading(true); }}>Next</button>
      </div>
      <dialog ref={dialogRef} className="bank-dialog" onCancel={() => { setEditing(null); setActionError(""); }}>
        {editing && <form onSubmit={saveBonus}>
          <div className="bank-dialog-heading"><div><h2>Edit bonus</h2><p>Done by: {editing.done_by}</p></div><button type="button" className="dialog-close" onClick={() => { dialogRef.current?.close(); setEditing(null); }} aria-label="Close edit bonus">&times;</button></div>
          <div className="bank-form-grid">
            <div><label htmlFor="edit-bonus-date">Date *</label><input id="edit-bonus-date" name="date" type="date" defaultValue={editing.bonus_date} required /></div>
            <div><label htmlFor="edit-bonus-client">Client *</label><select id="edit-bonus-client" name="client_id" defaultValue={editing.client_id} required>{clients.map((client) => <option key={client.id} value={client.id}>{client.username}</option>)}</select></div>
            <div><label htmlFor="edit-bonus-amount">Amount *</label><input id="edit-bonus-amount" name="amount" type="number" min="0.01" max="999999999999.99" step="0.01" defaultValue={editing.amount} required /></div>
            <div><label htmlFor="edit-bonus-remark">Remark</label><input id="edit-bonus-remark" name="remark" defaultValue={editing.remark || ""} maxLength={2000} /></div>
          </div>
          {actionError && <p className="error" role="alert">{actionError}</p>}
          <div className="user-actions bank-dialog-actions"><button type="submit" className="user-action user-save" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button><button type="button" className="user-action" onClick={() => { dialogRef.current?.close(); setEditing(null); }} disabled={saving}>Cancel</button></div>
        </form>}
      </dialog>
    </section>
  );
}
