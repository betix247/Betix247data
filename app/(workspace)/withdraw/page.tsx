"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import WithdrawList from "./withdraw-list";

type Client = { id: string; username: string };
type Bank = { id: string; short_name: string };

function todayDate() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

export default function Withdraw() {
  const router = useRouter();
  const dateRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [doneBy, setDoneBy] = useState("");
  const [banks, setBanks] = useState<Bank[]>([]);
  const [clientText, setClientText] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (dateRef.current) dateRef.current.value = todayDate();
    const controller = new AbortController();
    Promise.all([
      fetch("/api/profile", { cache: "no-store", signal: controller.signal }),
      fetch("/api/banks/options", { cache: "no-store", signal: controller.signal }),
    ]).then(async ([profileResponse, banksResponse]) => {
      if (profileResponse.status === 401 || banksResponse.status === 401) {
        router.replace("/");
        return;
      }
      const profile: { username?: string; error?: string } = await profileResponse.json();
      const bankData: { banks?: Bank[]; error?: string } = await banksResponse.json();
      if (!profileResponse.ok || !profile.username) throw new Error(profile.error || "Could not load your username.");
      if (!banksResponse.ok || !bankData.banks) throw new Error(bankData.error || "Could not load banks.");
      setDoneBy(profile.username);
      setBanks(bankData.banks);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load form data.");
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
          if (response.status === 401) {
            router.replace("/");
            return;
          }
          const result: { clients?: Client[]; error?: string } = await response.json();
          if (!response.ok || !result.clients) throw new Error(result.error || "Could not load client suggestions.");
          setClients(result.clients);
          setActiveIndex(0);
          setSuggestionsOpen(true);
          setError("");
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

  function chooseClient(client: Client) {
    setClientText(client.username);
    setSelectedClient(client);
    setSuggestionsOpen(false);
  }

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    if (!selectedClient) return setSaveError("Choose a client from the suggestions.");
    savingRef.current = true;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true); setSaveError(""); setSuccess("");
    try {
      const response = await fetch("/api/withdrawals", {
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
      if (response.status === 401) return router.replace("/");
      const result: { saved?: boolean; error?: string } = await response.json();
      if (!response.ok || !result.saved) return setSaveError(result.error || "Could not save withdrawal.");
      form.reset();
      if (dateRef.current) dateRef.current.value = todayDate();
      setClientText(""); setSelectedClient(null); setClients([]); setSuggestionsOpen(false);
      setSuccess("Withdrawal saved successfully.");
      setRevision((value) => value + 1);
    } catch {
      setSaveError("Could not connect to the server. Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <p className="dashboard-eyebrow">TRANSACTIONS</p>
      <h1>Withdraw</h1>
      <p className="dashboard-subtitle">Enter the withdrawal details below. New entries start as success.</p>
      <section className="dashboard-empty bank-form-card" aria-label="Withdraw form">
        <form onSubmit={submit}>
          <fieldset className="deposit-fields" disabled={saving}>
            <div className="bank-form-grid">
              <div><label htmlFor="withdraw-date">Date</label><input ref={dateRef} id="withdraw-date" name="date" type="date" required /></div>
              <div><label htmlFor="withdraw-bank">Bank name</label><select id="withdraw-bank" name="bank_id" defaultValue="" required disabled={!banks.length}><option value="" disabled>{banks.length ? "Select bank" : "No active banks available"}</option>{banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.short_name}</option>)}</select></div>
              <div className="client-suggestion-field">
                <label htmlFor="withdraw-client">Username</label>
                <input id="withdraw-client" name="username" value={clientText} onChange={changeClient} onFocus={() => { if (clientText.trim()) setSuggestionsOpen(true); }} onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 120)} onKeyDown={handleClientKeyDown} placeholder="Type and choose a client" maxLength={100} autoComplete="off" required aria-autocomplete="list" aria-expanded={suggestionsOpen} aria-controls="withdraw-client-suggestions" role="combobox" />
                {suggestionsOpen && clientText.trim() && !selectedClient && <div id="withdraw-client-suggestions" className="client-suggestions" role="listbox" aria-label="Client suggestions">
                  <div className="client-suggestion-search" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg><span>{clientText}</span></div>
                  <p className="client-suggestions-title">Suggestions</p>
                  {clientsLoading ? <p className="client-suggestion-state">Searching clients...</p> : clients.length === 0 ? <p className="client-suggestion-state">No client found</p> : clients.map((client, index) => <button key={client.id} type="button" role="option" aria-selected={index === activeIndex} className={index === activeIndex ? "is-active" : ""} onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseClient(client)}><span className="client-suggestion-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.5" /><path d="M5 20v-1.5A6.5 6.5 0 0 1 11.5 12h1A6.5 6.5 0 0 1 19 18.5V20" /></svg></span><span>{client.username}</span></button>)}
                </div>}
                <p className="field-hint">{selectedClient ? `Selected: ${selectedClient.username}` : "Client must be selected from the suggestions."}</p>
              </div>
              <div><label htmlFor="withdraw-amount">Amount</label><input id="withdraw-amount" name="amount" type="number" min="0.01" max="999999999999.99" step="0.01" required /></div>
              <div><label htmlFor="withdraw-utr">UTR</label><input id="withdraw-utr" name="utr" maxLength={200} required /></div>
              <div><label htmlFor="withdraw-remark">Remark</label><input id="withdraw-remark" name="remark" maxLength={2000} placeholder="Optional" /></div>
              <div><label htmlFor="withdraw-done-by">Done by</label><input id="withdraw-done-by" value={doneBy} placeholder={error ? "Username unavailable" : "Loading username..."} readOnly /></div>
            </div>
            {error && <p className="error" role="alert">{error}</p>}{saveError && <p className="error" role="alert">{saveError}</p>}{success && <p className="success" role="status">{success}</p>}
            <button className="submit-button bank-submit" type="submit" disabled={saving || !doneBy || !selectedClient || !banks.length}>{saving ? "Saving..." : "Save withdrawal"}</button>
          </fieldset>
        </form>
      </section>
      <WithdrawList revision={revision} />
    </>
  );
}
