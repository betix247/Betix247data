import { compare, hash } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { cookieName, createSessionToken, requireUser, revokeSessionToken, sessionLifetime } from "../../auth";

export async function PATCH(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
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
    !("currentPassword" in body) || typeof body.currentPassword !== "string" ||
    !("newPassword" in body) || typeof body.newPassword !== "string"
  ) {
    return NextResponse.json({ error: "Current and new passwords are required." }, { status: 400 });
  }
  if (Array.from(body.newPassword).length < 8 || Buffer.byteLength(body.newPassword, "utf8") > 72) {
    return NextResponse.json({ error: "New password must be at least 8 characters and at most 72 UTF-8 bytes." }, { status: 400 });
  }
  if (body.currentPassword === body.newPassword) {
    return NextResponse.json({ error: "New password must be different from the current password." }, { status: 400 });
  }
  const { data: account, error: accountError } = await user.supabase
    .from("users").select("id,password").eq("id", user.userId).maybeSingle();
  if (accountError) {
    console.error("Supabase password-change account lookup failed.", accountError.code);
    return NextResponse.json({ error: "Could not verify current password." }, { status: 503 });
  }
  if (!account || typeof account.password !== "string") {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  let matches: boolean;
  try {
    matches = await compare(body.currentPassword, account.password);
  } catch {
    return NextResponse.json({ error: "Could not verify current password." }, { status: 503 });
  }
  if (!matches) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
  }
  let passwordHash: string;
  try {
    passwordHash = await hash(body.newPassword, 12);
  } catch {
    console.error("Password hashing failed.");
    return NextResponse.json({ error: "Could not change password." }, { status: 503 });
  }
  const { data, error } = await user.supabase
    .from("users").update({ password: passwordHash }).eq("id", user.userId).select("id");
  if (error) {
    console.error("Supabase password change failed.", error.code);
    return NextResponse.json({ error: "Could not change password." }, { status: 503 });
  }
  if (!data.length) return NextResponse.json({ error: "User not found." }, { status: 404 });
  const oldToken = request.cookies.get(cookieName)?.value;
  if (oldToken) revokeSessionToken(oldToken);
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const token = createSessionToken(user.userId, passwordHash, serviceKey);
  const response = NextResponse.json({ updated: true });
  response.cookies.set(cookieName, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionLifetime,
  });
  return response;
}
