"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type User = { id: string; user_name: string; role: string };
type UserListResponse = { users: User[]; hasMore: boolean; currentUserId: string; error?: string };

export default function UserList({ revision }: { revision: number }) {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<User | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/users?page=${page}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result: UserListResponse = await response.json();
        if (response.status === 401) {
          router.replace("/");
          return;
        }
        if (!response.ok) throw new Error(result.error || "Could not load users.");
        setUsers(result.users);
        setHasMore(result.hasMore);
        setCurrentUserId(result.currentUserId);
        setListError("");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setUsers([]);
          setListError(cause instanceof Error ? cause.message : "Could not load users.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, refresh, revision, router]);

  async function saveUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const data = new FormData(event.currentTarget);
    const role = data.get("role");
    if (editing.id === currentUserId && editing.role === "admin" && role !== "admin" &&
        !window.confirm("Changing your own role will remove your admin access. Continue?")) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing.id,
          username: data.get("username"),
          password: data.get("password"),
          ...(role !== editing.role ? { role } : {}),
        }),
      });
      const result: { error?: string; sessionRevoked?: boolean } = await response.json();
      if (response.status === 401 || result.sessionRevoked) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not update user.");
        return;
      }
      setEditing(null);
      setNotice("User updated successfully.");
      setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteUser(user: User) {
    if (!window.confirm(`Delete "${user.user_name}"? This cannot be undone.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id }),
      });
      const result: { error?: string } = await response.json();
      if (response.status === 401) {
        router.replace("/");
        return;
      }
      if (!response.ok) {
        setError(result.error || "Could not delete user.");
        return;
      }
      setEditing(null);
      setNotice("User deleted successfully.");
      if (users.length === 1 && page > 0) setPage(page - 1);
      else setRefresh((value) => value + 1);
    } catch {
      setError("Could not connect to the server.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-empty user-list" aria-labelledby="users-title">
      <div className="user-list-heading">
        <div><h2 id="users-title">Users</h2><p>Manage usernames, roles and passwords.</p></div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {listError && <p className="error" role="alert">{listError}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {loading ? <p>Loading users...</p> : listError ? null : users.length === 0 ? <p>No users found.</p> : (
        <div className="user-table-wrap">
          <table className="user-table">
            <thead><tr><th>Username</th><th>Role</th><th>Actions</th></tr></thead>
            <tbody>{users.map((user) => (
              <tr key={user.id}>
                <td>{user.user_name}{user.id === currentUserId ? " (you)" : ""}</td>
                <td>{user.role}</td>
                <td><div className="user-actions">
                  <button type="button" className="user-action" onClick={() => { setEditing(user); setError(""); setNotice(""); }} disabled={saving} aria-label={`Edit ${user.user_name}`}>Edit</button>
                  <button type="button" className="user-action user-delete" onClick={() => deleteUser(user)} disabled={saving || user.role === "admin"} title={user.role === "admin" ? "Admin accounts cannot be deleted" : undefined} aria-label={`Delete ${user.user_name}`}>Delete</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!listError && <div className="user-pagination">
        <button type="button" className="user-action" disabled={page === 0 || loading || saving} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</button>
        <span>Page {page + 1}</span>
        <button type="button" className="user-action" disabled={!hasMore || loading || saving} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</button>
      </div>}
      {editing && (
        <form className="edit-user-form" key={editing.id} onSubmit={saveUser}>
          <h2>Edit {editing.user_name}</h2>
          <label htmlFor="edit-username">Username</label>
          <input id="edit-username" name="username" defaultValue={editing.user_name} maxLength={100} required />
          <label htmlFor="edit-role">Role</label>
          <select id="edit-role" name="role" defaultValue={editing.role}>
            {editing.role !== "user" && editing.role !== "admin" && <option value={editing.role}>{editing.role}</option>}
            <option value="user">User</option><option value="admin">Admin</option>
          </select>
          <label htmlFor="edit-password">New password</label>
          <input id="edit-password" name="password" type="password" autoComplete="new-password" placeholder="Leave blank to keep current password" minLength={8} />
          <p className="field-hint">At least 8 characters; maximum 72 UTF-8 bytes. Changing a password signs that user out.</p>
          <div className="user-actions">
            <button type="submit" className="user-action user-save" disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
            <button type="button" className="user-action" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
