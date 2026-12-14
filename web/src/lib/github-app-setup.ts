export const GITHUB_APP_PERMISSIONS = {
  checks: "write",
  contents: "read",
  issues: "write",
  metadata: "read",
  pull_requests: "write",
} as const;

// Installation lifecycle events are delivered automatically and cannot be
// listed in a manifest's default_events.
export const GITHUB_APP_EVENTS = ["pull_request"] as const;

export type GitHubOwnerType = "personal" | "organization";

export type GitHubAppManifest = {
  name: string;
  description: string;
  url: string;
  hook_attributes: {
    url: string;
    active: boolean;
  };
  redirect_url: string;
  setup_url: string;
  public: boolean;
  default_permissions: Record<string, string>;
  default_events: string[];
};

export function normalizeAppBaseUrl(value: string): string {
  const raw = value.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("The public app URL is invalid");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("The public app URL must use HTTP or HTTPS");
  }
  return raw;
}

export function buildGitHubAppManifest(baseUrl: string): GitHubAppManifest {
  const root = normalizeAppBaseUrl(baseUrl);
  return {
    name: "Merge Court",
    description:
      "Required issue-resolution checks for pull requests, with GenLayer rulings and a public review log.",
    url: root,
    hook_attributes: {
      url: `${root}/api/github/webhook`,
      active: true,
    },
    redirect_url: `${root}/api/github/app/callback`,
    setup_url: `${root}/connect?installed=1`,
    public: true,
    default_permissions: { ...GITHUB_APP_PERMISSIONS },
    default_events: [...GITHUB_APP_EVENTS],
  };
}

export function githubAppInstallUrl(slug: string): string {
  const normalized = slug.trim();
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(normalized)) {
    throw new Error("The GitHub App slug is invalid");
  }
  return `https://github.com/apps/${normalized}/installations/new`;
}

export function githubAppCreateUrl(
  ownerType: GitHubOwnerType,
  organization = "",
): string {
  if (ownerType === "personal") {
    return "https://github.com/settings/apps/new";
  }
  const login = organization.trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(login)) {
    throw new Error("Enter a valid GitHub organization login");
  }
  return `https://github.com/organizations/${encodeURIComponent(login)}/settings/apps/new`;
}
