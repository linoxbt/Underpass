import type { Metadata } from "next";
import type { ReactNode } from "react";

// The trace layout above sets a plain title, so the site's "· Underpass" template is restated here.
export const metadata: Metadata = { title: { absolute: "Transaction · Underpass" } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
