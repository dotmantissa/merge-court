"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import type { ReactNode } from "react";

import { AuthDialogProvider } from "@/components/sign-in-dialog";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <PrivyProvider
      appId={(process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim()}
      config={{
        loginMethods: ["github"],
        embeddedWallets: {
          ethereum: { createOnLogin: "off" },
          solana: { createOnLogin: "off" },
        },
        appearance: {
          accentColor: "#ffd60a",
          logo: "/icon.svg",
          showWalletLoginFirst: false,
        },
      }}
    >
      <AuthDialogProvider>{children}</AuthDialogProvider>
    </PrivyProvider>
  );
}
