"use client";

import { useCallback } from "react";
import { hexToBigInt } from "viem";
import { useWalletClient } from "wagmi";
import type { SendTx } from "./flows/out";
import { network } from "./network";

/** Sends a prepared transaction from the connected BNB Chain wallet; null until connected. */
export function useSendTx(): SendTx | null {
  const { data: walletClient } = useWalletClient();
  const send = useCallback<SendTx>(
    async (tx) => {
      if (!walletClient) throw new Error("Connect a BNB Chain wallet first.");
      return walletClient.sendTransaction({
        account: walletClient.account,
        chain: network.bsc,
        to: tx.to,
        data: tx.data,
        value: hexToBigInt(tx.value),
      });
    },
    [walletClient],
  );
  return walletClient ? send : null;
}
