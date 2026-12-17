import { CryptoService, type ProtocolKeys } from "@0xbow/privacy-pools-v2-sdk";
import { keccak256, type Address, type Hex, type LocalAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

/** A BSC key that exists for one transfer: it receives a withdrawal or a swap and forwards it. */
export type OneTimeKey = { address: Address; privateKey: Hex };

export function newOneTimeKey(): OneTimeKey {
  const privateKey = generatePrivateKey();
  return { address: privateKeyToAccount(privateKey).address, privateKey };
}

export function oneTimeAccount(key: OneTimeKey): LocalAccount {
  return privateKeyToAccount(key.privateKey);
}

/**
 * EIP-712 payload whose signature seeds a Privacy Pools account. The SDK requires
 * `addressHash = keccak256(signer)`; the rest is Underpass's own, so an Underpass pool
 * account is separate from the one the official Privacy Pools app derives.
 */
export function poolKeysTypedData(signer: Address, chainId: number) {
  return {
    domain: { name: "Underpass", version: "1", chainId },
    types: {
      PoolAccount: [
        { name: "purpose", type: "string" },
        { name: "addressHash", type: "bytes32" },
      ],
    },
    primaryType: "PoolAccount" as const,
    message: {
      purpose: "Derive my Underpass Privacy Pools account. Sign only on Underpass.",
      addressHash: keccak256(signer),
    },
  };
}

export function deriveProtocolKeys(signer: Address, signature: Hex): ProtocolKeys {
  const keys = new CryptoService().deriveKeysFromSignature({
    signature,
    signerAddress: signer,
    revocableKeyIndex: "0x0",
    addressHash: keccak256(signer),
  });
  return { ...keys, revocableKeyIndex: "0x0" } as ProtocolKeys;
}

/** Pool keys for a one-time account: the one-time key signs the same payload itself. */
export async function deriveOneTimeProtocolKeys(key: OneTimeKey, chainId: number) {
  const account = oneTimeAccount(key);
  const signature = await account.signTypedData(poolKeysTypedData(account.address, chainId));
  return deriveProtocolKeys(account.address, signature);
}
