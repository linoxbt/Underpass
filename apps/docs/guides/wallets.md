# Wallets

<p class="lead">Underpass uses two wallets: a BNB Chain wallet for the public side and a Zcash wallet for the shielded side. Neither is ever linked to the other on-chain.</p>

## BNB Chain wallet

Choose **BNB wallet** and pick a wallet: MetaMask, Rabby, Trust Wallet, or any other extension in your browser. [Dynamic](https://www.dynamic.xyz) finds and connects it. On a phone, the list opens this page in your wallet's own browser. Underpass asks you to switch to BNB Chain (chain 56) if you're on another network, and adds it if your wallet doesn't have it.

### Two signatures to unlock

Each time you choose **Unlock**, your wallet asks for two signatures. Neither sends a transaction or costs gas. The very first time, it asks for each one twice (four prompts): Underpass compares the pairs to make sure your wallet signs the same way every time, before anything is stored.

| Signature                    | What it is for                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| Vault unlock (plain message) | Derives the key that encrypts your vault: the browser store holding one-time keys and your transfers. |
| Pool keys (typed data)       | Derives your Privacy Pools account keys, which make and spend your notes.                             |

Because the keys come from signatures, the same wallet always produces the same keys. That is how an [encrypted backup](/guides/recovery#back-up-your-vault) opens on another browser.

### Regular wallets only

The wallet must be an EOA, a regular wallet with a private key. Smart-contract wallets (Safe, Argent and other ERC-1271 wallets) and some MPC wallets can produce a different signature each time, which would make your vault unreadable on the next visit. Underpass checks this and refuses such wallets with a clear message: on first use by signing each message twice and comparing, and on every later unlock by comparing your pool keys with a fingerprint saved in your vault. A mismatch stops the unlock before any deposit, so you can't put funds into an account you couldn't spend from. EIP-7702 accounts, which are EOAs with delegated code, are supported.

### The first deposit registers your account

The first time you deposit, Privacy Pools needs your account registered in its keystore contract. Your wallet asks for that transaction just before the deposit. It happens once per wallet.

## Zcash wallet: NoirWallet

Underpass connects to NoirWallet's browser extension. Choose **Connect NoirWallet** in the header or on the Keep page. To pay from a phone or another Zcash wallet, scan the payment's QR code instead.

Once connected, the header shows your shielded address. The Keep card shows your shielded balance and uses your address as the default recipient.

### It stays connected

When you refresh the page, Underpass reconnects the wallet you used last without asking again. The extension answers if this site is still approved in it. If you choose **Disconnect**, Underpass forgets the wallet until you connect again.

::: info If the extension was locked
If NoirWallet was locked when the page loaded, the silent reconnect fails and Underpass forgets the wallet. Unlock NoirWallet and connect once more.
:::

### Shielded addresses only

Keep in Zcash payouts go only to shielded receivers.

- A **unified address** (`u1…`) can carry a transparent receiver next to its shielded ones. Underpass removes the transparent receiver before quoting. Your wallet still owns the Sapling and Orchard receivers that remain, so it still sees the ZEC.
- A **transparent address** (`t1…`) is refused. Paying it would publish the amount and the recipient.

You can use any Zcash wallet as the Keep in Zcash recipient by pasting its unified address. Bring back needs NoirWallet, because Underpass asks the wallet to pay from its shielded balance.

## Wallet privacy tips

- Use a Zcash address that has never been linked to your identity.
- For a [Withdraw](/guides/withdraw), use a brand-new BNB address, not the wallet you deposited from.
- Your wallet's RPC and the services your browser talks to can see your IP address. Use a VPN or Tor if that matters to you. See [What each service sees](/privacy/model#what-each-service-sees).
