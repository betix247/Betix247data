"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Deposit = {
  id: string;
  deposit_date: string;
  bank_id: string;
  bank_short_name: string;
  username: string;
  amount: number;
  utr_number: string;
  remark: string | null;
  done_by: string;
  created_at: string;
};
type BankOption = { id: string; short_name: string };

function localToday() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function formatAmount(amount: number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

export default function DepositList({ revision }: { revision: number }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [banks, setBanks] = useState<BankOption[]>([]);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [days, setDays] = useState(1);
  const [bankId, setBankId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [startDate, setStartDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Deposit | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const endDate = localToday();
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      days: String(days),
      endDate,
      ...(bankId ? { bankId } : {}),
      ...(search ? { search } : {}),
    });
    fetch(`/api/deposits?${params}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result: {
          deposits?: Deposit[];
          total?: number;
          startDate?: string;
          hasMore?: boolean;
          error?: string;
        } = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !result.deposits) throw new Error(result.error || "Could not load deposits.");
        setDeposits(result.deposits);
        setTotal(result.total || 0);
        setStartDate(result.startDate || endDate);
        setHasMore(!!result.hasMore);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setDeposits([]);
          setTotal(0);
          setHasMore(false);
          setError(cause instanceof Error ? cause.message : "Could not load deposits.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [bankId, days, page, pageSize, refresh, revision, router, search]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/banks/options?includeInactive=1", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { banks?: BankOption[]; error?: string } = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !result.banks) throw new Error(result.error || "Could not load bank filters.");
        setBanks(result.banks);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load bank filters.");
      });
    return () => controller.abort();
  }, [router]);

  useEffect(() => {
    if (editing && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [editing]);

  function changeDays(value: number) {
    setLoading(true);
    setPage(0);
    setDays(value);
  }

  function changePageSize(value: number) {
    setLoading(true);
    setPage(0);
    setPageSize(value);
  }

  function changePage(value: number) {
    setLoading(true);
    setPage(value);
  }

  function changeBank(value: string) {
    setLoading(true);
    setPage(0);
    setBankId(value);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(0);
    setSearch(searchInput.trim());
  }

  function clearFilters() {
    setLoading(true);
    setPage(0);
    setBankId("");
    setSearchInput("");
    setSearch("");
  }

  function closeDialog() {
    dialogRef.current?.close();
    setEditing(null);
    setActionError("");
  }

  async function saveDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving) return;
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const response = await fetch("/api/deposits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          date: data.get("date"),
          bank_id: data.get("bank_id"),
          username: data.get("username"),
          amount: data.get("amount"),
          utr: data.get("utr"),
          remark: data.get("remark"),
        }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setActionError(result.error || "Could not update deposit entry.");
        return;
      }
      closeDialog();
      setNotice("Deposit entry updated successfully.");
      setLoading(true);
      setPage(0);
      setRefresh((value) => value + 1);
    } catch {
      setActionError("Could not connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-empty user-list deposit-list" aria-labelledby="deposits-title">
      <div className="deposit-list-heading">
        <div>
          <h2 id="deposits-title">Deposit entries</h2>
          <p>{startDate ? `${startDate} to ${localToday()} · ${total} entries` : "Loading date range..."}</p>
        </div>
        <div className="deposit-filters">
          <label>
            <span>Bank</span>
            <select value={bankId} onChange={(event) => changeBank(event.target.value)} disabled={loading}>
              <option value="">All banks</option>
              {banks.map((bank) => <option value={bank.id} key={bank.id}>{bank.short_name}</option>)}
            </select>
          </label>
          <label>
            <span>Period</span>
            <select value={days} onChange={(event) => changeDays(Number(event.target.value))} disabled={loading}>
              <option value={1}>Today</option>
              <option value={3}>Last 3 days</option>
              <option value={7}>Last 7 days</option>
              <option value={15}>Last 15 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </label>
          <label>
            <span>Rows</span>
            <select value={pageSize} onChange={(event) => changePageSize(Number(event.target.value))} disabled={loading}>
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
          <form className="deposit-search" onSubmit={submitSearch}>
            <label htmlFor="deposit-search">Search username or UTR</label>
            <div>
              <input id="deposit-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Username or UTR" maxLength={100} />
              <button type="submit" className="user-action" disabled={loading}>Search</button>
            </div>
          </form>
          {(bankId || search) && <button type="button" className="user-action deposit-clear-filter" onClick={clearFilters} disabled={loading}>Clear</button>}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {loading ? <p>Loading deposits...</p> : !error && deposits.length === 0 ? <p>No deposit entries found for this period.</p> : (
        <div className="user-table-wrap">
          <table className="user-table">
            <thead><tr><th>Date</th><th>Bank</th><th>Username</th><th>Amount</th><th>UTR number</th><th>Remark</th><th>Done by</th><th>Action</th></tr></thead>
            <tbody>{deposits.map((deposit) => (
              <tr key={deposit.id}>
                <td>{deposit.deposit_date}</td>
                <td>{deposit.bank_short_name}</td>
                <td>{deposit.username}</td>
                <td>{formatAmount(deposit.amount)}</td>
                <td>{deposit.utr_number}</td>
                <td>{deposit.remark || "—"}</td>
                <td>{deposit.done_by}</td>
                <td><button type="button" className="user-action" onClick={() => { setEditing(deposit); setActionError(""); setNotice(""); }}>Edit</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="user-pagination">
        <button type="button" className="user-action" disabled={page === 0 || loading} onClick={() => changePage(page - 1)}>Previous</button>
        <span>Page {page + 1}</span>
        <button type="button" className="user-action" disabled={!hasMore || loading} onClick={() => changePage(page + 1)}>Next</button>
      </div>
      <dialog ref={dialogRef} className="bank-dialog deposit-edit-dialog" onCancel={() => { setEditing(null); setActionError(""); }}>
        {editing && (
          <form onSubmit={saveDeposit}>
            <div className="bank-dialog-heading">
              <div><h2>Edit deposit</h2><p>Done by: {editing.done_by}</p></div>
              <button type="button" className="dialog-close" onClick={closeDialog} aria-label="Close edit deposit">&times;</button>
            </div>
            <div className="bank-form-grid">
              <div>
                <label htmlFor="edit-deposit-date">Date *</label>
                <input id="edit-deposit-date" name="date" type="date" defaultValue={editing.deposit_date} required />
              </div>
              <div>
                <label htmlFor="edit-deposit-bank">Bank *</label>
                <select id="edit-deposit-bank" name="bank_id" defaultValue={editing.bank_id} required>
                  {banks.map((bank) => <option value={bank.id} key={bank.id}>{bank.short_name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="edit-deposit-username">Username *</label>
                <input id="edit-deposit-username" name="username" defaultValue={editing.username} maxLength={100} required />
              </div>
              <div>
                <label htmlFor="edit-deposit-amount">Amount *</label>
                <input id="edit-deposit-amount" name="amount" type="number" min="0.01" max="999999999999.99" step="0.01" defaultValue={editing.amount} required />
              </div>
              <div>
                <label htmlFor="edit-deposit-utr">UTR number *</label>
                <input id="edit-deposit-utr" name="utr" defaultValue={editing.utr_number} maxLength={200} required />
              </div>
              <div>
                <label htmlFor="edit-deposit-remark">Remark</label>
                <input id="edit-deposit-remark" name="remark" defaultValue={editing.remark || ""} maxLength={2000} />
              </div>
            </div>
            {actionError && <p className="error" role="alert">{actionError}</p>}
            <div className="user-actions bank-dialog-actions">
              <button type="submit" className="user-action user-save" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
              <button type="button" className="user-action" onClick={closeDialog} disabled={saving}>Cancel</button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
