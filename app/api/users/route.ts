import { hash } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, revokeSessions, userIdPattern } from "../auth";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  const pageValue = request.nextUrl.searchParams.get("page") || "0";
  if (!/^\d{1,5}$/.test(pageValue)) {
    return NextResponse.json({ error: "Invalid page." }, { status: 400 });
  }
  const offset = Number(pageValue) * 50;
  const { data, error } = await admin.supabase.from("users")
    .select("id,user_name,role").order("user_name").order("id").range(offset, offset + 50);
  if (error) {
    console.error("Supabase user list failed.", error.code);
    return NextResponse.json({ error: "Could not load users." }, { status: 503 });
  }
  return NextResponse.json(
    { users: data.slice(0, 50), hasMore: data.length > 50, currentUserId: admin.userId },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (
    !body || typeof body !== "object" ||
    !("username" in body) || typeof body.username !== "string" ||
    !("password" in body) || typeof body.password !== "string"
  ) {
    return NextResponse.json({ error: "Username and password are required." }, { status: 400 });
  }
  const username = body.username.trim();
  if (!username || Array.from(username).length > 100) {
    return NextResponse.json({ error: "Username must contain 1 to 100 characters." }, { status: 400 });
  }
  if (Array.from(body.password).length < 8 || Buffer.byteLength(body.password, "utf8") > 72) {
    return NextResponse.json({ error: "Password must be at least 8 characters and at most 72 UTF-8 bytes." }, { status: 400 });
  }
  let passwordHash: string;
  try {
    passwordHash = await hash(body.password, 12);
  } catch {
    console.error("Password hashing failed.");
    return NextResponse.json({ error: "Could not create user." }, { status: 503 });
  }
  const { error } = await admin.supabase.from("users").insert({
    user_name: username,
    password: passwordHash,
    role: "user",
  });
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "This username is already in use." }, { status: 409 });
    }
    console.error("Supabase user creation failed.", error.code);
    return NextResponse.json({ error: "Could not create user. Check server configuration." }, { status: 503 });
  }
  return NextResponse.json({ created: true }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "string" || !userIdPattern.test(body.id) ||
      !("username" in body) || typeof body.username !== "string" ||
      ("role" in body && body.role !== "user" && body.role !== "admin") ||
      !("password" in body) || typeof body.password !== "string") {
    return NextResponse.json({ error: "Invalid user details." }, { status: 400 });
  }
  const username = body.username.trim();
  if (!username || Array.from(username).length > 100) {
    return NextResponse.json({ error: "Username must contain 1 to 100 characters." }, { status: 400 });
  }
  const updates: { user_name: string; role?: string; password?: string } = { user_name: username };
  if ("role" in body && (body.role === "user" || body.role === "admin")) updates.role = body.role;
  if (body.password) {
    if (Array.from(body.password).length < 8 || Buffer.byteLength(body.password, "utf8") > 72) {
      return NextResponse.json({ error: "Password must be at least 8 characters and at most 72 UTF-8 bytes." }, { status: 400 });
    }
    try {
      updates.password = await hash(body.password, 12);
    } catch {
      console.error("Password hashing failed.");
      return NextResponse.json({ error: "Could not update user." }, { status: 503 });
    }
  }
  const { data, error } = await admin.supabase.from("users").update(updates).eq("id", body.id).select("id");
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "This username is already in use." }, { status: 409 });
    console.error("Supabase user update failed.", error.code);
    return NextResponse.json({ error: "Could not update user." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (updates.password) revokeSessions(body.id);
  return NextResponse.json({ updated: true, sessionRevoked: !!updates.password && body.id === admin.userId });
}

export async function DELETE(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Invalid request." }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("id" in body) || typeof body.id !== "string" || !userIdPattern.test(body.id)) {
    return NextResponse.json({ error: "Invalid user." }, { status: 400 });
  }
  const { data, error } = await admin.supabase.from("users").delete()
    .eq("id", body.id).neq("role", "admin").select("id");
  if (error) {
    if (error.code === "23503") return NextResponse.json({ error: "Cannot delete this user because related records exist." }, { status: 409 });
    console.error("Supabase user deletion failed.", error.code);
    return NextResponse.json({ error: "Could not delete user." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "User not found or an admin account cannot be deleted." }, { status: 409 });
  revokeSessions(body.id);
  return NextResponse.json({ deleted: true });
}
