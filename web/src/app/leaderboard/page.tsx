"use client";

import {
  ArrowRight,
  Gavel,
  Search,
  Trophy,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

import {
  formatDate,
  PaginationControls,
  StatusBadge,
} from "@/components/court-ui";
import { useCourtApi } from "@/lib/client-api";
import { scoreLabel } from "@/lib/scoring";
import type {
  CaseLeaderboardEntry,
  ContributorSummary,
} from "@/lib/types";

type Leaderboard = "contributors" | "cases";

function number(value: number) {
  return value.toLocaleString("en-US");
}

function avatarUrl(url: string) {
  return url || "/icon.svg";
}

function Avatar({ url }: { url: string }) {
  return (
    <Image
      className="ranking-avatar"
      src={avatarUrl(url)}
      alt=""
      width={46}
      height={46}
      unoptimized
    />
  );
}

export default function LeaderboardPage() {
  const api = useCourtApi();
  const [board, setBoard] = useState<Leaderboard>("contributors");
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [contributors, setContributors] = useState<ContributorSummary[]>([]);
  const [cases, setCases] = useState<CaseLeaderboardEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const endpoint =
      board === "contributors" ? "/api/leaderboard/users" : "/api/leaderboard/cases";
    const params = new URLSearchParams({
      offset: String(offset),
    });
    if (query) params.set("search", query);

    api<{
      contributors?: ContributorSummary[];
      cases?: CaseLeaderboardEntry[];
      hasMore: boolean;
    }>(`${endpoint}?${params.toString()}`)
      .then((result) => {
        if (!active) return;
        if (board === "contributors") {
          setContributors(result.contributors ?? []);
        } else {
          setCases(result.cases ?? []);
        }
        setHasMore(result.hasMore);
        setError("");
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "The rankings could not be loaded",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [api, board, offset, query]);

  function changeBoard(nextBoard: Leaderboard) {
    if (nextBoard === board) return;
    setLoading(true);
    setOffset(0);
    setBoard(nextBoard);
    setError("");
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setOffset(0);
    setQuery(input.trim());
    setError("");
  }

  function changePage(direction: "next" | "previous") {
    setLoading(true);
    setOffset((current) =>
      direction === "next" ? current + 10 : Math.max(0, current - 10),
    );
  }

  const items = board === "contributors" ? contributors : cases;
  const emptyMessage = query
    ? "No signed-up records match that search."
    : board === "contributors"
      ? "Signed-up contributors will appear here after their first GitHub sign-in."
      : "Scored cases will appear here after a ruling is issued.";

  return (
    <div className="page-wrap page-enter">
      <section className="compact-heading ranking-heading">
        <div>
          <p className="eyebrow">Public record</p>
          <h1>Rankings</h1>
          <p className="page-intro">
            Compare signed-up contributors and the strongest issue-to-PR matches.
          </p>
        </div>
        <Trophy size={34} />
      </section>

      <section className="ranking-controls" aria-label="Leaderboard controls">
        <div className="filter-tabs ranking-tabs" role="tablist" aria-label="Leaderboard">
          <button
            type="button"
            role="tab"
            aria-selected={board === "contributors"}
            className={board === "contributors" ? "is-active" : ""}
            onClick={() => changeBoard("contributors")}
          >
            <Users size={16} />
            Contributors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={board === "cases"}
            className={board === "cases" ? "is-active" : ""}
            onClick={() => changeBoard("cases")}
          >
            <Gavel size={16} />
            Cases
          </button>
        </div>
        <form className="ranking-search" onSubmit={submitSearch}>
          <Search size={17} />
          <label className="sr-only" htmlFor="ranking-search-input">
            Search rankings
          </label>
          <input
            id="ranking-search-input"
            type="search"
            placeholder={
              board === "contributors"
                ? "Search GitHub name or handle"
                : "Search repository, PR, or contributor"
            }
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <button className="button button-dark" type="submit">
            Search
          </button>
        </form>
      </section>

      <section className="ranking-panel">
        <div className="ranking-panel-heading">
          <div>
            <p className="eyebrow">
              {board === "contributors" ? "Contributor leaderboard" : "Case leaderboard"}
            </p>
            <h2>
              {board === "contributors"
                ? "GitHub reputation"
                : "Issue-to-PR quality"}
            </h2>
          </div>
          <span>10 per page</span>
        </div>

        {error ? (
          <div className="notice notice-error">{error}</div>
        ) : loading && items.length === 0 ? (
          <LoadingRankingRows />
        ) : items.length === 0 ? (
          <div className="ranking-empty">
            <Trophy size={24} />
            <p>{emptyMessage}</p>
          </div>
        ) : board === "contributors" ? (
          <div className="ranking-list">
            {contributors.map((contributor, index) => (
              <ContributorRow
                contributor={contributor}
                position={offset + index + 1}
                key={contributor.login}
              />
            ))}
          </div>
        ) : (
          <div className="ranking-list">
            {cases.map((courtCase, index) => (
              <CaseRankingRow
                courtCase={courtCase}
                position={offset + index + 1}
                key={courtCase.id}
              />
            ))}
          </div>
        )}

        {items.length ? (
          <PaginationControls
            page={offset / 10}
            hasNext={hasMore}
            onPrevious={() => changePage("previous")}
            onNext={() => changePage("next")}
            disabled={loading}
          />
        ) : null}
      </section>
    </div>
  );
}

function ContributorRow({
  contributor,
  position,
}: {
  contributor: ContributorSummary;
  position: number;
}) {
  return (
    <Link className="ranking-row" href={`/contributors/${contributor.login}`}>
      <strong className="ranking-position">{position}</strong>
      <Avatar url={contributor.avatarUrl} />
      <div className="ranking-main">
        <strong>{contributor.name}</strong>
        <span>@{contributor.login}</span>
      </div>
      <div className="ranking-support">
        <span>{number(contributor.github.publicRepos)} repos</span>
        <span>{number(contributor.stats.totalCases)} cases</span>
      </div>
      <div className="ranking-score">
        <strong>{contributor.score}</strong>
        <span>{scoreLabel(contributor.score)}</span>
      </div>
      <ArrowRight className="ranking-arrow" size={17} />
    </Link>
  );
}

function CaseRankingRow({
  courtCase,
  position,
}: {
  courtCase: CaseLeaderboardEntry;
  position: number;
}) {
  const title = courtCase.preview?.pull.title || `Pull request at ${courtCase.repo}`;
  return (
    <Link className="ranking-row case-ranking-row" href={`/cases/${courtCase.id}`}>
      <strong className="ranking-position">{position}</strong>
      <Avatar url={courtCase.contributorProfile.avatarUrl} />
      <div className="ranking-main">
        <strong>{title}</strong>
        <span>
          {courtCase.repo} · @{courtCase.contributorProfile.login}
        </span>
      </div>
      <div className="ranking-support">
        <StatusBadge status={courtCase.status} verdict={courtCase.verdict} />
        <span>{formatDate(courtCase.createdAt)}</span>
      </div>
      <div className="ranking-score">
        <strong>{courtCase.caseScore}</strong>
        <span>{scoreLabel(courtCase.caseScore)}</span>
      </div>
      <ArrowRight className="ranking-arrow" size={17} />
    </Link>
  );
}

function LoadingRankingRows() {
  return (
    <div className="ranking-loading">
      {[1, 2, 3, 4].map((item) => (
        <div className="ranking-loading-row" key={item}>
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
