export type Verdict = "FULL" | "PARTIAL" | "REJECT" | "DUPLICATE";
export type BountyTier = "TINY" | "STANDARD" | "MAJOR" | "CRITICAL";
export type AppealStatus =
  | "submitted"
  | "processing"
  | "completed"
  | "failed";

export type GitHubPreview = {
  repo: string;
  issue: {
    number: number;
    title: string;
    body: string;
    state: string;
    url: string;
    author: string;
    comments: number;
  };
  pull: {
    number: number;
    title: string;
    body: string;
    state: string;
    url: string;
    author: string;
    draft: boolean;
    merged: boolean;
    additions: number;
    deletions: number;
    changedFiles: number;
    headSha: string;
    updatedAt: string;
    avatarUrl: string;
  };
  files: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
  }>;
  checks: {
    state: "passing" | "failing" | "pending" | "not reported";
    total: number;
  };
};

export type GitHubProfile = {
  login: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
  bio: string;
  company: string;
  location: string;
  blog: string;
  publicRepos: number;
  followers: number;
  following: number;
  accountCreatedAt: string;
  totalPullRequests: number;
  mergedPullRequests: number;
  repositories: Array<{
    name: string;
    url: string;
    language: string;
    stars: number;
    forks: number;
    updatedAt: string;
  }>;
  experienceScore: number;
};

export type ContributorStats = {
  totalCases: number;
  activeCases: number;
  ruledCases: number;
  fullPayouts: number;
  averageCaseScore: number | null;
};

export type ContributorSummary = {
  login: string;
  name: string;
  avatarUrl: string;
  profileUrl: string;
  score: number;
  github: GitHubProfile;
  stats: ContributorStats;
  joinedAt: string;
};

export type CourtCase = {
  id: string;
  userId?: string;
  requestRef: string;
  issueUrl: string;
  prUrl: string;
  repo: string;
  bountyTier: BountyTier;
  bountyAmount: string;
  contractAddress: string | null;
  chainCaseId: number | null;
  filingTx: string | null;
  adjudicationTx: string | null;
  appealStatus: AppealStatus | null;
  appealError: string | null;
  reviewAttempts: number;
  status: string;
  verdict: Verdict | null;
  payoutBps: number;
  confidence: number;
  contributor: string;
  summary: string;
  reasonCode: string;
  duplicateOf: string;
  scores: {
    issueFit: number;
    codeQuality: number;
    tests: number;
    originality: number;
    engagement: number;
  };
  findings: string[];
  evidence: Record<string, unknown>;
  preview: GitHubPreview | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CaseLeaderboardEntry = CourtCase & {
  caseScore: number;
  contributorProfile: {
    login: string;
    name: string;
    avatarUrl: string;
  };
};

export type ReviewStatus =
  | "queued"
  | "running"
  | "passed"
  | "failed"
  | "skipped"
  | "action_required"
  | "superseded"
  | "overridden"
  | "cancelled";

export type CheckConclusion =
  | "success"
  | "failure"
  | "neutral"
  | "action_required"
  | "cancelled";

export type CheckRunInput = {
  name?: string;
  status: "queued" | "in_progress" | "completed";
  conclusion?: CheckConclusion | null;
  title: string;
  summary: string;
  text?: string;
  detailsUrl?: string;
};

export type ReviewIssueResult = {
  issueUrl: string;
  number: number;
  verdict: Verdict;
  confidence: number;
  issueFit: number;
  codeQuality: number;
  tests: number;
  originality: number;
  engagement: number;
  reasonCode: string;
  duplicateOf: string;
  summary: string;
  findings: string[];
};

export type GitHubInstallation = {
  installationId: number;
  accountId: number;
  accountLogin: string;
  accountType: string;
  repositorySelection: string;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GitHubReview = {
  id: string;
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
  issueUrls: string[];
  issueDigest: string;
  status: ReviewStatus;
  passed: boolean | null;
  confidence: number;
  contributor: string;
  summary: string;
  findings: string[];
  issues: ReviewIssueResult[];
  evidence: Record<string, unknown>;
  evidenceDigest: string;
  checkRunId: number | null;
  stickyCommentId: number | null;
  chainReviewId: number | null;
  filingTx: string | null;
  adjudicationTx: string | null;
  overrideActor: string | null;
  overrideAt: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReviewJobKind =
  | "review"
  | "retry"
  | "override"
  | "installation_scan";

export type ReviewJob = {
  id: string;
  deliveryId: string | null;
  kind: ReviewJobKind;
  installationId: number;
  repoId: number;
  repo: string;
  prNumber: number;
  prUrl: string;
  headSha: string;
  action: string;
  actorLogin: string | null;
  payload: Record<string, unknown>;
  status: "pending" | "leased" | "completed" | "failed";
  attempts: number;
  availableAt: string;
  leaseUntil: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WebhookDelivery = {
  deliveryId: string;
  event: string;
  action: string;
  installationId: number | null;
  status: string;
  error: string | null;
  receivedAt: string;
  processedAt: string | null;
};
