"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import BonusList from "./bonus-list";

type Client = { id: string; username: string };

function todayDate() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

export default function Bonus() {
  const router = useRouter();
  const dateRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [doneBy, setDoneBy] = useState("");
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
    fetch("/api/profile", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        const result: { username?: string; error?: string } = await response.json();
        if (!response.ok || !result.username) throw new Error(result.error || "Could not load your username.");
        setDoneBy(result.username);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load your username.");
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
        .finally(() => {
          if (!controller.signal.aborted) setClientsLoading(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [clientText, router, selectedClient]);

  function changeClient(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setClientText(value);
    const match = clients.find((client) => client.username.toLowerCase() === value.toLowerCase());
    setSelectedClient(match || null);
    setSuggestionsOpen(true);
    setSaveError("");
  }

  function chooseClient(client: Client) {
    setClientText(client.username);
    setSelectedClient(client);
    setSuggestionsOpen(false);
    setSaveError("");
  }

  function handleClientKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setSuggestionsOpen(false);
      return;
    }
    if (event.key === "ArrowDown" && clients.length) {
      event.preventDefault();
      setSuggestionsOpen(true);
      setActiveIndex((index) => (index + 1) % clients.length);
      return;
    }
    if (event.key === "ArrowUp" && clients.length) {
      event.preventDefault();
      setSuggestionsOpen(true);
      setActiveIndex((index) => (index - 1 + clients.length) % clients.length);
      return;
    }
    if (event.key === "Enter" && suggestionsOpen && clients[activeIndex]) {
      event.preventDefault();
      chooseClient(clients[activeIndex]);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    if (!selectedClient) {
      setSaveError("Choose a client from the suggestions.");
      return;
    }
    savingRef.current = true;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaveError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/bonuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: data.get("date"),
          client_id: selectedClient.id,
          username: selectedClient.username,
          amount: data.get("amount"),
          remark: data.get("remark"),
        }),
      });
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      const result: { saved?: boolean; error?: string } = await response.json();
      if (!response.ok || !result.saved) {
        setSaveError(result.error || "Could not save bonus.");
        return;
      }
      form.reset();
      if (dateRef.current) dateRef.current.value = todayDate();
      setClientText("");
      setSelectedClient(null);
      setClients([]);
      setSuggestionsOpen(false);
      setSuccess("Bonus saved successfully.");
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
      <h1>Bonus</h1>
      <p className="dashboard-subtitle">Choose an existing client and enter the bonus details.</p>
      <section className="dashboard-empty bank-form-card" aria-label="Bonus form">
        <form onSubmit={handleSubmit}>
          <fieldset className="deposit-fields" disabled={saving}>
            <div className="bank-form-grid">
              <div>
                <label htmlFor="bonus-date">Date</label>
                <input ref={dateRef} id="bonus-date" name="date" type="date" required />
              </div>
              <div className="client-suggestion-field">
                <label htmlFor="bonus-client">Client username</label>
                <input
                  id="bonus-client"
                  name="username"
                  value={clientText}
                  onChange={changeClient}
                  onFocus={() => {
                    if (clientText.trim()) setSuggestionsOpen(true);
                  }}
                  onBlur={() => window.setTimeout(() => setSuggestionsOpen(false), 120)}
                  onKeyDown={handleClientKeyDown}
                  placeholder={clientsLoading ? "Searching clients..." : "Type and choose a client"}
                  maxLength={100}
                  autoComplete="off"
                  required
                  aria-describedby="bonus-client-hint"
                  aria-autocomplete="list"
                  aria-expanded={suggestionsOpen}
                  aria-controls="bonus-client-suggestions"
                  role="combobox"
                />
                {suggestionsOpen && clientText.trim() && !selectedClient && (
                  <div id="bonus-client-suggestions" className="client-suggestions" role="listbox" aria-label="Client suggestions">
                    <div className="client-suggestion-search" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg>
                      <span>{clientText || "Type a client username or search..."}</span>
                    </div>
                    <p className="client-suggestions-title">Suggestions</p>
                    {clientsLoading ? (
                      <p className="client-suggestion-state">Searching clients...</p>
                    ) : clients.length === 0 ? (
                      <p className="client-suggestion-state">No client found</p>
                    ) : clients.map((client, index) => (
                      <button
                        key={client.id}
                        type="button"
                        role="option"
                        aria-selected={index === activeIndex}
                        className={index === activeIndex ? "is-active" : ""}
                        onMouseEnter={() => setActiveIndex(index)}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => chooseClient(client)}
                      >
                        <span className="client-suggestion-icon" aria-hidden="true">
                          <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.5" /><path d="M5 20v-1.5A6.5 6.5 0 0 1 11.5 12h1A6.5 6.5 0 0 1 19 18.5V20" /></svg>
                        </span>
                        <span>{client.username}</span>
                      </button>
                    ))}
                  </div>
                )}
                <p id="bonus-client-hint" className="field-hint">{selectedClient ? `Selected: ${selectedClient.username}` : "Client must be selected from the suggestions."}</p>
              </div>
              <div>
                <label htmlFor="bonus-amount">Amount</label>
                <input id="bonus-amount" name="amount" type="number" min="0.01" max="999999999999.99" step="0.01" placeholder="Enter amount" required />
              </div>
              <div>
                <label htmlFor="bonus-remark">Remark</label>
                <input id="bonus-remark" name="remark" placeholder="Enter remark (optional)" maxLength={2000} />
              </div>
              <div>
                <label htmlFor="bonus-done-by">Done by</label>
                <input id="bonus-done-by" name="done_by" value={doneBy} placeholder={error ? "Username unavailable" : "Loading username..."} readOnly />
              </div>
            </div>
            {error && <p className="error" role="alert">{error}</p>}
            {saveError && <p className="error" role="alert">{saveError}</p>}
            {success && <p className="success" role="status">{success}</p>}
            <button className="submit-button bank-submit" type="submit" disabled={saving || !doneBy || !selectedClient}>{saving ? "Saving..." : "Save bonus"}</button>
          </fieldset>
        </form>
      </section>
      <BonusList revision={revision} />
    </>
  );
}
