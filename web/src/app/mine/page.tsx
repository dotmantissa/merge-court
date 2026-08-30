"use client";

import { usePrivy } from "@privy-io/react-auth";
import { ArrowRight, BookOpen, LogIn, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  CaseRow,
  EmptyDocket,
  LoadingRows,
} from "@/components/court-ui";
import { useSignInDialog } from "@/components/sign-in-dialog";
import { useCourtApi } from "@/lib/client-api";
import type { CourtCase } from "@/lib/types";

export default function MyCasesPage() {
  const api = useCourtApi();
  const { ready, authenticated, user } = usePrivy();
  const { openSignIn } = useSignInDialog();
  const [cases, setCases] = useState<CourtCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
          <p>
            Sign in with the email you used to file. No wallet archaeology
            required.
          </p>
          <button className="button button-primary" onClick={openSignIn}>
            <LogIn size={18} />
            Sign in with email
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
            Signed in as {user?.email?.address}. These are your filings and
            appeals.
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
          <div className="case-list">
            {cases.map((courtCase) => (
              <CaseRow key={courtCase.id} courtCase={courtCase} />
            ))}
          </div>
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
