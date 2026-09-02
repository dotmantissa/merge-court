import type {
  ContributorStats,
  CourtCase,
  GitHubProfile,
  GitHubPreview,
} from "@/lib/types";

function bounded(value: number) {
  return Math.max(0, Math.min(100, value));
}

export function scoreCaseQuality(
  scores: CourtCase["scores"],
  preview?: GitHubPreview | null,
): number | null {
  const hasRulingScore = Object.values(scores).some((value) => value > 0);
  if (!hasRulingScore || !preview) return null;

  return Math.round(
    bounded(
      scores.issueFit * 0.5 +
        scores.codeQuality * 0.2 +
        scores.tests * 0.15 +
        scores.originality * 0.1 +
        scores.engagement * 0.05,
    ),
  );
}

export function scoreContributor(
  profile: GitHubProfile,
  stats: ContributorStats,
): number {
  if (stats.totalCases === 0) return bounded(Math.round(profile.experienceScore));

  const courtQuality = stats.averageCaseScore ?? 0;
  const participation = Math.min(100, stats.totalCases * 20);
  const rulingRate =
    stats.totalCases > 0
      ? Math.min(100, (stats.ruledCases / stats.totalCases) * 100)
      : 0;

  return Math.round(
    bounded(
      profile.experienceScore * 0.7 +
        courtQuality * 0.15 +
        participation * 0.1 +
        rulingRate * 0.05,
    ),
  );
}

export function scoreLabel(score: number) {
  if (score >= 90) return "Exceptional";
  if (score >= 75) return "Strong";
  if (score >= 60) return "Established";
  if (score >= 40) return "Developing";
  return "Early signal";
}
