import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateConnectorFn } from "wagmi";

const calls: string[] = [];
const fake = (type: string, id = type): CreateConnectorFn =>
  (() => ({
    id,
    type,
    setup: () => {
      calls.push("setup");
      return Promise.resolve();
    },
    getProvider: () => {
      calls.push("provider");
      return Promise.resolve({ real: true });
    },
    isAuthorized: () => Promise.resolve(true),
    connect(this: { getProvider: () => Promise<unknown> }) {
      return this.getProvider();
    },
  })) as unknown as CreateConnectorFn;

type Made = {
  setup: () => Promise<void>;
  getProvider: () => Promise<unknown>;
  isAuthorized: () => Promise<boolean>;
  connect: () => Promise<unknown>;
};

let store: Record<string, string>;
async function make(type: string, id?: string) {
  const { lazyWalletConnect, allowWalletConnect } = await import("./lazy-walletconnect");
  const c = lazyWalletConnect(fake(type, id))({} as never) as unknown as Made;
  return { c, allowWalletConnect };
}

beforeEach(() => {
  vi.resetModules();
  calls.length = 0;
  store = {};
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null } });
});

describe("lazyWalletConnect", () => {
  it("loads nothing while a page restores the last wallet", async () => {
    const { c } = await make("walletConnect");
    await c.setup();
    expect(await c.getProvider()).toBeUndefined();
    expect(await c.isAuthorized()).toBe(false);
    expect(calls).toEqual([]);
  });

  it("starts once the connect dialog opens", async () => {
    const { c, allowWalletConnect } = await make("walletConnect");
    allowWalletConnect();
    expect(await c.getProvider()).toEqual({ real: true });
  });

  it("starts when the user connects through it", async () => {
    const { c } = await make("walletConnect", "trust");
    expect(await c.connect()).toEqual({ real: true });
  });

  it("restores a WalletConnect wallet that was the last one used", async () => {
    store["wagmi.recentConnectorId"] = '"trust"';
    const { c } = await make("walletConnect", "trust");
    await c.setup();
    expect(await c.isAuthorized()).toBe(true);
    expect(calls).toContain("setup");
  });

  it("leaves other wallets alone", async () => {
    const { c } = await make("injected");
    expect(await c.isAuthorized()).toBe(true);
    expect(await c.getProvider()).toEqual({ real: true });
  });

  it("reports when no code comes back in time, and stays silent when one does", async () => {
    vi.useFakeTimers();
    try {
      const m = await import("./lazy-walletconnect");
      const said = vi.fn();
      m.onWalletConnectQuiet(said);
      let sendUri: () => void = () => undefined;
      const provider = {
        once: (_: string, f: () => void) => {
          sendUri = f;
        },
      };
      const hanging = (() => ({
        id: "walletConnect",
        type: "walletConnect",
        getProvider: () => Promise.resolve(provider),
        connect: () => new Promise(() => undefined),
      })) as unknown as CreateConnectorFn;
      const c = m.lazyWalletConnect(hanging)({} as never) as unknown as Made;

      void c.connect();
      await vi.advanceTimersByTimeAsync(10);
      sendUri();
      await vi.advanceTimersByTimeAsync(m.WALLETCONNECT_WAIT_MS * 2);
      expect(said).not.toHaveBeenCalled();

      void c.connect();
      await vi.advanceTimersByTimeAsync(m.WALLETCONNECT_WAIT_MS + 10);
      expect(said).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
