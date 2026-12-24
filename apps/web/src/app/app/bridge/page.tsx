"use client";

import { useEffect } from "react";

/** The Keep page moved from /app/bridge. Old links, with their transfer and direction, still land on it. */
export default function OldKeepLink() {
  useEffect(() => {
    window.location.replace(`/app/keep${window.location.search}${window.location.hash}`);
  }, []);
  return null;
}
