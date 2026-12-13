import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Connect GitHub",
  description:
    "Install Merge Court on your repositories, choose the account or organization, and require issue-resolution checks before merge.",
};

export default function ConnectLayout({ children }: { children: ReactNode }) {
  return children;
}
