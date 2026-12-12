import type { Metadata } from "next";
import { ledger } from "../../web/ledger";
import { DESK } from "../../web/data";

export const metadata: Metadata = { title: "Ledger — every desk memo, read from the chain", description: "Every memo the desk wrote on Solana mainnet and devnet, read live from the chain." };
export const revalidate = 30;

const KIND: Record<string, string> = { call: "Call", rule: "Rule freeze", record: "Record", outside: "Outside call", malformed: "Other" };

export default async function LedgerPage() {
  const { rows, errors } = await ledger();
  return (
    <>
      <section className="hero" style={{ paddingBottom: 0 }}>
        <p className="eyebrow">getSignaturesForAddress · desk mainnet {DESK.mainnet.slice(0, 4)}…{DESK.mainnet.slice(-4)} · devnet {DESK.devnet.slice(0, 4)}…{DESK.devnet.slice(-4)}</p>
        <h1 style={{ fontSize: "clamp(40px, 5vw, 64px)" }}>The ledger</h1>
        <p className="hero-sub">Every memo the desk has written, read from the chain on each visit (cached 30 s). Nothing here is a file we could edit: the memo is the record, the timestamp is the block&apos;s.</p>
      </section>
      {errors.length > 0 && <div className="strip" style={{ marginTop: 18 }}><b>RPC</b><span>{errors.join(" · ")} — rows from that cluster are missing; the explorer links on the front page still work.</span></div>}
      <section className="sheet">
        <div className="sheet-h"><h2>{rows.length} memos</h2><span className="note">mainnet first by time; devnet rows are rehearsals and receipts</span></div>
        <div className="tscroll">
          <table className="t">
            <thead><tr><th>When (UTC)</th><th>Cluster</th><th>Signer</th><th>Kind</th><th>Block</th><th>Timing</th><th>Score</th><th>Memo</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.signature + r.memo}>
                <td className="data"><a href={r.explorer} target="_blank" rel="noopener">{r.blockTimeUtc.replace("T", " ").replace("Z", "")}</a></td>
                <td>{r.cluster === "mainnet" ? <b>mainnet</b> : "devnet"}</td>
                <td className="data">{r.signer ? `${r.signer.slice(0, 4)}…${r.signer.slice(-4)}` : "—"}{r.signerIsDesk ? " (desk)" : ""}</td>
                <td>{KIND[r.kind] ?? r.kind}</td><td className="data">{r.blockId ?? "—"}</td>
                <td>{r.timing ?? "—"}</td><td>{r.score ?? "—"}</td>
                <td className="data" style={{ textAlign: "left" }} title={r.memo}>{r.memo.length > 34 ? `${r.memo.slice(0, 22)}…${r.memo.slice(-8)}` : r.memo}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {rows.every((r) => r.cluster !== "mainnet") && <p className="caption">No mainnet memo yet: the first one is the live call for the coming weekend, sealed after Sunday&apos;s 22:00 UTC anchor.</p>}
      </section>
    </>
  );
}
