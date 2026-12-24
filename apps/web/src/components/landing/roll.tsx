import type { ReactNode } from "react";

/**
 * A button label that rolls on hover: the words slide up and out while a copy slides in from
 * below. The copy is drawn by CSS from data-t, with empty alt text so it is read once. A label
 * that is not plain words is shown as it is.
 */
export function Roll({ children }: { children: ReactNode }) {
  if (typeof children !== "string") return <>{children}</>;
  return (
    <span className="mm-roll" data-t={children}>
      <span>{children}</span>
    </span>
  );
}
