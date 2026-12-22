"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import DepositList from "./deposit-list";

type BankOption = { id: string; short_name: string };
type Client = { id: string; username: string };

function todayDate() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

export default function Deposit() {
  const router = useRouter();
  const dateRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [banks, setBanks] = useState<BankOption[]>([]);
  const [banksLoading, setBanksLoading] = useState(true);
  const [banksError, setBanksError] = useState("");
  const [revision, setRevision] = useState(0);
  const [clientText, setClientText] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (dateRef.current) dateRef.current.value = todayDate();

    const controller = new AbortController();
    fetch("/api/profile", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        const result: { username?: string; error?: string } = await response.json();
        if (!response.ok || !result.username) throw new Error(result.error || "Could not load your username.");
        setUsername(result.username);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load your username.");
        }
      });

    fetch("/api/banks/options", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        const result: { banks?: BankOption[]; error?: string } = await response.json();
        if (!response.ok || !result.banks) throw new Error(result.error || "Could not load banks.");
        setBanks(result.banks);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setBanksError(cause instanceof Error ? cause.message : "Could not load banks.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBanksLoading(false);
      });
    return () => controller.abort();
  }, [router]);

  useEffect(() => {
    if (clientText.trim().length < 1 || selectedClient?.username === clientText) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setClientsLoading(true);
      fetch(`/api/clients/options?search=${encodeURIComponent(clientText.trim())}`, { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (response.status === 401) return router.replace("/");
          const result: { clients?: Client[]; error?: string } = await response.json();
          if (!response.ok || !result.clients) throw new Error(result.error || "Could not load client suggestions.");
          setClients(result.clients); setActiveIndex(0); setSuggestionsOpen(true); setError("");
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load client suggestions.");
        })
        .finally(() => { if (!controller.signal.aborted) setClientsLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [clientText, router, selectedClient]);

  function changeClient(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setClientText(value);
    setSelectedClient(clients.find((client) => client.username.toLowerCase() === value.toLowerCase()) || null);
    setSuggestionsOpen(true);
    setSaveError("");
  }
  function chooseClient(client: Client) { setClientText(client.username); setSelectedClient(client); setSuggestionsOpen(false); setSaveError(""); }
  function handleClientKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") return setSuggestionsOpen(false);
    if (event.key === "ArrowDown" && clients.length) {
      event.preventDefault(); setSuggestionsOpen(true); setActiveIndex((index) => (index + 1) % clients.length);
    } else if (event.key === "ArrowUp" && clients.length) {
      event.preventDefault(); setSuggestionsOpen(true); setActiveIndex((index) => (index - 1 + clients.length) % clients.length);
    } else if (event.key === "Enter" && suggestionsOpen && clients[activeIndex]) {
      event.preventDefault(); chooseClient(clients[activeIndex]);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    if (!selectedClient) return setSaveError("Choose a client from the suggestions.");
    savingRef.current = true;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaveError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: data.get("date"),
          bank_id: data.get("bank_id"),
          client_id: selectedClient.id,
          username: selectedClient.username,
          amount: data.get("amount"),
          utr: data.get("utr"),
          remark: data.get("remark"),
        }),
      });
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      const result: { error?: string; saved?: boolean } = await response.json();
      if (!response.ok || !result.saved) {
        setSaveError(result.error || "Could not confirm the deposit was saved. Check database entries before retrying.");
        return;
      }
      form.reset();
      if (dateRef.current) dateRef.current.value = todayDate();
      setClientText(""); setSelectedClient(null); setClients([]); setSuggestionsOpen(false);
      setSuccess("Deposit saved successfully.");
      setRevision((value) => value + 1);
    } catch {
      setSaveError("Could not confirm the deposit was saved. Check database entries before retrying.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const nameCounts = new Map<string, number>();
  for (const bank of banks) nameCounts.set(bank.short_name, (nameCounts.get(bank.short_name) || 0) + 1);

  return (
    <>
      <p className="dashboard-eyebrow">TRANSACTIONS</p>
      <h1>Deposit</h1>
      <p className="dashboard-subtitle">Enter the deposit details below.</p>
      <section className="dashboard-empty bank-form-card" aria-label="Deposit form">
        <form onSubmit={handleSubmit}>
          <fieldset className="deposit-fields" disabled={saving}>
          <div className="bank-form-grid">
            <div>
              <label htmlFor="deposit-date">Date</label>
              <input ref={dateRef} id="deposit-date" name="date" type="date" required />
            </div>
            <div>
              <label htmlFor="deposit-bank">Bank short name</label>
              <select id="deposit-bank" name="bank_id" defaultValue="" required disabled={banksLoading || !!banksError || banks.length === 0} aria-describedby={banksError ? "deposit-bank-error" : undefined}>
                <option value="" disabled>{banksLoading ? "Loading banks..." : banksError ? "Banks unavailable" : banks.length === 0 ? "No active banks available" : "Select bank"}</option>
                {banks.map((bank) => (
                  <option value={bank.id} key={bank.id}>
                    {bank.short_name}{(nameCounts.get(bank.short_name) || 0) > 1 ? ` (${bank.id})` : ""}
                  </option>
                ))}
              </select>
              {banksError && <p id="deposit-bank-error" className="error" role="alert">{banksError}</p>}
            </div>
            <div className="client-suggestion-field">
              <label htmlFor="deposit-username">Username</label>
              <input id="deposit-username" name="username" value={clientText} onChange={changeClient} onFocus={() => { if (clientText.trim()) setSuggestionsOpen(true); }} onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 120)} onKeyDown={handleClientKeyDown} placeholder="Type and choose a client" maxLength={100} autoComplete="off" required aria-autocomplete="list" aria-expanded={suggestionsOpen} aria-controls="deposit-client-suggestions" role="combobox" />
              {suggestionsOpen && clientText.trim() && !selectedClient && <div id="deposit-client-suggestions" className="client-suggestions" role="listbox" aria-label="Client suggestions">
                <div className="client-suggestion-search" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg><span>{clientText}</span></div>
                <p className="client-suggestions-title">Suggestions</p>
                {clientsLoading ? <p className="client-suggestion-state">Searching clients...</p> : clients.length === 0 ? <p className="client-suggestion-state">No client found</p> : clients.map((client, index) => <button key={client.id} type="button" role="option" aria-selected={index === activeIndex} className={index === activeIndex ? "is-active" : ""} onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseClient(client)}><span className="client-suggestion-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.5" /><path d="M5 20v-1.5A6.5 6.5 0 0 1 11.5 12h1A6.5 6.5 0 0 1 19 18.5V20" /></svg></span><span>{client.username}</span></button>)}
              </div>}
              <p className="field-hint">{selectedClient ? `Selected: ${selectedClient.username}` : "Client must be selected from the suggestions."}</p>
            </div>
            <div>
              <label htmlFor="deposit-amount">Amount</label>
              <input id="deposit-amount" name="amount" type="number" min="0.01" max="999999999999.99" step="0.01" placeholder="Enter amount" required />
            </div>
            <div>
              <label htmlFor="deposit-utr">UTR number</label>
              <input id="deposit-utr" name="utr" placeholder="Enter UTR number" maxLength={200} required />
            </div>
            <div>
              <label htmlFor="deposit-remark">Remark</label>
              <input id="deposit-remark" name="remark" placeholder="Enter remark (optional)" maxLength={2000} />
            </div>
            <div>
              <label htmlFor="deposit-done-by">Done by</label>
              <input id="deposit-done-by" name="done_by" value={username} placeholder={error ? "Username unavailable" : "Loading username..."} readOnly />
            </div>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {saveError && <p className="error" role="alert">{saveError}</p>}
          {success && <p className="success" role="status">{success}</p>}
          <button className="submit-button bank-submit" type="submit" disabled={saving || banksLoading || !!banksError || banks.length === 0 || !username || !selectedClient}>{saving ? "Saving..." : "Save deposit"}</button>
          </fieldset>
        </form>
      </section>
      <DepositList revision={revision} />
    </>
  );
}
