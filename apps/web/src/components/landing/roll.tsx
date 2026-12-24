/**
 * A button label that rolls on hover: the words slide up and out while a copy slides in from
 * below. The copy is drawn by CSS from data-t, with empty alt text so it is read once.
 */
export function Roll({ children }: { children: string }) {
  return (
    <span className="mm-roll" data-t={children}>
      <span>{children}</span>
    </span>
  );
}
