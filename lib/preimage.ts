// Before a seal is finalised (fresh send or a recovered pending), the files on disk must be the memo's pre-images.
// Pure: bytes in, reason out (null = all good). scripts/seal.ts refuses to finalise on any non-null reason and keeps the pending record.
import { parseMemo, sha256Hex } from "./canonical.ts";
import { readSnapshotGz } from "./snapshot.ts";

export interface PreimageInput {
  memo: string;            // the memo text read back from the transaction
  blockId: string;         // the block this run is sealing
  callSha: string;         // the call hash this run (or the pending record) committed to
  inputsSha: string;       // the input snapshot hash this run (or the pending record) committed to
  callBytes: Buffer | null;  // <base>call.json as on disk (null = missing)
  gzBytes: Buffer | null;    // <base>inputs.json.gz as on disk (null = missing)
  signer: string;          // the transaction's fee payer / signer
  expectedSigner: string;  // the desk key this run holds
}

export function preimageProblem(x: PreimageInput): string | null {
  const pm = parseMemo(x.memo);
  if (pm.kind !== "call") return "memo does not parse as a wd1 call";
  if (pm.blockId !== x.blockId) return `memo is for ${pm.blockId}, not ${x.blockId}`;
  if (pm.sha256 !== x.callSha) return "memo sha256 ≠ the call hash";
  if (!x.callBytes) return "call.json is missing";
  if (sha256Hex(x.callBytes) !== x.callSha) return "call.json is not the memo's pre-image";
  let inputsField: unknown;
  try { inputsField = JSON.parse(x.callBytes.toString("utf8")).inputsSha256; } catch { return "call.json does not parse"; }
  if (inputsField !== x.inputsSha) return "call.json's inputsSha256 is not the sealed input snapshot";
  if (!x.gzBytes) return "inputs.json.gz is missing";
  let gzSha: string;
  try { gzSha = readSnapshotGz(x.gzBytes).sha256; } catch { return "inputs.json.gz does not decompress"; }
  if (gzSha !== x.inputsSha) return "inputs.json.gz is not the sealed input snapshot";
  if (x.signer !== x.expectedSigner) return "signed by another key";
  return null;
}
