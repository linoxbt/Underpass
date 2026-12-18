"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Client-side redirect for the static export (Netlify also redirects these paths). */
export function Redirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return null;
}
