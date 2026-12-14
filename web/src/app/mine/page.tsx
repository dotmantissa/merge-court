"use client";

import { ArrowRight, BookOpen, LogIn, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  CaseRow,
  EmptyDocket,
  LoadingRows,
  PaginationControls,
} from "@/components/court-ui";
import { useSignInDialog } from "@/components/sign-in-dialog";
import { useCourtApi } from "@/lib/client-api";
import { useClientAuth } from "@/lib/client-auth";
import type { CourtCase } from "@/lib/types";

export default function MyCasesPage() {
  const api = useCourtApi();
  const { ready, authenticated, user } = useClientAuth();
  const { openSignIn } = useSignInDialog();
  const [cases, setCases] = useState<CourtCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [casePage, setCasePage] = useState(0);

  useEffect(() => {
    if (!ready || !authenticated) return;
    let active = true;
    api<{ cases: CourtCase[] }>("/api/cases?mine=1", undefined, true)
      .then((result) => {
        if (active) setCases(result.cases);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Your cases could not be loaded",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, authenticated, ready]);

  if (!ready) {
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
            <BookOpen size={30} />
          </span>
          <p className="eyebrow">Private casebook</p>
          <h1>Your filings live here</h1>
          <p>Sign in with GitHub to view your filings and appeals.</p>
          <button className="button button-primary" onClick={openSignIn}>
            <LogIn size={18} />
            Sign in with GitHub
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrap page-enter">
      <section className="compact-heading">
        <div>
          <p className="eyebrow">Private casebook</p>
          <h1>My cases</h1>
          <p className="page-intro">
            Signed in as {user?.github?.username ?? "your GitHub account"}.
            These are your filings and appeals.
          </p>
        </div>
        <Link className="button button-primary" href="/file">
          <Plus size={18} />
          File a case
        </Link>
      </section>

      <section className="docket-panel personal-docket">
        <div className="personal-heading">
          <div>
            <h2>Casebook</h2>
            <p>
              {cases.length} {cases.length === 1 ? "filing" : "filings"}
            </p>
          </div>
          <BookOpen size={21} />
        </div>
        {error ? (
          <div className="notice notice-error">{error}</div>
        ) : loading ? (
          <LoadingRows />
        ) : cases.length ? (
          <>
            <div className="case-list">
              {cases.slice(casePage * 10, casePage * 10 + 10).map((courtCase) => (
                <CaseRow key={courtCase.id} courtCase={courtCase} />
              ))}
            </div>
            <PaginationControls
              page={casePage}
              hasNext={(casePage + 1) * 10 < cases.length}
              onPrevious={() => setCasePage((page) => page - 1)}
              onNext={() => setCasePage((page) => page + 1)}
            />
          </>
        ) : (
          <EmptyDocket
            mine
            action={
              <Link className="text-link" href="/file">
                File your first case
                <ArrowRight size={16} />
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
