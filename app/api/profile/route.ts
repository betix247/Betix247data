import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../auth";

export async function GET(request: NextRequest) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  return NextResponse.json({ username: user.username, role: user.role }, { headers: { "Cache-Control": "no-store" } });
}
