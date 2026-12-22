"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type Bank = {
  id: string;
  short_name: string;
  bank_name: string;
  holder_name: string;
  account_number?: string;
  ifsc_code?: string;

  opening_balance?: number | null;
  banking_username?: string | null;
  banking_password?: string | null;
  card_number?: string | null;
  card_expiry?: string | null;
  atm_pin?: string | null;
  atm_cvv?: string | null;
  upi_pin?: string | null;
  login_pin?: string | null;
  t_pin?: string | null;
    buy_date?: string;
  start_date?: string;
  end_date?: string | null;
  vendor_name?: string | null;
  rent?: number | null;
  created_at: string;
  Status: string;
};

const fieldLabels: Record<string, string> = {
  short_name: "Short name",
  bank_name: "Bank name",
  holder_name: "Holder name",
  account_number: "Account number",
  ifsc_code: "IFSC code",
  buy_date: "Buy date",
  start_date: "Start date",
  end_date: "End date",
  vendor_name: "Vendor name",
  rent: "Rent",
  opening_balance: "Opening balance",
  banking_username: "Internet banking username",
  banking_password: "Internet banking password",
  card_number: "Card number",
  card_expiry: "Card expiry",
  atm_pin: "ATM PIN",
  atm_cvv: "CVV",
  upi_pin: "UPI PIN",
  login_pin: "Login PIN",
  t_pin: "Transaction PIN",
  Status: "Status",
  created_at: "Created",
};

const editableFields = [
  "short_name", "bank_name", "holder_name", "account_number", "ifsc_code",
  "buy_date", "start_date", "end_date", "vendor_name", "rent", "opening_balance",
  "banking_username", "banking_password", "card_number", "card_expiry",
  "atm_pin", "atm_cvv", "upi_pin", "login_pin", "t_pin",
] as const;

function textValue(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

export default function BankList({ revision }: { revision: number }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Bank | null>(null);
  const [dialogMode, setDialogMode] = useState<"view" | "edit">("view");
  const [canManage, setCanManage] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/banks?page=${page}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: { banks?: Bank[]; hasMore?: boolean; canManage?: boolean; error?: string } = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok || !result.banks) throw new Error(result.error || "Could not load banks.");
        setBanks(result.banks);
        setHasMore(!!result.hasMore);
        setCanManage(!!result.canManage);
        setError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setBanks([]);
          setError(cause instanceof Error ? cause.message : "Could not load banks.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, refresh, revision, router]);

  useEffect(() => {
    if (selected && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [selected]);

  function openDialog(bank: Bank, mode: "view" | "edit") {
    setDialogMode(mode);
    setSelected(bank);
  }

  function closeDialog() {
    dialogRef.current?.close();
    setSelected(null);
  }

  async function updateStatus(bank: Bank) {
    const status = bank.Status.toLowerCase() === "active" ? "inactive" : "active";
    setBusyId(bank.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/banks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bank.id, status }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not update bank status.");
        return;
      }
      setNotice(`Bank marked ${status}.`);
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setBusyId("");
    }
  }

  async function deleteBank(bank: Bank) {
    if (!window.confirm(`Delete "${bank.short_name}"? This cannot be undone.`)) return;
    setBusyId(bank.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/banks", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bank.id }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not delete bank.");
        return;
      }
      setNotice("Bank deleted successfully.");
      if (banks.length === 1 && page > 0) setPage(page - 1);
      else setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setBusyId("");
    }
  }

  async function saveBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const data = new FormData(event.currentTarget);
    setBusyId(selected.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/banks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selected.id,
          ...Object.fromEntries(editableFields.map((field) => [field, data.get(field) ?? ""])),
        }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not update bank.");
        return;
      }
      closeDialog();
      setNotice("Bank updated successfully.");
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="dashboard-empty user-list bank-list" aria-labelledby="banks-title">
      <div className="user-list-heading">
        <div><h2 id="banks-title">Banks</h2><p>Manage bank status and details.</p></div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {loading ? <p>Loading banks...</p> : banks.length === 0 ? <p>No banks found.</p> : (
        <div className="user-table-wrap">
          <table className="user-table">
            <thead><tr><th>Short name</th><th>Bank name</th><th>Holder name</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>{banks.map((bank) => {
              const active = bank.Status.toLowerCase() === "active";
              return (
                <tr key={bank.id}>
                  <td>{bank.short_name}</td>
                  <td>{bank.bank_name}</td>
                  <td>{bank.holder_name}</td>
                  <td>
                    {canManage ? <button type="button" role="switch" aria-checked={active} className={`bank-status-switch${active ? " is-active" : ""}`} disabled={!!busyId} onClick={() => updateStatus(bank)} aria-label={`${active ? "Deactivate" : "Activate"} ${bank.short_name}`}><span /></button> : <span className={`withdraw-status-label status-${active ? "success" : "failed"}`}>{active ? "Active" : "Inactive"}</span>}
                    {canManage && <span className="bank-status-label">{bank.Status}</span>}
                  </td>
                  <td><div className="user-actions">
                    <button type="button" className="user-action" onClick={() => openDialog(bank, "view")} disabled={!!busyId}>View</button>
                    {canManage && <button type="button" className="user-action" onClick={() => openDialog(bank, "edit")} disabled={!!busyId}>Edit</button>}
                    {canManage && <button type="button" className="user-action user-delete" onClick={() => deleteBank(bank)} disabled={!!busyId}>Delete</button>}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      <div className="user-pagination">
        <button type="button" className="user-action" disabled={page === 0 || loading || !!busyId} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page + 1}</span>
        <button type="button" className="user-action" disabled={!hasMore || loading || !!busyId} onClick={() => setPage(page + 1)}>Next</button>
      </div>

      <dialog ref={dialogRef} className="bank-dialog" onCancel={() => setSelected(null)}>
        {selected && (dialogMode === "view" ? (
          <>
            <div className="bank-dialog-heading">
              <div><h2>{selected.short_name}</h2><p>Full bank details</p></div>
              <button type="button" className="dialog-close" onClick={closeDialog} aria-label="Close bank details">&times;</button>
            </div>
            <dl className="bank-details">
              {[...editableFields, "Status", "created_at"].map((field) => (
                <div key={field}>
                  <dt>{fieldLabels[field]}</dt>
                  <dd><button type="button" title="Copy value" onClick={() => navigator.clipboard.writeText(textValue(selected[field as keyof Bank]))}>{textValue(selected[field as keyof Bank])}</button></dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <form onSubmit={saveBank}>
            <div className="bank-dialog-heading">
              <div><h2>Edit {selected.short_name}</h2><p>Update bank details</p></div>
              <button type="button" className="dialog-close" onClick={closeDialog} aria-label="Close edit bank">&times;</button>
            </div>
            <div className="bank-form-grid">
              {editableFields.map((field) => (
                <div key={field}>
                  <label htmlFor={`edit-bank-${field}`}>{fieldLabels[field]}{["short_name", "bank_name", "holder_name", "account_number", "ifsc_code", "buy_date", "start_date"].includes(field) ? " *" : ""}</label>
                  <input
                    id={`edit-bank-${field}`}
                    name={field}
                    type={field === "buy_date" || field === "start_date" || field === "end_date" ? "date" : field === "card_expiry" ? "month" : field === "rent" || field === "opening_balance" ? "number" : "text"}
                    step={field === "rent" || field === "opening_balance" ? "0.01" : undefined}
                    defaultValue={textValue(selected[field]) === "—" ? "" : String(selected[field])}
                    required={["short_name", "bank_name", "holder_name", "account_number", "ifsc_code", "buy_date", "start_date"].includes(field)}
                    maxLength={field === "short_name" ? 50 : field === "bank_name" ? 100 : field === "holder_name" || field === "banking_username" ? 200 : field === "account_number" ? 30 : undefined}
                  />
                </div>
              ))}
            </div>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="user-actions bank-dialog-actions">
              <button type="submit" className="user-action user-save" disabled={!!busyId}>{busyId ? "Saving..." : "Save changes"}</button>
              <button type="button" className="user-action" onClick={closeDialog} disabled={!!busyId}>Cancel</button>
            </div>
          </form>
        ))}
      </dialog>
    </section>
  );
}
