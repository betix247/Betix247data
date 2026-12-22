"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { documentItems, mainItems, type NavigationItem } from "./navigation";

function NavigationItems({ items, pathname, onNavigate }: { items: NavigationItem[]; pathname: string; onNavigate: () => void }) {
  return items.map((item) => {
    const content = <><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d={item.path} /></svg><span>{item.label}</span></>;
    const active = pathname === item.href;
    return <Link className={`sidebar-item${active ? " sidebar-item-active" : ""}`} href={item.href} aria-current={active ? "page" : undefined} onClick={onNavigate} key={item.label}>{content}</Link>;
  });
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [role, setRole] = useState("");
  const passwordDialogRef = useRef<HTMLDialogElement>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/login", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: { authenticated: boolean; role?: string } = await response.json();
        if (data.authenticated && data.role) {
          setRole(data.role);
          setReady(true);
        }
        else router.replace("/");
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not check your session. Please refresh the page.");
      });
    return () => controller.abort();
  }, [router]);

  async function handleLogout() {
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/login", { method: "DELETE" });
      if (!response.ok) throw new Error();
      router.replace("/");
    } catch {
      setError("Could not sign out. Please try again.");
      setLoading(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = data.get("currentPassword");
    const newPassword = data.get("newPassword");
    const confirmPassword = data.get("confirmPassword");
    setPasswordError("");
    setPasswordNotice("");
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setPasswordSaving(true);
    try {
      const response = await fetch("/api/profile/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setPasswordError(result.error || "Could not change password.");
        return;
      }
      form.reset();
      setPasswordNotice("Password changed successfully.");
    } catch {
      setPasswordError("Could not connect to the server.");
    } finally {
      setPasswordSaving(false);
    }
  }

  if (!ready) return <main className="dashboard-status" aria-live="polite">{error || "Checking session..."}</main>;

  return (
    <div className={`dashboard-page${sidebarCollapsed ? " sidebar-collapsed" : ""}${mobileSidebarOpen ? " mobile-sidebar-open" : ""}`} onKeyDown={(event) => {
      if (event.key === "Escape") setMobileSidebarOpen(false);
    }}>
      {mobileSidebarOpen && <button className="sidebar-backdrop" type="button" aria-label="Close navigation" onClick={() => setMobileSidebarOpen(false)} />}
      <aside className="dashboard-sidebar" id="dashboard-sidebar">
        <div className="brand dashboard-brand">
          <span className="brand-mark" aria-hidden="true">B</span>
          <span>BETIX<span className="brand-accent">247</span></span>
          <button className="sidebar-close" type="button" aria-label="Close navigation" onClick={() => setMobileSidebarOpen(false)}>&times;</button>
        </div>
        <nav className="sidebar-nav" aria-label="Dashboard navigation">
          <NavigationItems items={mainItems.filter((item) => item.href !== "/add-user" || role === "admin")} pathname={pathname} onNavigate={() => setMobileSidebarOpen(false)} />
          <p className="sidebar-section">Reports</p>
          <NavigationItems items={documentItems.filter((item) => item.href !== "/follow-up" || role === "admin")} pathname={pathname} onNavigate={() => setMobileSidebarOpen(false)} />
        </nav>
        <p className="sidebar-note">More sections coming soon</p>
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-header">
          <div className="dashboard-header-title">
            <button className="sidebar-toggle desktop-sidebar-toggle" type="button" aria-label={sidebarCollapsed ? "Open navigation" : "Collapse navigation"} aria-controls="dashboard-sidebar" aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
            </button>
            <button className="sidebar-toggle mobile-sidebar-toggle" type="button" aria-label={mobileSidebarOpen ? "Close navigation" : "Open navigation"} aria-controls="dashboard-sidebar" aria-expanded={mobileSidebarOpen} onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <span>{[...mainItems, ...documentItems].find((item) => item.href === pathname)?.label ?? "Dashboard"}</span>
          </div>
          <div className="header-actions">
            <button className="logout-button" onClick={() => { setPasswordError(""); setPasswordNotice(""); passwordDialogRef.current?.showModal(); }} disabled={loading}>Change password</button>
            <button className="logout-button" onClick={handleLogout} disabled={loading}>{loading ? "Signing out..." : "Sign out"}</button>
          </div>
        </header>
        <div className="dashboard-content">
          {error && <p className="error" role="alert">{error}</p>}
          {children}
        </div>
      </main>
      <dialog ref={passwordDialogRef} className="bank-dialog password-dialog">
        <form onSubmit={changePassword}>
          <div className="bank-dialog-heading">
            <div><h2>Change password</h2><p>Use at least 8 characters.</p></div>
            <button type="button" className="dialog-close" onClick={() => passwordDialogRef.current?.close()} aria-label="Close change password">&times;</button>
          </div>
          <label htmlFor="current-password">Current password</label>
          <input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required />
          <label htmlFor="new-password">New password</label>
          <input id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
          <label htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required />
          {passwordError && <p className="error" role="alert">{passwordError}</p>}
          {passwordNotice && <p className="success" role="status">{passwordNotice}</p>}
          <div className="user-actions bank-dialog-actions">
            <button type="submit" className="user-action user-save" disabled={passwordSaving}>{passwordSaving ? "Saving..." : "Change password"}</button>
            <button type="button" className="user-action" onClick={() => passwordDialogRef.current?.close()} disabled={passwordSaving}>Close</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
