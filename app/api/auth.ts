import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export const cookieName = "login_session";
export const sessionLifetime = 60 * 60 * 8;
type LoginSession = { expires: number; userId: string };
type SessionPayload = LoginSession & { issuedAt: number };
type SharedSessionGlobal = typeof globalThis & {
  __betix247Sessions?: Map<string, LoginSession>;
  __betix247RevokedSessions?: Set<string>;
};
const sharedGlobal = globalThis as SharedSessionGlobal;
export const sessions = sharedGlobal.__betix247Sessions ??= new Map<string, LoginSession>();
const revokedSessions = sharedGlobal.__betix247RevokedSessions ??= new Set<string>();
export const userIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function signature(payload: string, passwordHash: string, serviceKey: string) {
  return createHmac("sha256", `${serviceKey}:${passwordHash}`).update(payload).digest("base64url");
}

export function createSessionToken(userId: string, passwordHash: string, serviceKey: string) {
  const issuedAt = Date.now();
  const payload = Buffer.from(JSON.stringify({
    userId,
    issuedAt,
    expires: issuedAt + sessionLifetime * 1000,
  } satisfies SessionPayload)).toString("base64url");
  return `${payload}.${signature(payload, passwordHash, serviceKey)}`;
}

function parseSessionToken(token: string, passwordHash: string, serviceKey: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, suppliedSignature] = parts;
  const expectedSignature = signature(payload, passwordHash, serviceKey);
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      !parsed || typeof parsed !== "object" ||
      !("userId" in parsed) || typeof parsed.userId !== "string" || !userIdPattern.test(parsed.userId) ||
      !("issuedAt" in parsed) || typeof parsed.issuedAt !== "number" ||
      !("expires" in parsed) || typeof parsed.expires !== "number" ||
      parsed.expires <= parsed.issuedAt ||
      parsed.expires > parsed.issuedAt + sessionLifetime * 1000
    ) return null;
    return parsed as SessionPayload;
  } catch {
    return null;
  }
}

function tokenUserId(token: string) {
  try {
    const [payload] = token.split(".");
    if (!payload) return null;
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || !("userId" in parsed) || typeof parsed.userId !== "string" ||
        !userIdPattern.test(parsed.userId)) return null;
    return parsed.userId;
  } catch {
    return null;
  }
}

export function isAvailable() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function cleanSessions() {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expires <= now) sessions.delete(token);
  }
}

export async function requireUser(request: NextRequest) {
  if (!isAvailable()) {
    return NextResponse.json({ error: "User access is not configured on the server." }, { status: 503 });
  }
  cleanSessions();
  const token = request.cookies.get(cookieName)?.value;
  if (!token || revokedSessions.has(token)) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  const tokenOwnerId = tokenUserId(token);
  if (!tokenOwnerId) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.startsWith("sb_publishable_")) {
    return NextResponse.json({ error: "User access is not configured on the server." }, { status: 503 });
  }
  let supabase;
  try {
    supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  } catch {
    console.error("Supabase user access configuration is invalid.");
    return NextResponse.json({ error: "User access service is unavailable." }, { status: 503 });
  }
  const inMemorySession = sessions.get(token);
  const userId = inMemorySession?.userId;
  if (userId && userId !== tokenOwnerId) {
    sessions.delete(token);
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  const { data: actor, error } = await supabase.from("users")
    .select("role,user_name,password").eq("id", tokenOwnerId).maybeSingle();
  if (error) {
    console.error("Supabase user lookup failed.", error.code);
    return NextResponse.json({ error: "Could not verify user access." }, { status: 503 });
  }
  if (!actor || typeof actor.user_name !== "string" || typeof actor.password !== "string") {
    sessions.delete(token);
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  const session = parseSessionToken(token, actor.password, serviceKey);
  if (!session || session.userId !== tokenOwnerId || session.expires <= Date.now()) {
    sessions.delete(token);
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (!inMemorySession || inMemorySession.userId !== session.userId) {
    const { data: sessionActor, error: sessionActorError } = await supabase.from("users")
      .select("role,user_name").eq("id", session.userId).maybeSingle();
    if (sessionActorError || !sessionActor || typeof sessionActor.user_name !== "string") {
      sessions.delete(token);
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }
    sessions.set(token, { expires: session.expires, userId: session.userId });
    return { supabase, userId: session.userId, username: sessionActor.user_name, role: sessionActor.role };
  }
  return { supabase, userId: session.userId, username: actor.user_name, role: actor.role };
}

export async function requireAdmin(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  if (user.role !== "admin") {
    return NextResponse.json({ error: "Only administrators can manage users." }, { status: 403 });
  }
  return user;
}

export function revokeSessions(userId: string) {
  for (const [token, session] of sessions) {
    if (session.userId === userId) {
      revokedSessions.add(token);
      sessions.delete(token);
    }
  }
}

export function revokeSessionToken(token: string) {
  revokedSessions.add(token);
  sessions.delete(token);
}
