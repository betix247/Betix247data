"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Client = {
  id: string;
  username: string;
  mobile_number: string | null;
  remark: string | null;
  created_at: string;
  is_active: boolean;
};

export default function UserData() {
  const router = useRouter();
  const [rows, setRows] = useState<Client[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [mobileFilter, setMobileFilter] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Client | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/clients?page=${page}&search=${encodeURIComponent(search)}&mobile=${mobileFilter}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { clients?: Client[]; hasMore?: boolean; total?: number; error?: string } = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !result.clients) throw new Error(result.error || "Could not load client data.");
        setRows(result.clients);
        setHasMore(!!result.hasMore);
        setTotal(result.total || 0);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load user data.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [mobileFilter, page, refresh, router, search]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/clients", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          username: data.get("username"),
          mobile_number: data.get("mobile_number"),
          remark: data.get("remark"),
        }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not save client data.");
        return;
      }
      form.reset();
      setEditing(null);
      setNotice(editing ? "Client updated successfully." : "Client added successfully.");
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  function searchUsers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(0);
    setSearch(searchInput.trim());
  }

  async function toggleClient(client: Client) {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/clients", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: client.id, is_active: !client.is_active }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) return router.replace("/");
      if (!response.ok) return setError(result.error || "Could not update client status.");
      setNotice(client.is_active ? "Client deactivated." : "Client activated.");
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <p className="dashboard-eyebrow">CLIENT DATA</p>
      <h1>Clients</h1>
      <p className="dashboard-subtitle">Clients are added automatically from deposits and can also be used later for withdrawals. Add mobile numbers and remarks here.</p>
      <section className="dashboard-empty bank-form-card" aria-label="Add client">
        <form onSubmit={save} key={editing?.id || "new"}>
          <div className="bank-form-grid">
            <div>
              <label htmlFor="deposit-master-username">Client username *</label>
              <input id="deposit-master-username" name="username" defaultValue={editing?.username || ""} maxLength={100} required />
            </div>
            <div>
              <label htmlFor="deposit-master-mobile">Mobile number</label>
              <input id="deposit-master-mobile" name="mobile_number" defaultValue={editing?.mobile_number || ""} inputMode="numeric" minLength={7} maxLength={15} pattern="[0-9]{7,15}" />
            </div>
            <div>
              <label htmlFor="deposit-master-remark">Remark</label>
              <input id="deposit-master-remark" name="remark" defaultValue={editing?.remark || ""} maxLength={2000} />
            </div>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {notice && <p className="success" role="status">{notice}</p>}
          <div className="user-actions">
            <button className="submit-button bank-submit" type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Add client"}</button>
            {editing && <button className="user-action" type="button" onClick={() => setEditing(null)} disabled={saving}>Cancel edit</button>}
          </div>
        </form>
      </section>
      <section className="dashboard-empty user-list" aria-labelledby="clients-title">
        <div className="deposit-list-heading">
          <div><h2 id="clients-title">Clients</h2><p>{total} total</p></div>
          <div className="deposit-filters">
            <label>
              <span>Mobile number</span>
              <select value={mobileFilter} onChange={(event) => { setMobileFilter(event.target.value); setLoading(true); setPage(0); }} disabled={loading}>
                <option value="">All clients</option>
                <option value="missing">Mobile not added</option>
                <option value="added">Mobile added</option>
              </select>
            </label>
            <form className="deposit-search" onSubmit={searchUsers}>
              <label htmlFor="username-search">Search client</label>
              <div>
                <input id="username-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Enter client username" />
                <button type="submit" className="user-action" disabled={loading}>Search</button>
              </div>
            </form>
          </div>
        </div>
        {loading ? <p>Loading client data...</p> : rows.length === 0 ? <p>No clients found.</p> : (
          <div className="user-table-wrap">
            <table className="user-table">
              <thead><tr><th>Username</th><th>Mobile number</th><th>Remark</th><th>Status</th><th>Added</th><th>Action</th></tr></thead>
              <tbody>{rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.username}</td>
                  <td>{row.mobile_number || "—"}</td>
                  <td>{row.remark || "—"}</td>
                  <td>
                    <button type="button" role="switch" aria-checked={row.is_active} className={`bank-status-switch${row.is_active ? " is-active" : ""}`} disabled={saving} onClick={() => toggleClient(row)} aria-label={`${row.is_active ? "Deactivate" : "Activate"} ${row.username}`}><span /></button>
                    <span className="bank-status-label">{row.is_active ? "Active" : "Inactive"}</span>
                  </td>
                  <td>{row.created_at.slice(0, 10)}</td>
                  <td><button type="button" className="user-action" onClick={() => { setEditing(row); setError(""); setNotice(""); }}>Edit</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div className="user-pagination">
          <button type="button" className="user-action" disabled={page === 0 || loading} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</button>
          <span>Page {page + 1}</span>
          <button type="button" className="user-action" disabled={!hasMore || loading} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</button>
        </div>
      </section>
    </>
  );
}
