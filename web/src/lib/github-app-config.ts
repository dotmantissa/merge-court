import "server-only";

import { db, ensureDb } from "@/lib/db-core";
import { githubAppInstallUrl } from "@/lib/github-app-setup";
import { decryptCredential, encryptCredential } from "@/lib/secret-box";

export type GitHubAppConfig = {
  appId: number;
  slug: string;
  ownerLogin: string;
  privateKey: string;
  webhookSecret: string;
  source: "environment" | "database";
};

export type GitHubAppConnectionStatus = {
  configured: boolean;
  databaseReady: boolean;
  appSlug: string | null;
  ownerLogin: string | null;
  installUrl: string | null;
  webhookUrl: string;
};

type StoredConfigRow = {
  app_id: string;
  slug: string;
  owner_login: string;
  private_key_ciphertext: string;
  webhook_secret_ciphertext: string;
};

function normalizePrivateKey(raw: string): string {
  const value = raw.includes("BEGIN") ? raw.replace(/\\n/g, "\n") : raw;
  if (!value.includes("PRIVATE KEY")) {
    throw new Error("The GitHub App private key is invalid");
  }
  return value;
}

function environmentConfig(): GitHubAppConfig | null {
  const rawAppId = process.env.GITHUB_APP_ID?.trim();
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY?.trim();
  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
  if (!rawAppId || !privateKey || !webhookSecret) return null;
  if (!/^[1-9][0-9]*$/.test(rawAppId) || !Number.isSafeInteger(Number(rawAppId))) {
    throw new Error("GITHUB_APP_ID is invalid");
  }
  return {
    appId: Number(rawAppId),
    slug: process.env.GITHUB_APP_SLUG?.trim() ?? "",
    ownerLogin: process.env.GITHUB_APP_OWNER?.trim() ?? "",
    privateKey: normalizePrivateKey(privateKey),
    webhookSecret,
    source: "environment",
  };
}

export async function loadGitHubAppConfig(): Promise<GitHubAppConfig | null> {
  const fromEnvironment = environmentConfig();
  if (fromEnvironment) return fromEnvironment;

  await ensureDb();
  const result = await db().query<StoredConfigRow>(
    `
      SELECT app_id, slug, owner_login,
             private_key_ciphertext, webhook_secret_ciphertext
      FROM github_app_configs
      WHERE id = 'primary'
      LIMIT 1
    `,
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    appId: Number(row.app_id),
    slug: row.slug,
    ownerLogin: row.owner_login,
    privateKey: decryptCredential(row.private_key_ciphertext),
    webhookSecret: decryptCredential(row.webhook_secret_ciphertext),
    source: "database",
  };
}

export async function getGitHubAppConnectionStatus(
  publicBaseUrl: string,
): Promise<GitHubAppConnectionStatus> {
  let databaseReady = true;
  let config: GitHubAppConfig | null = null;
  try {
    config = await loadGitHubAppConfig();
  } catch (error) {
    if (environmentConfig()) throw error;
    databaseReady = false;
  }
  return {
    configured: Boolean(config),
    databaseReady,
    appSlug: config?.slug || null,
    ownerLogin: config?.ownerLogin || null,
    installUrl: config?.slug ? githubAppInstallUrl(config.slug) : null,
    webhookUrl: `${publicBaseUrl.replace(/\/+$/, "")}/api/github/webhook`,
  };
}

export async function saveGitHubAppConfig(input: {
  appId: number;
  slug: string;
  ownerLogin: string;
  privateKey: string;
  webhookSecret: string;
}): Promise<void> {
  if (!Number.isSafeInteger(input.appId) || input.appId <= 0) {
    throw new Error("GitHub returned an invalid App ID");
  }
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(input.slug)) {
    throw new Error("GitHub returned an invalid App slug");
  }
  await ensureDb();
  await db().query(
    `
      INSERT INTO github_app_configs (
        id, app_id, slug, owner_login,
        private_key_ciphertext, webhook_secret_ciphertext
      )
      VALUES ('primary', $1, $2, $3, $4, $5)
      ON CONFLICT (id) DO NOTHING
    `,
    [
      input.appId,
      input.slug,
      input.ownerLogin,
      encryptCredential(normalizePrivateKey(input.privateKey)),
      encryptCredential(input.webhookSecret),
    ],
  );
  const stored = await db().query<{ app_id: string }>(
    "SELECT app_id FROM github_app_configs WHERE id = 'primary' LIMIT 1",
  );
  if (Number(stored.rows[0]?.app_id) !== input.appId) {
    throw new Error("Merge Court already has a GitHub App configured");
  }
}
