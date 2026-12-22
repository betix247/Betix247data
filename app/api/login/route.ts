import { createClient } from "@supabase/supabase-js";
import { compare } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import {
  cleanSessions,
  cookieName,
  createSessionToken,
  isAvailable,
  requireUser,
  revokeSessionToken,
  sessionLifetime,
  sessions,
} from "../auth";

export async function GET(request: NextRequest) {
  cleanSessions();
  const token = request.cookies.get(cookieName)?.value;
  if (!token) {
    return NextResponse.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
  }
  const user = await requireUser(request);
  if (user instanceof NextResponse) {
    if (user.status === 401) {
      return NextResponse.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
    }
    return user;
  }
  return NextResponse.json({ authenticated: true, role: user.role }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!isAvailable()) {
    return NextResponse.json({ error: "Login is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server." }, { status: 503 });
  }
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: "Login is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server." }, { status: 503 });
  }
  if (serviceKey.startsWith("sb_publishable_")) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY must be a secret or service_role key, not a publishable key." }, { status: 503 });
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
    !("password" in body) || typeof body.password !== "string" ||
    !body.username || !body.password ||
    body.username.length > 256 || body.password.length > 1024
  ) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (Buffer.byteLength(body.password, "utf8") > 72) {
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  }
  let supabase;
  try {
    supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  } catch {
    console.error("Supabase login configuration is invalid.");
    return NextResponse.json({ error: "Login service is unavailable." }, { status: 503 });
  }
  const { data: user, error } = await supabase
    .from("users")
    .select("id,password")
    .eq("user_name", body.username)
    .maybeSingle();
  if (error) {
    console.error("Supabase user lookup failed.", error.code);
    return NextResponse.json({ error: "Login service is unavailable." }, { status: 503 });
  }
  if (!user) {
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  }
  if (typeof user.id !== "string" || typeof user.password !== "string" || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(user.password)) {
    console.error("A user has an invalid bcrypt password hash.");
    return NextResponse.json({ error: "Login service is unavailable." }, { status: 503 });
  }
  let validPassword: boolean;
  try {
    validPassword = await compare(body.password, user.password);
  } catch {
    console.error("Password verification failed.");
    return NextResponse.json({ error: "Login service is unavailable." }, { status: 503 });
  }
  if (!validPassword) {
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  }
  cleanSessions();
  const oldToken = request.cookies.get(cookieName)?.value;
  if (oldToken) sessions.delete(oldToken);
  const token = createSessionToken(user.id, user.password, serviceKey);
  sessions.set(token, { userId: user.id, expires: Date.now() + sessionLifetime * 1000 });
  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(cookieName, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionLifetime,
  });
  return response;
}

export async function DELETE(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value;
  if (token) revokeSessionToken(token);
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(cookieName, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
