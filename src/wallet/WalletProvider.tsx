"use client";
import { SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getFullnodeUrl } from "@mysten/sui/client";
import type { ReactNode } from "react";

// Network configuration
const networks = {
  testnet: { url: getFullnodeUrl("testnet") },
  mainnet: { url: getFullnodeUrl("mainnet") },
  devnet: { url: getFullnodeUrl("devnet") },
};

interface WalletContextProviderProps {
  children: ReactNode;
}

export function WalletContextProvider({
  children,
}: WalletContextProviderProps) {
  return (
    <SuiClientProvider networks={networks} defaultNetwork="testnet">
      <WalletProvider>{children}</WalletProvider>
    </SuiClientProvider>
  );
}
