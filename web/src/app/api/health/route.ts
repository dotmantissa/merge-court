import { NextResponse } from "next/server";

import { db, ensureDb } from "@/lib/db-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureDb();
    await db().query("SELECT 1");
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    console.error("Health check failed", error);
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
}
