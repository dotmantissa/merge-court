import type { GitHubReview } from "@/lib/types";

export type PublicGitHubReview = Omit<
  GitHubReview,
  "installationId" | "repoId" | "checkRunId" | "stickyCommentId"
>;

export function publicReview(review: GitHubReview): PublicGitHubReview {
  return {
    id: review.id,
    repo: review.repo,
    prNumber: review.prNumber,
    prUrl: review.prUrl,
    headSha: review.headSha,
    issueUrls: review.issueUrls,
    issueDigest: review.issueDigest,
    status: review.status,
    passed: review.passed,
    confidence: review.confidence,
    contributor: review.contributor,
    summary: review.summary,
    findings: review.findings,
    issues: review.issues,
    evidence: review.evidence,
    evidenceDigest: review.evidenceDigest,
    chainReviewId: review.chainReviewId,
    filingTx: review.filingTx,
    adjudicationTx: review.adjudicationTx,
    overrideActor: review.overrideActor,
    overrideAt: review.overrideAt,
    error: review.error,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}
