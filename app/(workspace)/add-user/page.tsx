"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import UserList from "./user-list";

export default function AddUser() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [revision, setRevision] = useState(0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    setSuccess("");
    setLoading(true);
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: data.get("username"), password: data.get("password") }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not create user.");
        return;
      }
      form.reset();
      setSuccess("User created successfully.");
      setRevision((value) => value + 1);
    } catch {
      setError("Could not connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <p className="dashboard-eyebrow">USER MANAGEMENT</p>
      <h1>Add user</h1>
      <p className="dashboard-subtitle">Create a new user account. Only administrators can add users.</p>
      <section className="dashboard-empty add-user-card">
        <form onSubmit={handleSubmit}>
          <label htmlFor="new-username">Username</label>
          <input id="new-username" name="username" type="text" placeholder="Enter username" autoComplete="off" maxLength={100} required />
          <label htmlFor="new-password">Password</label>
          <input id="new-password" name="password" type="password" placeholder="Enter password" autoComplete="new-password" minLength={8} required />
          <p className="field-hint">At least 8 characters; maximum 72 UTF-8 bytes.</p>
          {error && <p className="error" role="alert">{error}</p>}
          {success && <p className="success" role="status">{success}</p>}
          <button className="submit-button" type="submit" disabled={loading}>{loading ? "Creating user..." : "Create user"}</button>
        </form>
      </section>
      <UserList revision={revision} />
    </>
  );
}
