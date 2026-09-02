"use client";

import {
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Gavel,
  ListFilter,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  CaseRow,
  EmptyDocket,
  LoadingRows,
  PaginationControls,
} from "@/components/court-ui";
import { useCourtApi } from "@/lib/client-api";
import type { CourtCase } from "@/lib/types";

type Filter = "all" | "reviewing" | "ruled" | "appealed";

const filters: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "All cases" },
  { value: "reviewing", label: "In review" },
  { value: "ruled", label: "Ruled" },
  { value: "appealed", label: "Appealed" },
];

export default function DocketPage() {
  const api = useCourtApi();
  const [cases, setCases] = useState<CourtCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [casePage, setCasePage] = useState(0);

  useEffect(() => {
    let active = true;
    api<{ cases: CourtCase[] }>("/api/cases")
      .then((result) => {
        if (active) setCases(result.cases);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "The docket could not be loaded",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return cases.filter((courtCase) => {
      const statusMatch =
        filter === "all" ||
        (filter === "reviewing" &&
          ["submitting", "filing", "filed", "reviewing"].includes(
            courtCase.status,
          )) ||
        courtCase.status === filter;
      const textMatch =
        !needle ||
        courtCase.repo.toLowerCase().includes(needle) ||
        courtCase.preview?.pull.title.toLowerCase().includes(needle) ||
        courtCase.preview?.pull.author.toLowerCase().includes(needle);
      return statusMatch && textMatch;
    });
  }, [cases, filter, query]);

  const ruled = cases.filter((item) => item.status === "ruled").length;
  const active = cases.filter((item) =>
    ["submitting", "filing", "filed", "reviewing", "appealed"].includes(
      item.status,
    ),
  ).length;
  const full = cases.filter((item) => item.verdict === "FULL").length;

  return (
    <div className="page-wrap page-enter">
      <section className="docket-heading">
        <div>
          <p className="eyebrow">Public record</p>
          <h1>The docket</h1>
          <p className="page-intro">
            Code can be messy. The ruling should not be.
          </p>
        </div>
        <Link className="button button-primary" href="/file">
          File a case
          <ArrowRight size={18} />
        </Link>
      </section>

      <section className="court-stats" aria-label="Court activity">
        <div>
          <span className="stat-icon">
            <Gavel size={18} />
          </span>
          <p>Public cases</p>
          <strong>{cases.length}</strong>
        </div>
        <div>
          <span className="stat-icon">
            <CircleDashed size={18} />
          </span>
          <p>Under review</p>
          <strong>{active}</strong>
        </div>
        <div>
          <span className="stat-icon">
            <CheckCircle2 size={18} />
          </span>
          <p>Rulings issued</p>
          <strong>{ruled}</strong>
        </div>
        <div className="stat-accent">
          <p>Full payouts</p>
          <strong>{full}</strong>
          <small>Good code gets its due.</small>
        </div>
      </section>

      <section className="docket-panel">
        <div className="docket-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Case status">
            <ListFilter size={17} />
            {filters.map((item) => (
              <button
                type="button"
                role="tab"
                aria-selected={filter === item.value}
                className={filter === item.value ? "is-active" : ""}
                key={item.value}
                onClick={() => {
                  setFilter(item.value);
                  setCasePage(0);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <label className="docket-search">
            <Search size={17} />
            <span className="sr-only">Search the docket</span>
            <input
              type="search"
              placeholder="Repo, pull request, or author"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setCasePage(0);
              }}
            />
          </label>
        </div>

        {error ? (
          <div className="notice notice-error">{error}</div>
        ) : loading ? (
          <LoadingRows />
        ) : cases.length === 0 ? (
          <EmptyDocket
            action={
              <Link className="text-link" href="/file">
                Bring the first case
                <ArrowRight size={16} />
              </Link>
            }
          />
        ) : (
          <>
            <div className="case-list">
              {visible.slice(casePage * 10, casePage * 10 + 10).map((courtCase) => (
                <div className="case-enter" key={courtCase.id}>
                  <CaseRow courtCase={courtCase} />
                </div>
              ))}
              {visible.length === 0 ? (
                <div className="filtered-empty">
                  No case matches that search. The docket is being very literal.
                </div>
              ) : null}
            </div>
            {visible.length > 10 ? (
              <PaginationControls
                page={casePage}
                hasNext={(casePage + 1) * 10 < visible.length}
                onPrevious={() => setCasePage((page) => page - 1)}
                onNext={() => setCasePage((page) => page + 1)}
              />
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
