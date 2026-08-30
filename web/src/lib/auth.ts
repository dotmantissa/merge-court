import "server-only";

import { PrivyClient } from "@privy-io/node";

import { db, ensureDb } from "@/lib/db";
import { requiredEnv } from "@/lib/env";

type PrivyEmailAccount = {
  type?: string;
  address?: string;
};

type PrivyUserResponse = {
  id?: string;
  email?: { address?: string };
  linked_accounts?: PrivyEmailAccount[];
};

export type AuthUser = {
  id: string;
  privyId: string;
  email: string;
};

let privyClient: PrivyClient | null = null;

function privy(): PrivyClient {
  if (!privyClient) {
    privyClient = new PrivyClient({
      appId: requiredEnv("NEXT_PUBLIC_PRIVY_APP_ID"),
      appSecret: requiredEnv("PRIVY_APP_SECRET"),
    });
  }
  return privyClient;
}

async function fetchPrivyUser(privyId: string): Promise<PrivyUserResponse> {
  const appId = requiredEnv("NEXT_PUBLIC_PRIVY_APP_ID");
  const secret = requiredEnv("PRIVY_APP_SECRET");
  const authorization = Buffer.from(`${appId}:${secret}`).toString("base64");
  const response = await fetch(
    `https://auth.privy.io/api/v1/users/${encodeURIComponent(privyId)}`,
    {
      headers: {
        Authorization: `Basic ${authorization}`,
        "privy-app-id": appId,
      },
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw new Error("Privy user lookup failed");
  }
  return (await response.json()) as PrivyUserResponse;
}

function emailFromPrivy(user: PrivyUserResponse): string | null {
  if (typeof user.email?.address === "string") {
    return user.email.address.toLowerCase();
  }
  const account = user.linked_accounts?.find(
    (item) => item.type === "email" && typeof item.address === "string",
  );
  return account?.address?.toLowerCase() ?? null;
}

export async function requireUser(request: Request): Promise<AuthUser> {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    throw new Response("Sign in required", { status: 401 });
  }

  let privyId = "";
  try {
    const claims = await privy().utils().auth().verifyAccessToken(token);
    privyId = claims.user_id;
  } catch {
    throw new Response("Session expired", { status: 401 });
  }

  const privyUser = await fetchPrivyUser(privyId);
  const email = emailFromPrivy(privyUser);
  if (!email) {
    throw new Response("An email account is required", { status: 403 });
  }

  await ensureDb();
  const result = await db().query<{ id: string }>(
    `
      INSERT INTO users (privy_id, email)
      VALUES ($1, $2)
      ON CONFLICT (privy_id)
      DO UPDATE SET email = EXCLUDED.email, last_seen_at = now()
      RETURNING id
    `,
    [privyId, email],
  );
  return { id: result.rows[0].id, privyId, email };
}

export function authError(error: unknown): Response | null {
  return error instanceof Response ? error : null;
}
