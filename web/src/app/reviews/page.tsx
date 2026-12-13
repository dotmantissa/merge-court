"use client";

import {
  GitPullRequest,
  ListFilter,
  LoaderCircle,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { EmptyDocket, PaginationControls } from "@/components/court-ui";
import { ReviewRow } from "@/components/github-review-ui";
import { useCourtApi } from "@/lib/client-api";
import type { PublicGitHubReview } from "@/lib/public-review";

type Filter = "all" | "active" | "passed" | "failed" | "skipped";

const filters: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "All reviews" },
  { value: "active", label: "In review" },
  { value: "passed", label: "Passed" },
  { value: "failed", label: "Not passed" },
  { value: "skipped", label: "Skipped" },
];

export default function ReviewsPage() {
  const api = useCourtApi();
  const [reviews, setReviews] = useState<PublicGitHubReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: "20",
        offset: String(page * 20),
      });
      if (search.trim()) params.set("search", search.trim());
      const result = await api<{
        reviews: PublicGitHubReview[];
        hasMore: boolean;
      }>(`/api/reviews?${params.toString()}`);
      setReviews(result.reviews);
      setHasMore(result.hasMore);
      setError("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "The review log could not be loaded",
      );
    } finally {
      setLoading(false);
    }
  }, [api, page, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const visible = useMemo(
    () =>
      reviews.filter((review) => {
        if (filter === "all") return true;
        if (filter === "active") {
          return ["queued", "running", "action_required"].includes(review.status);
        }
        return review.status === filter;
      }),
    [filter, reviews],
  );

  return (
    <div className="page-wrap page-enter">
      <section className="docket-heading">
        <div>
          <p className="eyebrow">GitHub App record</p>
          <h1>Review log</h1>
          <p className="page-intro">
            Every automatic issue-resolution check, with the GenLayer ruling
            behind it.
          </p>
        </div>
        <div className="review-log-mark" aria-hidden="true">
          <GitPullRequest size={28} />
          <span>PR</span>
        </div>
      </section>

      <section className="docket-panel review-panel">
        <div className="docket-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Review status">
            <ListFilter size={17} />
            {filters.map((item) => (
              <button
                type="button"
                role="tab"
                aria-selected={filter === item.value}
                className={filter === item.value ? "is-active" : ""}
                key={item.value}
                onClick={() => setFilter(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <form
            className="docket-search"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(0);
              setSearch(query.trim());
            }}
          >
            <Search size={17} />
            <span className="sr-only">Search public reviews</span>
            <input
              type="search"
              placeholder="Repo, PR URL, or contributor"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </form>
        </div>

        {loading ? (
          <div className="empty-state">
            <LoaderCircle className="spin" size={24} />
            <p>Reading the review log</p>
          </div>
        ) : error ? (
          <div className="empty-state">
            <h2>The log is unavailable</h2>
            <p>{error}</p>
            <button className="button button-dark" type="button" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : visible.length === 0 ? (
          <EmptyDocket />
        ) : (
          <div className="case-list">
            {visible.map((review) => (
              <ReviewRow key={review.id} review={review} />
            ))}
          </div>
        )}

        <PaginationControls
          page={page}
          hasNext={hasMore}
          disabled={loading}
          onPrevious={() => setPage((current) => Math.max(0, current - 1))}
          onNext={() => setPage((current) => current + 1)}
        />
      </section>
    </div>
  );
}
