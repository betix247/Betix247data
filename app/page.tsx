"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/login", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: { authenticated: boolean } = await response.json();
        if (data.authenticated) {
          router.replace("/dashboard");
        } else {
          setChecking(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("Could not check your session. Please refresh the page.");
          setChecking(false);
        }
      });
    return () => controller.abort();
  }, [router]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: formData.get("username"),
          password: formData.get("password"),
        }),
      });
      const data: { error?: string } = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to sign in. Please try again.");
        return;
      }
      form.reset();
      router.replace("/dashboard");
    } catch {
      setError("Could not connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="ambient ambient-one" aria-hidden="true" />
      <div className="ambient ambient-two" aria-hidden="true" />
      <div className="login-shell">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">B</span>
          <span>BETIX<span className="brand-accent">247</span></span>
        </div>

        <section className="login-card" aria-labelledby="login-title">
          <div className="card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <rect x="4.5" y="10" width="15" height="10" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5" />
            </svg>
          </div>
              <h1 id="login-title">Welcome back</h1>
              <p className="subtitle">Sign in to continue to your account.</p>
              <form onSubmit={handleLogin}>
                <label htmlFor="username">Username</label>
                <input id="username" name="username" type="text" placeholder="Enter your username" autoComplete="username" required maxLength={256} />

                <label htmlFor="password">Password</label>
                <div className="password-field">
                  <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" required maxLength={1024} />
                  <button type="button" className="show-password" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>

                {error && <p className="error" role="alert">{error}</p>}
                <button className="submit-button" type="submit" disabled={loading || checking}>
                  {checking ? "Checking session..." : loading ? "Signing in..." : "Sign in"}
                  {!loading && !checking && <span aria-hidden="true"> &rarr;</span>}
                </button>
              </form>
        </section>
        <p className="footer-note">Your account. Your space.</p>
      </div>
    </main>
  );
}
