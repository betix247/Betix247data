"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import BankList from "./bank-list";

export default function AddBank() {
  const router = useRouter();
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [revision, setRevision] = useState(0);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/profile", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return router.replace("/");
        const result: { role?: string; error?: string } = await response.json();
        if (!response.ok || !result.role) throw new Error(result.error || "Could not verify access.");
        setIsAdmin(result.role === "admin");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not verify access.");
      });
    return () => controller.abort();
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/banks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries([
          "short_name", "bank_name", "holder_name", "account_number", "ifsc_code",
          "buy_date", "start_date", "end_date", "vendor_name", "rent",
          "opening_balance", "banking_username", "card_expiry","transaction_pin","banking_password","card_last_four","atm_pin","cvv","upi_pin","login_pin",
        ].map((field) => [field, data.get(field) ?? ""]))),
      });
      const result: { saved?: boolean; error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok || !result.saved) {
        setError(result.error || "Could not save the bank.");
        return;
      }
      form.reset();
      setSuccess("Bank saved successfully.");
      setRevision((value) => value + 1);
    } catch {
      setError("Could not connect to the server. Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <p className="dashboard-eyebrow">BANK MANAGEMENT</p>
      <h1>{isAdmin === false ? "Banks" : "Add bank"}</h1>
      <p className="dashboard-subtitle">{isAdmin === false ? "View the available bank list below." : "Enter the bank details below. Fields marked with * are required."}</p>

      {isAdmin && <section className="dashboard-empty bank-form-card" aria-label="Add bank form">
        <form onSubmit={handleSubmit}>
          <fieldset className="bank-form-section">
            <legend>Bank details</legend>
            <div className="bank-form-grid">
              <div>
                <label htmlFor="short-name">Short name *</label>
                <input id="short-name" name="short_name" maxLength={50} placeholder="Enter short name" required />
              </div>
              <div>
                <label htmlFor="bank-name">Bank name *</label>
                <input id="bank-name" name="bank_name" maxLength={100} placeholder="Enter bank name" required />
              </div>
              <div>
                <label htmlFor="holder-name">Holder name *</label>
                <input id="holder-name" name="holder_name" maxLength={200} placeholder="Enter account holder name" required />
              </div>
              <div>
                <label htmlFor="account-number">Account number *</label>
                <input id="account-number" name="account_number" type="text" inputMode="numeric" minLength={6} maxLength={30} pattern="[0-9]{6,30}" placeholder="Enter account number" autoComplete="off" required />
              </div>
              <div>
                <label htmlFor="ifsc-code">IFSC code *</label>
                <input id="ifsc-code" name="ifsc_code" maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" placeholder="Enter IFSC code" autoComplete="off" required />
              </div>
            </div>
          </fieldset>

          <fieldset className="bank-form-section">
            <legend>Dates and vendor</legend>
            <div className="bank-form-grid">
              <div>
                <label htmlFor="buy-date">Buy date *</label>
                <input id="buy-date" name="buy_date" type="date" required />
              </div>
              <div>
                <label htmlFor="start-date">Start date *</label>
                <input id="start-date" name="start_date" type="date" required />
              </div>
              <div>
                <label htmlFor="end-date">End date</label>
                <input id="end-date" name="end_date" type="date" />
              </div>
              <div>
                <label htmlFor="vendor-name">Vendor name</label>
                <input id="vendor-name" name="vendor_name" maxLength={200} placeholder="Enter vendor name" />
              </div>
            </div>
          </fieldset>

          <fieldset className="bank-form-section">
            <legend>Additional details</legend>
            <div className="bank-form-grid">
              <div>
                <label htmlFor="rent">Rent</label>
                <input id="rent" name="rent" type="number" min="-999999999999.99" max="999999999999.99" step="0.01" placeholder="Enter rent" />
              </div>
              <div>
                <label htmlFor="opening-balance">Opening balance</label>
                <input id="opening-balance" name="opening_balance" type="number" min="-999999999999.99" max="999999999999.99" step="0.01" placeholder="Enter opening balance" />
              </div>
              <div>
                <label htmlFor="banking-username">Internet banking username</label>
                <input id="banking-username" name="banking_username" maxLength={200} placeholder="Enter username" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="banking-password">Internet banking Password</label>
                <input id="banking-password" name="banking_password" placeholder="Enter password"  />
              </div>
              <div>
                <label htmlFor="card-last-four">Card digits</label>
                <input id="card-last-four" name="card_last_four" inputMode="numeric" minLength={12} maxLength={20} pattern="[0-9]{12,20}" placeholder="12 to 20 digit ATM number" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="card-expiry">Card expiry</label>
                <input id="card-expiry" name="card_expiry" type="month" />
              </div>
              <div>
                <label htmlFor="atm-pin">ATM Pin</label>
                <input id="atm-pin" name="atm_pin" inputMode="numeric" placeholder="ATM Pin" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="cvv">CVV</label>
                <input id="cvv" name="cvv"  inputMode="numeric" maxLength={4} placeholder="CVV" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="upi-pin">Upi pin</label>
                <input id="upi-pin" name="upi_pin" inputMode="numeric" placeholder="Enter UPI pin" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="login-pin">login pin</label>
                <input id="login-pin" name="login_pin"  inputMode="numeric" placeholder="Enter login pin" autoComplete="off" />
              </div>
              <div>
                <label htmlFor="transaction-pin">transaction pin</label>
                <input id="transaction-pin" name="transaction_pin" inputMode="numeric" placeholder="Enter transaction pin" autoComplete="off" />
              </div>
            </div>
            <p className="bank-form-notice">Passwords, full card digits, CVV and PINs are stored.</p>
          </fieldset>

          {error && <p className="error" role="alert">{error}</p>}
          {success && <p className="success" role="status">{success}</p>}
          <button className="submit-button bank-submit" type="submit" disabled={saving}>{saving ? "Saving..." : "Save bank"}</button>
        </form>
      </section>}
      <BankList revision={revision} />
    </>
  );
}
