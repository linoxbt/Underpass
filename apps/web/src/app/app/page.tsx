"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function AppIndex() {
  const router = useRouter();
  useEffect(() => router.replace("/app/bridge-out"), [router]);
  return null;
}
