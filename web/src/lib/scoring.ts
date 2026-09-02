import type {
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
): number {
  return bounded(Math.round(profile.experienceScore));
}

export function scoreLabel(score: number) {
  if (score >= 90) return "Exceptional";
  if (score >= 75) return "Strong";
  if (score >= 60) return "Established";
  if (score >= 40) return "Developing";
  return "Early signal";
}
