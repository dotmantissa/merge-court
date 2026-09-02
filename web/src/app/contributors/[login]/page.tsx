"use client";

import {
  ArrowLeft,
  ExternalLink,
  FolderGit2,
  Gavel,
  Github,
  GitPullRequest,
  MapPin,
  Trophy,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { CaseRow, LoadingRows, PaginationControls } from "@/components/court-ui";
import { useCourtApi } from "@/lib/client-api";
import { scoreLabel } from "@/lib/scoring";
import type { ContributorSummary, CourtCase } from "@/lib/types";

type ContributorResponse = {
  contributor: ContributorSummary;
  cases: CourtCase[];
};

function number(value: number) {
  return value.toLocaleString("en-US");
}

function date(value: string) {
  if (!value) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

export default function ContributorPage() {
  const params = useParams<{ login: string }>();
  const api = useCourtApi();
  const [data, setData] = useState<ContributorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [repositoryPage, setRepositoryPage] = useState(0);
  const [casePage, setCasePage] = useState(0);

  useEffect(() => {
    let active = true;
    api<ContributorResponse>(
      `/api/contributors/${encodeURIComponent(params.login)}`,
    )
      .then((result) => {
        if (active) setData(result);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "This contributor could not be loaded",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, params.login]);

  if (loading) {
    return (
      <div className="page-wrap">
        <LoadingRows />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page-wrap centered-page page-enter">
        <div className="signed-out-state">
          <span className="large-icon">
            <Github size={30} />
          </span>
          <h1>Contributor not found</h1>
          <p>{error || "That GitHub account has not joined Merge Court."}</p>
          <Link className="button button-dark" href="/leaderboard">
            <ArrowLeft size={18} />
            Return to rankings
          </Link>
        </div>
      </div>
    );
  }

  const { contributor, cases } = data;
  const profile = contributor.github;
  const repositoryStart = repositoryPage * 10;
  const visibleRepositories = profile.repositories.slice(
    repositoryStart,
    repositoryStart + 10,
  );
  const caseStart = casePage * 10;
  const visibleCases = cases.slice(caseStart, caseStart + 10);

  return (
    <div className="page-wrap page-enter contributor-page">
      <Link className="back-link" href="/leaderboard">
        <ArrowLeft size={16} />
        Rankings
      </Link>

      <section className="contributor-hero">
        <div className="contributor-identity">
          <Image
            className="contributor-avatar"
            src={profile.avatarUrl || "/icon.svg"}
            alt=""
            width={104}
            height={104}
            unoptimized
          />
          <div>
            <p className="eyebrow">Public contributor record</p>
            <h1>{profile.name || profile.login}</h1>
            <p className="contributor-handle">@{profile.login}</p>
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
        <div className="experience-score contributor-score">
          <span>Merge Court score</span>
          <strong>{contributor.score}</strong>
          <small>{scoreLabel(contributor.score)}</small>
        </div>
      </section>

      <section className="dashboard-stats" aria-label="Contributor activity">
        <div>
          <span><FolderGit2 size={17} /></span>
          <small>Public repositories</small>
          <strong>{number(profile.publicRepos)}</strong>
        </div>
        <div>
          <span><GitPullRequest size={17} /></span>
          <small>Pull requests</small>
          <strong>{number(profile.totalPullRequests)}</strong>
        </div>
        <div>
          <span><Users size={17} /></span>
          <small>Followers</small>
          <strong>{number(profile.followers)}</strong>
        </div>
        <div>
          <span><Trophy size={17} /></span>
          <small>Average case score</small>
          <strong>
            {contributor.stats.averageCaseScore === null
              ? "—"
              : Math.round(contributor.stats.averageCaseScore)}
          </strong>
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
            <div><dt>Account created</dt><dd>{date(profile.accountCreatedAt)}</dd></div>
            <div><dt>Following</dt><dd>{number(profile.following)}</dd></div>
            <div><dt>Company</dt><dd>{profile.company || "Not listed"}</dd></div>
            <div><dt>Joined Merge Court</dt><dd>{date(contributor.joinedAt)}</dd></div>
          </dl>
        </section>

        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <p className="eyebrow">Court activity</p>
              <h2>Case record</h2>
            </div>
            <GavelIcon />
          </div>
          <div className="dashboard-case-stats">
            <div><strong>{number(contributor.stats.totalCases)}</strong><span>Total filings</span></div>
            <div><strong>{number(contributor.stats.activeCases)}</strong><span>Active cases</span></div>
            <div><strong>{number(contributor.stats.ruledCases)}</strong><span>Rulings</span></div>
            <div><strong>{number(contributor.stats.fullPayouts)}</strong><span>Full payouts</span></div>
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
                <span>{repository.language || "Mixed"} · {number(repository.stars)} stars · {number(repository.forks)} forks</span>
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

      <Link className="text-link contributor-back-link" href="/leaderboard">
        Back to rankings
        <ArrowLeft size={15} />
      </Link>
    </div>
  );
}

function GavelIcon() {
  return <Gavel size={21} />;
}
