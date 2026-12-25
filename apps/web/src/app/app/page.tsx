"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";

/** Opens the Dashboard for someone whose wallet is connected here, and Keep for anyone else. */
export default function AppIndex() {
  const router = useRouter();
  const { address } = useAccount();
  // The wallet from the last visit is read just after the first render.
  const [read, setRead] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setRead(true), 50);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (address) router.replace("/app/dashboard");
    else if (read) router.replace("/app/keep");
  }, [router, address, read]);
  return null;
}
