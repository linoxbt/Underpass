# X thread

Post from the project account once the repo is public and the video is up. Replace the bracketed links, and tag the sponsors' accounts if you like. Each post fits in 280 characters.

**1/**

> Underpass: a privacy bridge between BNB Chain and shielded Zcash.
>
> Send BNB or USDT, receive shielded ZEC. Or the other way. Nobody can tell which BNB Chain wallet funds which Zcash wallet.
>
> Built for the BNB Privacy Hackathon 🧵
>
> https://underpass.linoxbt.tech

**2/**

> The problem: exchanges and public bridges link both ends. Your Zcash side can be fully shielded and still be traced back by the hop that got you there.

**3/**

> On BNB Chain, your deposit goes into 0xbow's Privacy Pools v2. A relayer withdraws it to a fresh one-time address, with a zero-knowledge proof made in your browser. No on-chain link back to your wallet.

**4/**

> The swap runs through NEAR Intents 1Click with confidentiality on, so the two sides of the swap never appear side by side on NEAR. Every quote is signature-checked in the browser before funds move.

**5/**

> On Zcash, the ZEC lands in a shielded address. Underpass decodes the unified address and drops any transparent receiver, so it can't land in public. Pay a bridge in from NoirWallet or any Zcash wallet with a QR code.

**6/**

> Timing is the usual leak. Underpass waits for 5 later deposits and 24 hours before it withdraws, and shows the expected wait live. Want it sooner? Fast mode goes after ASP review, and the receipt says the crowd was smaller.

**7/**

> USDT works too: it enters the pool as ppUSDT, the busiest asset in the BNB Chain pool, and earns Aave yield while it waits. A bridge in can deliver as USDT to any address in one step.

**8/**

> No custody, no Underpass server with keys. Everything runs in your browser from an encrypted vault. A notification tells you when a waiting bridge is ready to finish.

**9/**

> And we say what isn't hidden: deposits, amounts on BNB Chain, your IP to the RPCs. Each transfer gets a privacy receipt listing what it left in public.
>
> Demo: [video link]
> Code: [repo link]
> Docs: https://underpass.linoxbt.tech/docs/
