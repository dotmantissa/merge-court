"use client";

import { usePrivy } from "@privy-io/react-auth";
import {
  FolderClock,
  Gavel,
  LogIn,
  LogOut,
  Plus,
  Scale,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { useSignInDialog } from "@/components/sign-in-dialog";
import { ThemeToggle } from "@/components/theme-toggle";

const nav = [
  { href: "/", label: "Docket", icon: Gavel },
  { href: "/file", label: "File a case", icon: Plus },
  { href: "/mine", label: "My cases", icon: FolderClock },
];

function isCurrent(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { ready, authenticated, user, logout } = usePrivy();
  const { openSignIn } = useSignInDialog();
  const email = user?.email?.address;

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
                onClick={() => logout()}
                title="Sign out"
              >
                <span className="account-dot">{email?.slice(0, 1).toUpperCase()}</span>
                <span className="account-email">{email}</span>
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
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
