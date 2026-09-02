import test from "node:test";
import assert from "node:assert/strict";

import { scoreCaseQuality, scoreContributor } from "../src/lib/scoring";
import type { ContributorStats, GitHubProfile } from "../src/lib/types";

const profile: GitHubProfile = {
  login: "octocat",
  name: "Octocat",
  avatarUrl: "",
  profileUrl: "https://github.com/octocat",
  bio: "",
  company: "",
  location: "",
  blog: "",
  publicRepos: 12,
  followers: 40,
  following: 5,
  accountCreatedAt: "2015-01-01T00:00:00Z",
  totalPullRequests: 80,
  mergedPullRequests: 50,
  repositories: [],
  experienceScore: 76,
};

const noCases: ContributorStats = {
  totalCases: 0,
  activeCases: 0,
  ruledCases: 0,
  fullPayouts: 0,
  averageCaseScore: null,
};

test("contributor scores stay within the 0-100 range", () => {
  assert.equal(scoreContributor(profile, noCases), 76);
  assert.ok(
    scoreContributor(profile, {
      ...noCases,
      totalCases: 8,
      ruledCases: 8,
      fullPayouts: 8,
      averageCaseScore: 100,
    }) <= 100,
  );
});

test("case quality weights issue fit most heavily", () => {
  const score = scoreCaseQuality(
    {
      issueFit: 100,
      codeQuality: 0,
      tests: 0,
      originality: 0,
      engagement: 0,
    },
    {
      repo: "owner/repo",
      issue: {
        number: 1,
        title: "Issue",
        body: "",
        state: "open",
        url: "https://github.com/owner/repo/issues/1",
        author: "owner",
        comments: 0,
      },
      pull: {
        number: 2,
        title: "Fix",
        body: "",
        state: "open",
        url: "https://github.com/owner/repo/pull/2",
        author: "octocat",
        draft: false,
        merged: true,
        additions: 1,
        deletions: 0,
        changedFiles: 1,
        headSha: "abc",
        updatedAt: "2026-01-01T00:00:00Z",
        avatarUrl: "",
      },
      files: [],
      checks: { state: "passing", total: 1 },
    },
  );
  assert.equal(score, 50);
});
