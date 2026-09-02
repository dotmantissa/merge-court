import "server-only";

import { PrivyClient } from "@privy-io/node";

import { db, ensureDb } from "@/lib/db";
import { requiredEnv } from "@/lib/env";
import { fetchGitHubProfile } from "@/lib/github";
import type { GitHubProfile } from "@/lib/types";

type PrivyGithubAccount = {
  type?: string;
  username?: string;
  name?: string;
  email?: string;
};

type PrivyUserResponse = {
  id?: string;
  linked_accounts?: PrivyGithubAccount[];
};

export type AuthUser = {
  id: string;
  privyId: string;
  email: string;
  github: Awaited<ReturnType<typeof fetchGitHubProfile>>;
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

function githubFromPrivy(user: PrivyUserResponse): PrivyGithubAccount | null {
  const account = user.linked_accounts?.find(
    (item): item is PrivyGithubAccount =>
      item.type === "github_oauth" &&
      typeof (item as PrivyGithubAccount).username === "string" &&
      Boolean((item as PrivyGithubAccount).username?.trim()),
  );
  return account ?? null;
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
  const githubAccount = githubFromPrivy(privyUser);
  if (!githubAccount?.username) {
    throw new Response("A linked GitHub account is required", { status: 403 });
  }
  await ensureDb();
  const cached = await db().query<{
    github_profile: GitHubProfile;
    github_synced_at: Date | null;
  }>(
    "SELECT github_profile, github_synced_at FROM users WHERE privy_id = $1 LIMIT 1",
    [privyId],
  );
  const cachedProfile = cached.rows[0];
  const cacheIsFresh =
    githubAccount.username &&
    cachedProfile?.github_synced_at &&
    Date.now() - cachedProfile.github_synced_at.getTime() < 15 * 60 * 1000 &&
    cachedProfile.github_profile?.login === githubAccount.username.toLowerCase();
  const github = cacheIsFresh
    ? cachedProfile.github_profile
    : await fetchGitHubProfile(githubAccount.username);
  const accountEmail =
    githubAccount.email?.toLowerCase() ??
    `${github.login}@users.noreply.github.com`;

  const result = await db().query<{ id: string }>(
    `
      INSERT INTO users (
        privy_id, email, github_login, github_profile, github_synced_at
      )
      VALUES ($1, $2, $3, $4, now())
      ON CONFLICT (privy_id)
      DO UPDATE SET
        email = EXCLUDED.email,
        github_login = COALESCE(EXCLUDED.github_login, users.github_login),
        github_profile = CASE
          WHEN EXCLUDED.github_profile = '{}'::jsonb THEN users.github_profile
          ELSE EXCLUDED.github_profile
        END,
        github_synced_at = CASE
          WHEN EXCLUDED.github_profile = '{}'::jsonb THEN users.github_synced_at
          ELSE now()
        END,
        last_seen_at = now()
      RETURNING id
    `,
    [privyId, accountEmail, github.login, JSON.stringify(github)],
  );
  return { id: result.rows[0].id, privyId, email: accountEmail, github };
}

export function authError(error: unknown): Response | null {
  return error instanceof Response ? error : null;
}
