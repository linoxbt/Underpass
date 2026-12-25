import { getAddress } from "viem";
import { bsc } from "viem/chains";
import { beforeEach, describe, expect, it, vi } from "vitest";

const A = "0x761bC7Ad577f38b14d77a3C64927330364cA117C";
const B = "0x747df176962e1495355562fe30b65f276f0b8404";

let loads = 0;
let settings = 0;
let provider: ReturnType<typeof wallet>;

function wallet() {
  const on: Record<string, (a: never) => void> = {};
  return {
    key: "metamaskevm",
    chain: "EVM",
    metadata: { displayName: "MetaMask", icon: "data:image/svg+xml,x" },
    chainId: "56",
    addresses: [A] as string[],
    on,
    events: {
      on: (e: string, f: (a: never) => void) => (on[e] = f),
      off: (e: string) => delete on[e],
    },
    connect: vi.fn(() => Promise.resolve({ addresses: [{ address: A }] })),
    disconnect: vi.fn(() => Promise.resolve()),
    getConnectedAddresses: vi.fn(function (this: void) {
      return Promise.resolve({ addresses: provider.addresses });
    }),
    getActiveNetworkId: () => Promise.resolve({ networkId: provider.chainId }),
    switchActiveNetwork: vi.fn(({ networkId }: { networkId: string }) => {
      provider.chainId = networkId;
      return Promise.resolve();
    }),
    addNetwork: vi.fn(() => Promise.resolve()),
    request: vi.fn(),
  };
}

vi.mock("./dynamic-client", () => {
  loads++;
  return {
    loadSettings: () => settings++,
    walletProviders: () => [provider],
    walletProvider: (key: string) => (key === provider.key ? provider : undefined),
  };
});

let store: Record<string, string>;
const emitted: [string, unknown][] = [];

async function make() {
  const m = await import("./dynamic");
  const c = m.dynamicConnector()({
    chains: [bsc],
    emitter: { emit: (e: string, d: unknown) => emitted.push([e, d]) },
  } as never);
  return { m, c };
}

beforeEach(() => {
  vi.resetModules();
  loads = 0;
  settings = 0;
  emitted.length = 0;
  provider = wallet();
  store = {};
  vi.stubGlobal("window", {
    location: { origin: "https://underpass.test" },
    localStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => (store[k] = v),
      removeItem: (k: string) => delete store[k],
    },
  });
});

describe("the BNB Chain wallet through Dynamic", () => {
  it("loads nothing on a page visit with no wallet to restore", async () => {
    const { c } = await make();
    expect(await c.getProvider()).toBeUndefined();
    expect(await c.isAuthorized()).toBe(false);
    expect(loads).toBe(0);
  });

  it("restores the last wallet without asking it, and without Dynamic's servers", async () => {
    store["underpass:bnb-wallet"] = "metamaskevm";
    const { c } = await make();
    expect(await c.isAuthorized()).toBe(true);
    const r = await c.connect({ isReconnecting: true });
    expect(r).toEqual({ accounts: [A], chainId: 56 });
    expect(provider.connect).not.toHaveBeenCalled();
    expect(settings).toBe(0);
  });

  it("does not restore a wallet that no longer allows this site", async () => {
    store["underpass:bnb-wallet"] = "metamaskevm";
    provider.addresses = [];
    const { c } = await make();
    expect(await c.isAuthorized()).toBe(false);
  });

  it("connects the chosen wallet and remembers it until it is disconnected", async () => {
    const { m, c } = await make();
    expect(await m.listWallets()).toEqual([
      { key: "metamaskevm", name: "MetaMask", icon: "data:image/svg+xml,x" },
    ]);
    m.chooseWallet("metamaskevm");
    expect((await c.connect({ chainId: 56 })).accounts).toEqual([A]);
    expect(store["underpass:bnb-wallet"]).toBe("metamaskevm");
    await c.disconnect();
    expect(provider.disconnect).toHaveBeenCalled();
    expect(store["underpass:bnb-wallet"]).toBeUndefined();
    expect(await c.getProvider()).toBeUndefined();
  });

  it("shows no icon that would have to come from another server", async () => {
    provider.metadata.icon = "https://icons.example/w.svg";
    const { m } = await make();
    expect((await m.listWallets())[0]?.icon).toBeNull();
  });

  it("switches to BNB Chain, adding it to a wallet that lacks it", async () => {
    provider.chainId = "1";
    provider.switchActiveNetwork.mockImplementationOnce(() =>
      Promise.reject(
        Object.assign(new Error("no such chain"), { name: "UnrecognizedNetworkError" }),
      ),
    );
    const { m, c } = await make();
    m.chooseWallet("metamaskevm");
    expect((await c.connect({ chainId: 56 })).chainId).toBe(56);
    expect(provider.addNetwork).toHaveBeenCalledWith({
      networkData: expect.objectContaining({ networkId: "56", displayName: "BNB Smart Chain" }),
    });
  });

  it("stays connected when the network switch is declined, and adds nothing", async () => {
    provider.chainId = "1";
    provider.switchActiveNetwork.mockImplementation(() =>
      Promise.reject(Object.assign(new Error("no"), { name: "UserRejectedError" })),
    );
    const { m, c } = await make();
    m.chooseWallet("metamaskevm");
    expect((await c.connect({ chainId: 56 })).chainId).toBe(1);
    expect(provider.addNetwork).not.toHaveBeenCalled();
    await expect(c.switchChain!({ chainId: 56 })).rejects.toMatchObject({ code: 4001 });
  });

  it("follows the wallet to another account or network, and leaves with it", async () => {
    const { m, c } = await make();
    m.chooseWallet("metamaskevm");
    await c.connect({ chainId: 56 });
    provider.on.accountsChanged!({ addresses: [B] } as never);
    provider.on.networkChanged!({ networkId: "1" } as never);
    provider.on.accountsChanged!({ addresses: [] } as never);
    expect(emitted).toEqual([
      ["change", { accounts: [getAddress(B)] }],
      ["change", { chainId: 1 }],
      ["disconnect", undefined],
    ]);
    expect(provider.on).toEqual({});
  });

  it("says the user declined when they decline to connect", async () => {
    provider.connect.mockImplementation(() =>
      Promise.reject(Object.assign(new Error("denied"), { code: 4001 })),
    );
    const { m, c } = await make();
    m.chooseWallet("metamaskevm");
    await expect(c.connect({ chainId: 56 })).rejects.toMatchObject({ code: 4001 });
    expect(store["underpass:bnb-wallet"]).toBeUndefined();
  });
});
