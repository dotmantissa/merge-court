"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  FolderClock,
  Gavel,
  GitPullRequest,
  LogIn,
  LogOut,
  PlugZap,
  Plus,
  Scale,
  Trophy,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { useSignInDialog } from "@/components/sign-in-dialog";
import { SignOutDialog } from "@/components/sign-out-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { useCourtApi } from "@/lib/client-api";
import type { GitHubProfile } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  mobileLabel?: string;
  icon: typeof Gavel;
};

const nav: NavItem[] = [
  { href: "/", label: "Docket", icon: Gavel },
  { href: "/reviews", label: "Reviews", icon: GitPullRequest },
  { href: "/connect", label: "Connect", icon: PlugZap },
  { href: "/file", label: "File a case", mobileLabel: "File", icon: Plus },
  { href: "/mine", label: "My cases", mobileLabel: "Cases", icon: FolderClock },
  { href: "/dashboard", label: "Dashboard", mobileLabel: "Dash", icon: UserRound },
  { href: "/leaderboard", label: "Rankings", mobileLabel: "Ranks", icon: Trophy },
];

function isCurrent(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { ready, authenticated, user, logout } = usePrivy();
  const api = useCourtApi();
  const [profileState, setProfileState] = useState<{
    userId: string;
    profile: GitHubProfile;
  } | null>(null);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const { openSignIn } = useSignInDialog();
  useEffect(() => {
    if (!ready || !authenticated) return;
    let active = true;
    api<{ user: { github: GitHubProfile | null } }>("/api/auth/me", undefined, true)
      .then((result) => {
        if (active && user && result.user.github) {
          setProfileState({ userId: user.id, profile: result.user.github });
        } else if (active) {
          setProfileState(null);
        }
      })
      .catch(() => {
        if (active) setProfileState(null);
      });
    return () => {
      active = false;
    };
  }, [api, authenticated, ready, user]);
  const githubProfile =
    profileState && profileState.userId === user?.id ? profileState.profile : null;
  const accountName = githubProfile?.login ?? user?.github?.username ?? "GitHub account";

  async function confirmSignOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await logout();
      setSignOutOpen(false);
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : "Sign out failed",
      );
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="app-frame">
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" href="/" aria-label="Merge Court home">
            <span className="brand-mark">
              <BrandMark />
            </span>
            <span>
              <strong>Merge Court</strong>
              <small>OSS bounty rulings</small>
            </span>
          </Link>

          <nav className="desktop-nav" aria-label="Main navigation">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={isCurrent(pathname, item.href) ? "is-current" : ""}
                >
                  <Icon size={17} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="header-actions">
            <div className="network-pill" title="GenLayer Studio network">
              <span />
              Studio
            </div>
            <ThemeToggle />
            {ready && authenticated ? (
              <button
                className="account-button"
                type="button"
                onClick={() => {
                  setSignOutError("");
                  setSignOutOpen(true);
                }}
                title="Sign out"
              >
                {authenticated && githubProfile?.avatarUrl ? (
                  <Image
                    className="account-avatar"
                    src={githubProfile.avatarUrl}
                    alt=""
                    width={26}
                    height={26}
                    unoptimized
                  />
                ) : (
                  <span className="account-dot">{accountName.slice(0, 1).toUpperCase()}</span>
                )}
                <span className="account-email">{accountName}</span>
                <LogOut size={16} />
              </button>
            ) : (
              <button
                className="button button-dark sign-in-button"
                type="button"
                onClick={openSignIn}
                disabled={!ready}
              >
                <LogIn size={17} />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">{children}</main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <Scale size={17} />
            <span>Judgment for code that deserves a proper look.</span>
          </div>
          <span>Rulings settle on GenLayer.</span>
        </div>
      </footer>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {nav.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={isCurrent(pathname, item.href) ? "is-current" : ""}
            >
              <Icon size={19} />
              <span>{item.mobileLabel ?? item.label}</span>
            </Link>
          );
        })}
      </nav>
      <SignOutDialog
        open={signOutOpen}
        accountName={accountName}
        busy={signingOut}
        error={signOutError}
        onCancel={() => {
          if (!signingOut) setSignOutOpen(false);
        }}
        onConfirm={() => void confirmSignOut()}
      />
    </div>
  );
}
