"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Daily = { date: string; deposit: number; withdrawal: number; bonus: number; bankPnl: number; masterPnl: number };
type Bank = { bank: string; deposit: number; withdrawal: number };
type Recent = { id: string; type: string; date: string; reference: string; username: string; amount: number; status: string; createdAt: string };
type DashboardData = {
  summary: {
    depositCount: number; depositAmount: number; successfulWithdrawCount: number; withdrawalAmount: number;
    pendingCount: number; pendingAmount: number; failedCount: number; bonusAmount: number;
    bankPnl: number; masterPnl: number; activeBanks: number; inactiveBanks: number; clientCount: number; clientsWithoutMobile: number;
  };
  series: Daily[];
  banks: Bank[];
  recent: Recent[];
};

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function money(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function shortDate(value: string) {
  const [, month, day] = value.split("-");
  return `${day}/${month}`;
}

export default function Dashboard() {
  const router = useRouter();
  const [days, setDays] = useState("1");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const pollingStopped = useRef(false);

  const loadDashboard = useCallback(async (forceRefresh = false, initial = false) => {
    if (!initial) setRefreshing(true);
    const query = forceRefresh ? "&refresh=1" : "";
    try {
      const response = await fetch(`/api/dashboard?days=${days}&endDate=${today()}${query}`, { cache: "no-store" });
      const result: DashboardData & { error?: string } = await response.json();
      if (response.status === 401) {
        pollingStopped.current = true;
        router.replace("/");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Could not load dashboard.");
      setData(result); setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [days, router]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void loadDashboard(false, true), 0);
    const timer = window.setInterval(() => {
      if (!pollingStopped.current && document.visibilityState === "visible") void loadDashboard(false);
    }, 15_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [loadDashboard]);

  function changeDays(value: string) {
    pollingStopped.current = false;
    setLoading(true);
    setDays(value);
  }

  async function download() {
    setDownloading(true);
    setError("");
    try {
      const response = await fetch(`/api/dashboard/export?days=${days}&endDate=${today()}`);
      if (response.status === 401) return router.replace("/");
      if (!response.ok) {
        const result: { error?: string } = await response.json();
        throw new Error(result.error || "Could not download dashboard data.");
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `dashboard-${days}-${today()}.xls`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not download dashboard data.");
    } finally {
      setDownloading(false);
    }
  }

  const maxDaily = data ? Math.max(1, ...data.series.flatMap((day) => [day.deposit, day.withdrawal, day.bonus])) : 1;
  const maxBank = data ? Math.max(1, ...data.banks.flatMap((bank) => [bank.deposit, bank.withdrawal])) : 1;

  return (
    <>
      <div className="dashboard-page-heading">
        <div><p className="dashboard-eyebrow">OVERVIEW</p><h1>Dashboard</h1><p className="dashboard-subtitle">Live operational summary and P&amp;L overview.</p></div>
        <div className="dashboard-controls">
          <label className="dashboard-period"><span>Period</span><select value={days} onChange={(event) => changeDays(event.target.value)} disabled={loading || refreshing}><option value="1">Today</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="all">All time</option></select></label>
          <button type="button" className="user-action dashboard-download icon-button" onClick={download} disabled={loading || refreshing || downloading} aria-label="Download Excel" title="Download Excel">
            {downloading ? <span className="download-spinner" aria-hidden="true" /> : <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v11m-4-4 4 4 4-4M5 17v3h14v-3" /></svg>}
          </button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {loading && !data ? <section className="dashboard-empty"><p>Loading dashboard...</p></section> : data && (
        <>
          <div className="metric-grid">
            <Metric label="Deposits" value={money(data.summary.depositAmount)} meta={`${data.summary.depositCount} entries`} tone="green" />
            <Metric label="Successful withdrawals" value={money(data.summary.withdrawalAmount)} meta={`${data.summary.successfulWithdrawCount} entries`} tone="blue" />
            <Metric label="Bonus" value={money(data.summary.bonusAmount)} meta="Issued in period" tone="purple" />
            <Metric label="Bank P&L" value={money(data.summary.bankPnl)} meta="Deposit − withdrawal" tone={data.summary.bankPnl >= 0 ? "green" : "red"} />
            <Metric label="Master P&L" value={money(data.summary.masterPnl)} meta="Deposit + bonus − withdrawal" tone={data.summary.masterPnl >= 0 ? "green" : "red"} />
            <Metric label="Pending withdrawals" value={money(data.summary.pendingAmount)} meta={`${data.summary.pendingCount} pending`} tone="orange" />
            <Metric label="Active banks" value={String(data.summary.activeBanks)} meta={`${data.summary.inactiveBanks} inactive`} tone="green" />
            <Metric label="Clients" value={String(data.summary.clientCount)} meta={`${data.summary.clientsWithoutMobile} without mobile`} tone="blue" />
          </div>

          <div className="dashboard-chart-grid">
            <section className="dashboard-empty dashboard-chart-card">
              <div className="dashboard-card-heading"><div><h2>Deposit vs withdrawal</h2><p>{days === "1" ? "Today" : days === "all" ? "All time" : `Last ${days} days`} transaction volume</p></div><Legend /></div>
              <div className="bar-chart" role="img" aria-label="Daily deposit, withdrawal and bonus bar chart">
                {data.series.map((day) => <div className="bar-chart-day" key={day.date}>
                  <div className="bar-chart-bars">
                    <span className="chart-bar deposit-bar" style={{ height: `${Math.max(2, day.deposit / maxDaily * 100)}%` }} title={`Deposit ${money(day.deposit)}`} />
                    <span className="chart-bar withdraw-bar" style={{ height: `${Math.max(2, day.withdrawal / maxDaily * 100)}%` }} title={`Withdrawal ${money(day.withdrawal)}`} />
                    <span className="chart-bar bonus-bar" style={{ height: `${Math.max(2, day.bonus / maxDaily * 100)}%` }} title={`Bonus ${money(day.bonus)}`} />
                  </div>
                  <span>{shortDate(day.date)}</span>
                </div>)}
              </div>
            </section>
            <section className="dashboard-empty dashboard-chart-card">
              <div className="dashboard-card-heading"><div><h2>Bank movement</h2><p>Top banks by volume</p></div><Legend /></div>
              {data.banks.length === 0 ? <p className="dashboard-muted">No bank movement in this period.</p> : <div className="bank-bar-list">
                {data.banks.map((bank) => <div className="bank-bar-row" key={bank.bank}>
                  <div className="bank-bar-label"><span>{bank.bank}</span><span>{money(bank.deposit)} / {money(bank.withdrawal)}</span></div>
                  <div className="bank-bar-track"><span className="deposit-bar" style={{ width: `${bank.deposit / maxBank * 100}%` }} /><span className="withdraw-bar" style={{ width: `${bank.withdrawal / maxBank * 100}%` }} /></div>
                </div>)}
              </div>}
            </section>
          </div>

          <div className="dashboard-lower-grid">
            <section className="dashboard-empty dashboard-recent">
              <div className="dashboard-card-heading"><div><h2>Recent activity</h2><p>Latest deposits, withdrawals and bonuses</p></div></div>
              {data.recent.length === 0 ? <p className="dashboard-muted">No activity in this period.</p> : <div className="user-table-wrap"><table className="user-table">
                <thead><tr><th>Type</th><th>Date</th><th>Username</th><th>Reference</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>{data.recent.map((row) => <tr key={row.id}><td><span className={`activity-type activity-${row.type.toLowerCase()}`}>{row.type}</span></td><td>{row.date}</td><td>{row.username}</td><td>{row.reference || "—"}</td><td>{money(row.amount)}</td><td><span className={`withdraw-status-label status-${row.status}`}>{row.status[0].toUpperCase() + row.status.slice(1)}</span></td></tr>)}</tbody>
              </table></div>}
            </section>
            <section className="dashboard-empty dashboard-alerts">
              <div className="dashboard-card-heading"><div><h2>Attention needed</h2><p>Items to review</p></div></div>
              <Alert label="Pending withdrawals" value={data.summary.pendingCount} detail={money(data.summary.pendingAmount)} tone="pending" />
              <Alert label="Failed withdrawals" value={data.summary.failedCount} detail="Review these entries" tone="failed" />
              <Alert label="Inactive banks" value={data.summary.inactiveBanks} detail="Not shown for new entries" tone="neutral" />
              <Alert label="Clients without mobile" value={data.summary.clientsWithoutMobile} detail="Contact details missing" tone="neutral" />
            </section>
          </div>
        </>
      )}
    </>
  );
}

function Metric({ label, value, meta, tone }: { label: string; value: string; meta: string; tone: string }) {
  return <section className={`metric-card metric-${tone}`}><p>{label}</p><strong>{value}</strong><span>{meta}</span></section>;
}
function Legend() {
  return <div className="chart-legend"><span><i className="deposit-bar" />Deposit</span><span><i className="withdraw-bar" />Withdraw</span><span><i className="bonus-bar" />Bonus</span></div>;
}
function Alert({ label, value, detail, tone }: { label: string; value: number; detail: string; tone: string }) {
  return <div className={`dashboard-alert alert-${tone}`}><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>;
}
