"use client";

import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  function toggle() {
    const next =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("merge-court-theme", next);
  }

  return (
    <button
      className="icon-button"
      type="button"
      onClick={toggle}
      aria-label="Toggle color mode"
      title="Toggle color mode"
    >
      <Moon className="theme-icon-light" size={18} />
      <Sun className="theme-icon-dark" size={18} />
    </button>
  );
}
