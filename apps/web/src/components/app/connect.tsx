"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useConfig, useConnect } from "wagmi";
import { chooseWallet, listWallets, type WalletChoice } from "@/lib/dynamic";
import { plainError } from "@/lib/errors";
import { network } from "@/lib/network";

const Ctx = createContext<() => void>(() => {});

/** Opens the list of BNB Chain wallets. */
export function useConnectBnb(): () => void {
  return useContext(Ctx);
}

export function ConnectProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {open && <ConnectDialog onClose={hide} />}
    </Ctx.Provider>
  );
}

const GET = [
  { name: "MetaMask", href: "https://metamask.io/download" },
  { name: "Rabby", href: "https://rabby.io" },
  { name: "Trust Wallet", href: "https://trustwallet.com/download" },
];

/**
 * On a phone a wallet connects inside its own browser: these open this page there. Only the
 * page's path goes in the link, never what follows it, since the wallet's server may see it.
 */
function phoneLinks() {
  const { host, origin, pathname } = window.location;
  return [
    {
      name: "MetaMask",
      href: `https://metamask.app.link/dapp/${host}${pathname}`,
    },
    {
      name: "Trust Wallet",
      href: `https://link.trustwallet.com/open_url?coin_id=20000714&url=${encodeURIComponent(origin + pathname)}`,
    },
  ];
}

const ROW =
  "flex h-14 w-full items-center gap-3 rounded-xl border border-line px-3 text-left text-[15px] font-medium transition hover:border-fg disabled:opacity-60";

function ConnectDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const config = useConfig();
  const { connectAsync } = useConnect();
  const [wallets, setWallets] = useState<WalletChoice[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A modal dialog: the page behind it is inert, Escape closes it, and focus goes back.
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  // Wallets announce themselves when they are ready, so keep looking while the list is open.
  useEffect(() => {
    let live = true;
    const look = () =>
      listWallets().then(
        (w) => live && setWallets(w),
        () => live && setError("The wallet list didn't load. Reload the page."),
      );
    void look();
    const id = window.setInterval(() => void look(), 1_000);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, []);

  const pick = async (w: WalletChoice) => {
    const connector = config.connectors[0];
    if (!connector) return;
    setAsking(w.key);
    setError(null);
    chooseWallet(w.key);
    try {
      await connectAsync({ connector, chainId: network.bsc.id });
      onClose();
    } catch (e) {
      setError(plainError(e).text);
    } finally {
      setAsking(null);
    }
  };

  const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const none = wallets?.length === 0;
  return (
    <dialog
      ref={ref}
      aria-labelledby={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-3xl border border-line bg-raised p-0 text-fg shadow-float backdrop:bg-black/50"
    >
      <div className="grid gap-4 p-5">
        <div className="flex items-center justify-between">
          <h2 id={title} className="text-lg font-semibold">
            {none && !phone ? "Get a wallet" : "Connect"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="-mr-1 grid size-9 place-items-center rounded-full text-faint hover:bg-soft hover:text-fg"
          >
            ✕
          </button>
        </div>
        <ul className="grid gap-2">
          {wallets?.map((w) => (
            <li key={w.key}>
              <button
                type="button"
                className={ROW}
                disabled={asking !== null}
                onClick={() => void pick(w)}
              >
                <Mark name={w.name} icon={w.icon} />
                <span className="flex-1">{w.name}</span>
                {asking === w.key && <span className="text-sm text-dim">Approve…</span>}
              </button>
            </li>
          ))}
          {none &&
            (phone ? phoneLinks() : GET).map((l) => (
              <li key={l.name}>
                <a
                  className={ROW}
                  href={l.href}
                  rel="noreferrer"
                  {...(phone ? {} : { target: "_blank" })}
                >
                  <Mark name={l.name} icon={null} />
                  <span className="flex-1">{l.name}</span>
                  <span aria-hidden className="text-faint">
                    ↗
                  </span>
                </a>
              </li>
            ))}
          {wallets === null && !error && <li className="h-14 animate-pulse rounded-xl bg-soft" />}
        </ul>
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}

function Mark({ name, icon }: { name: string; icon: string | null }) {
  return icon ? (
    // The wallet's own icon, as data in the page.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={icon} alt="" width={32} height={32} className="size-8 rounded-lg" />
  ) : (
    <span
      aria-hidden
      className="grid size-8 place-items-center rounded-lg bg-soft text-sm font-semibold"
    >
      {name.slice(0, 1)}
    </span>
  );
}
