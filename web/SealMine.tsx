"use client";
// "Seal mine": a reader seals their own up / flat / down call for the coming open as ONE Memo transaction from their own wallet.
// Wallets are found by the Wallet Standard (Phantom, Solflare, Backpack, …); no key, seed or signature ever touches this server, which only
// supplies a blockhash and later reads whether the transaction landed. The exact memo text is shown before anything is signed.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { WalletProvider, useWallet } from "@solana/wallet-adapter-react";
import { DIRS, OUTSIDE_TICKERS, outsideMemo, sealTransaction, type Dir } from "../lib/outsideMemo.ts";

interface Prep {
  cluster: "mainnet" | "devnet"; blockId: string; anchorUtc: string; openUtc: string; outcomeUtc: string; desk: string; tagLamports: number;
  memoPrefix: string; laterInformationMin: number; publicRpc: string; closed: boolean; blockhash?: string; lastValidBlockHeight?: number; error?: string;
}
type Phase = "idle" | "preparing" | "wallet" | "sent" | "landed" | "failed";
const LABEL: Record<Dir, string> = { up: "Up", flat: "Flat", down: "Down" };
const utc = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function Inner({ cluster }: { cluster: "mainnet" | "devnet" }) {
  const { wallets, wallet, select, connect, connected, connecting, publicKey, sendTransaction, disconnect } = useWallet();
  const [picks, setPicks] = useState<Record<string, Dir | undefined>>({});
  const [prep, setPrep] = useState<Prep | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [err, setErr] = useState<string | null>(null);
  const [sig, setSig] = useState<string | null>(null);

  useEffect(() => { fetch(`/api/seal/prepare?cluster=${cluster}`).then((r) => r.json()).then(setPrep).catch((e) => setErr(String(e))); }, [cluster]);

  const chosen = useMemo(() => OUTSIDE_TICKERS.filter((t) => picks[t]).map((t) => ({ ticker: t as string, dir: picks[t]! })), [picks]);
  const memo = useMemo(() => { try { return prep && chosen.length ? outsideMemo(prep.blockId, chosen, prep.memoPrefix) : null; } catch { return null; } }, [prep, chosen]);
  const installed = wallets.filter((w) => w.readyState === "Installed");

  const pickWallet = useCallback(async (name: string) => {
    setErr(null);
    try { select(name as any); } catch (e: any) { setErr(e.message); }
  }, [select]);
  // Connect one tick AFTER the provider has attached its listeners: a wallet that already holds an authorised account (a returning Phantom
  // user) connects synchronously, and a connect() fired in this same commit would emit its event before anyone listens.
  useEffect(() => {
    if (!wallet || connected || connecting || wallet.readyState !== "Installed") return;
    const id = setTimeout(() => { connect().catch((e: any) => setErr(e?.message ?? "the wallet refused to connect")); }, 0);
    return () => clearTimeout(id);
  }, [wallet, connected, connecting, connect]);

  const seal = useCallback(async () => {
    if (!publicKey || !memo) return;
    setErr(null); setPhase("preparing");
    try {
      const p: Prep = await fetch(`/api/seal/prepare?cluster=${cluster}`, { cache: "no-store" }).then((r) => r.json());
      if (p.error || !p.blockhash) throw new Error(p.error ?? "no blockhash");
      const tx = sealTransaction(publicKey, new PublicKey(p.desk), memo, p.tagLamports, p.blockhash, p.lastValidBlockHeight!);
      setPhase("wallet");
      const s = await sendTransaction(tx, new Connection(p.publicRpc, "confirmed"));
      setSig(s); setPhase("sent");
    } catch (e: any) { setErr(e?.message || "the wallet did not sign"); setPhase("failed"); }
  }, [publicKey, memo, cluster, sendTransaction]);

  // poll our own server for the landing (never the keyed RPC from the browser)
  useEffect(() => {
    if (!sig || phase !== "sent") return;
    let stop = false, n = 0;
    const tick = async () => {
      n++;
      try {
        const j = await fetch(`/api/seal/status?cluster=${cluster}&sig=${sig}`, { cache: "no-store" }).then((r) => r.json());
        if (stop) return;
        if (j.found && j.failed) { setErr("The transaction landed but failed on chain; nothing was sealed."); setPhase("failed"); return; }
        if (j.found && (j.status === "confirmed" || j.status === "finalized")) { setPhase("landed"); return; }
      } catch { /* try again */ }
      if (n < 40 && !stop) setTimeout(tick, 3000);
    };
    tick();
    return () => { stop = true; };
  }, [sig, phase, cluster]);

  if (!prep) return err ? <p className="sm-err" role="alert">Could not reach the site's seal service: {err}. Reload to try again.</p> : <p className="caption" role="status">Reading the coming weekend…</p>;
  if (prep.error && !prep.closed) return <div className="strip"><b>Not ready</b><span>{prep.error} Reload to try again.</span></div>;
  if (prep.closed) return <div className="strip"><b>Closed</b><span>{prep.error ?? `The window for ${prep.blockId} closed at the bell.`}</span></div>;
  const explorer = sig ? `https://explorer.solana.com/tx/${sig}${cluster === "devnet" ? "?cluster=devnet" : ""}` : null;

  return (
    <div className="sealmine">
      <div className="strip" style={{ marginBottom: 18 }}>
        <b>{prep.blockId}</b>
        <span>Seal before the bell: <b className="data">{utc(prep.openUtc)}</b>. Seals up to {prep.laterInformationMin} min after the anchor ({utc(prep.anchorUtc)}) are the main cohort; later ones are scored in a separate, labelled cohort.</span>
      </div>

      <fieldset className="sm-set">
        <legend className="display">1 · Your call, per ticker (pick at least one)</legend>
        <p className="caption" style={{ marginTop: 0 }}>The question is the weekend move, from {utc(prep.anchorUtc)} to the first clean hour after Monday&apos;s open ({utc(prep.outcomeUtc)}). <b>Flat</b> means inside that ticker&apos;s noise floor in the desk&apos;s sealed call.</p>
        {OUTSIDE_TICKERS.map((t) => (
          <div className="sm-row" key={t} role="radiogroup" aria-label={`${t} direction`}>
            <span className="data sm-t">{t}</span>
            <div className="chips" style={{ margin: 0 }}>
              {DIRS.map((d) => (
                <button type="button" key={d} className="chip" aria-pressed={picks[t] === d} onClick={() => setPicks((p) => ({ ...p, [t]: p[t] === d ? undefined : d }))}>{LABEL[d]}</button>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <fieldset className="sm-set">
        <legend className="display">2 · What you will sign</legend>
        <pre className="data sm-memo" aria-live="polite">{memo ?? "Pick at least one ticker."}</pre>
        <p className="caption">One transaction from your wallet: a {prep.tagLamports}-lamport tag to the desk address <span className="data">{short(prep.desk)}</span> (so the desk&apos;s ledger lists it) and this Memo. Network fee about 0.000006 SOL{cluster === "devnet" ? " (devnet: free test coins)" : ""}. Nothing else; no approval, no token access. Your address is shown shortened on the public ledger.</p>
      </fieldset>

      <fieldset className="sm-set">
        <legend className="display">3 · Sign with your wallet</legend>
        {!connected && (installed.length ? (
          <div className="chips" style={{ margin: 0 }}>
            {installed.map((w) => <button type="button" key={w.adapter.name} className="chip" onClick={() => pickWallet(w.adapter.name)} disabled={connecting}>{w.adapter.name}</button>)}
          </div>
        ) : <p className="caption" style={{ margin: 0 }}>No Solana wallet found in this browser. Install Phantom, Solflare or Backpack (or open this page in a wallet&apos;s own browser on your phone), then reload.</p>)}
        {connected && publicKey && (
          <p style={{ margin: "0 0 12px" }}>Connected: <span className="data">{short(publicKey.toBase58())}</span> via {wallet?.adapter.name} · <button type="button" className="linklike" onClick={() => disconnect()}>disconnect</button></p>
        )}
        <button type="button" className="btn" disabled={!connected || !memo || phase === "preparing" || phase === "wallet" || phase === "sent" || phase === "landed"} onClick={seal}>
          {phase === "preparing" ? "Preparing…" : phase === "wallet" ? "Approve in your wallet…" : phase === "sent" ? "Waiting for the chain…" : phase === "landed" ? "Sealed" : "Seal mine"}
        </button>
        <div aria-live="polite" style={{ marginTop: 12 }}>
          {err && <p className="sm-err" role="alert">{err}</p>}
          {phase === "sent" && explorer && <p>Sent. <a href={explorer} target="_blank" rel="noopener">Open the transaction</a> while it confirms.</p>}
          {phase === "landed" && explorer && <p><b>Sealed on {cluster}.</b> <a href={explorer} target="_blank" rel="noopener">Your transaction</a> · <a href="/ledger">find it on the ledger</a>. It is scored after the bell, by the same yardstick as the desk&apos;s call.</p>}
        </div>
      </fieldset>
    </div>
  );
}

export default function SealMine({ cluster }: { cluster: "mainnet" | "devnet" }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return <p className="caption" role="status">Looking for your wallet…</p>;
  return <WalletProvider wallets={[]} autoConnect={false}><Inner cluster={cluster} /></WalletProvider>;
}
