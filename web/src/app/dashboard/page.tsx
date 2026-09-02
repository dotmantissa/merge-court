"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  ExternalLink,
  FolderGit2,
  Github,
  GitPullRequest,
  LogIn,
  MapPin,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { CaseRow, LoadingRows, PaginationControls } from "@/components/court-ui";
import { useSignInDialog } from "@/components/sign-in-dialog";
import { useCourtApi } from "@/lib/client-api";
import { scoreCaseQuality, scoreContributor } from "@/lib/scoring";
import type { ContributorStats, CourtCase, GitHubProfile } from "@/lib/types";

type DashboardUser = {
  github: GitHubProfile;
};

function formatDate(value: string) {
  if (!value) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function formatNumber(value: number) {
  return value.toLocaleString("en-US");
}

export default function DashboardPage() {
  const api = useCourtApi();
  const { ready, authenticated } = usePrivy();
  const { openSignIn } = useSignInDialog();
  const [profile, setProfile] = useState<GitHubProfile | null>(null);
  const [cases, setCases] = useState<CourtCase[]>([]);
  const [error, setError] = useState("");
  const [repositoryPage, setRepositoryPage] = useState(0);
  const [casePage, setCasePage] = useState(0);

  useEffect(() => {
    if (!ready || !authenticated) return;
    let active = true;
    Promise.all([
      api<{ user: DashboardUser }>("/api/auth/me", undefined, true),
      api<{ cases: CourtCase[] }>("/api/cases?mine=1", undefined, true),
    ])
      .then(([userResult, casesResult]) => {
        if (!active) return;
        setProfile(userResult.user.github);
        setCases(casesResult.cases);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Your dashboard could not be loaded",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [api, authenticated, ready]);

  const loading = !ready || (authenticated && !profile && !error);

  const caseStats = useMemo(
    () => ({
      total: cases.length,
      active: cases.filter((item) =>
        ["submitting", "filing", "filed", "reviewing", "retrying", "appealed"].includes(
          item.status,
        ),
      ).length,
      ruled: cases.filter((item) => item.status === "ruled").length,
      full: cases.filter((item) => item.verdict === "FULL").length,
    }),
    [cases],
  );
  const contributorStats: ContributorStats = useMemo(() => {
    const scoredCases = cases
      .map((item) => scoreCaseQuality(item.scores, item.preview))
      .filter((score): score is number => score !== null);
    return {
      totalCases: cases.length,
      activeCases: cases.filter((item) =>
        ["submitting", "filing", "filed", "reviewing", "retrying", "appealed"].includes(
          item.status,
        ),
      ).length,
      ruledCases: cases.filter((item) => item.status === "ruled").length,
      fullPayouts: cases.filter((item) => item.verdict === "FULL").length,
      averageCaseScore: scoredCases.length
        ? scoredCases.reduce((total, score) => total + score, 0) / scoredCases.length
        : null,
    };
  }, [cases]);
  const contributorScore = profile
    ? scoreContributor(profile, contributorStats)
    : 0;
  const repositoryStart = repositoryPage * 10;
  const visibleRepositories = profile?.repositories.slice(
    repositoryStart,
    repositoryStart + 10,
  ) ?? [];
  const caseStart = casePage * 10;
  const visibleCases = cases.slice(caseStart, caseStart + 10);

  if (!ready || (authenticated && loading && !profile)) {
    return (
      <div className="page-wrap">
        <LoadingRows />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="page-wrap centered-page page-enter">
        <div className="signed-out-state">
          <span className="large-icon">
            <Github size={30} />
          </span>
          <p className="eyebrow">Contributor dashboard</p>
          <h1>Your GitHub record, in depth</h1>
          <p>Sign in with GitHub to inspect your profile, work history, and court activity.</p>
          <button className="button button-primary" onClick={openSignIn}>
            <LogIn size={18} />
            Sign in with GitHub
          </button>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="page-wrap centered-page page-enter">
        <div className="signed-out-state">
          <span className="large-icon">
            <Github size={30} />
          </span>
          <p className="eyebrow">Contributor dashboard</p>
          <h1>Profile details unavailable</h1>
          <p>{error || "Your linked GitHub profile could not be loaded."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrap page-enter">
      <section className="dashboard-hero">
        <div className="dashboard-identity">
          <Image
            className="dashboard-avatar"
            src={profile.avatarUrl}
            alt=""
            width={96}
            height={96}
            unoptimized
          />
          <div>
            <p className="eyebrow">Contributor dashboard</p>
            <h1>{profile.name || profile.login}</h1>
            <p className="dashboard-handle">@{profile.login}</p>
            {profile.bio ? <p className="page-intro">{profile.bio}</p> : null}
            <div className="dashboard-links">
              <a href={profile.profileUrl} target="_blank" rel="noreferrer">
                <Github size={15} />
                GitHub profile
                <ExternalLink size={13} />
              </a>
              {profile.location ? (
                <span>
                  <MapPin size={15} />
                  {profile.location}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div className="experience-score">
          <span>Merge Court score</span>
          <strong>{contributorScore}</strong>
          <small>GitHub activity and court record</small>
        </div>
      </section>

      <section className="dashboard-stats" aria-label="GitHub and court activity">
        <div>
          <span><FolderGit2 size={17} /></span>
          <small>Public repositories</small>
          <strong>{formatNumber(profile.publicRepos)}</strong>
        </div>
        <div>
          <span><GitPullRequest size={17} /></span>
          <small>Pull requests</small>
          <strong>{formatNumber(profile.totalPullRequests)}</strong>
        </div>
        <div>
          <span><Users size={17} /></span>
          <small>Followers</small>
          <strong>{formatNumber(profile.followers)}</strong>
        </div>
        <div>
          <span><Github size={17} /></span>
          <small>Merged pull requests</small>
          <strong>{formatNumber(profile.mergedPullRequests)}</strong>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Public record</p>
              <h2>GitHub details</h2>
            </div>
            <Github size={21} />
          </div>
          <dl className="detail-list">
            <div><dt>Handle</dt><dd>@{profile.login}</dd></div>
            <div><dt>Account created</dt><dd>{formatDate(profile.accountCreatedAt)}</dd></div>
            <div><dt>Following</dt><dd>{formatNumber(profile.following)}</dd></div>
            <div><dt>Company</dt><dd>{profile.company || "Not listed"}</dd></div>
            <div><dt>Website</dt><dd>{profile.blog || "Not listed"}</dd></div>
          </dl>
        </section>

        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Court activity</p>
              <h2>Your record</h2>
            </div>
            <Link className="text-link" href="/mine">Open casebook <ExternalLink size={14} /></Link>
          </div>
          <div className="dashboard-case-stats">
            <div><strong>{caseStats.total}</strong><span>Total filings</span></div>
            <div><strong>{caseStats.active}</strong><span>Active cases</span></div>
            <div><strong>{caseStats.ruled}</strong><span>Rulings</span></div>
            <div><strong>{caseStats.full}</strong><span>Full payouts</span></div>
          </div>
        </section>
      </div>

      <section className="dashboard-section dashboard-repositories">
        <div className="dashboard-section-heading">
          <div>
            <p className="eyebrow">Work history</p>
            <h2>Repositories</h2>
          </div>
          <span className="dashboard-section-note">{profile.repositories.length} shown</span>
        </div>
        {profile.repositories.length ? (
          <div className="repository-list">
            {visibleRepositories.map((repository) => (
              <a className="repository-row" href={repository.url} target="_blank" rel="noreferrer" key={repository.url}>
                <div>
                  <FolderGit2 size={17} />
                  <strong>{repository.name}</strong>
                </div>
                <span>{repository.language || "Mixed"} · {formatNumber(repository.stars)} stars · {formatNumber(repository.forks)} forks</span>
                <ExternalLink size={15} />
              </a>
            ))}
          </div>
        ) : (
          <p className="dashboard-empty">No public repositories were returned by GitHub.</p>
        )}
        {profile.repositories.length > 10 ? (
          <PaginationControls
            page={repositoryPage}
            hasNext={repositoryStart + 10 < profile.repositories.length}
            onPrevious={() => setRepositoryPage((page) => page - 1)}
            onNext={() => setRepositoryPage((page) => page + 1)}
          />
        ) : null}
      </section>

      {cases.length ? (
        <section className="dashboard-section dashboard-case-list">
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Recent filings</p>
              <h2>Case activity</h2>
            </div>
          </div>
          <div className="case-list">
            {visibleCases.map((courtCase) => (
              <CaseRow key={courtCase.id} courtCase={courtCase} />
            ))}
          </div>
          <PaginationControls
            page={casePage}
            hasNext={caseStart + 10 < cases.length}
            onPrevious={() => setCasePage((page) => page - 1)}
            onNext={() => setCasePage((page) => page + 1)}
          />
        </section>
      ) : null}
    </div>
  );
}
