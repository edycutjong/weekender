# verify_offline run — 2026-12-12

```
PASS  RULE.md sha256 = data/backtest.json ruleHash — 7c8c05db6e059ee1
PASS  RULE.md sha256 = docs/receipts/rule-freeze.json
PASS  fixture sha256 = data/backtest.json fixture.sha256 — 4592007b34c3a75f
PASS  backtest recomputed from the fixture = data/backtest.json (7865 numbers compared)
PASS    κ = 0.05723700635
PASS    κ lo = -0.6733910608
PASS    κ hi = 1.129525729
PASS    κ_rest = -0.01124995604
PASS    deployed MAE = 166.6277
PASS    B0 MAE = 164.298831
PASS    B1 MAE = 175.9886545
PASS    B2 MAE = 164.6162943
PASS    abstain rate = 0.8333333333
PASS    non-abstained = 49
PASS    hit rate = 0.5510204082
PASS  data/kappa-inputs.csv = recomputed rows (byte for byte) — 294 rows
PASS  CSV header is the published column list
PASS  κ refitted from the CSV alone (WLS, weights 1/σ_k²) = headline κ — 0.057237 vs 0.05723700635
PASS  κ_rest refitted from the CSV alone = headline κ_rest — -0.011250 vs -0.01124995604
PASS  devnet wd1rec record memo: rule hash = RULE.md
PASS  devnet wd1rec record memo: backtest sha256 = data/backtest.json (this exact file was on chain at that block time) — 5f14d414f60ac938
info  devnet 2026-W50-REHEARSAL: K4 memo-size test (call-shaped, not a block), skipped
PASS  devnet 2026-W49: sha256(call.json) = memo sha256 — dd23e015a97fed7c
PASS  devnet 2026-W49: memoBody(call.json) = memo call field — SPYx:NC,QQQx:NC,NVDAx:NC,TSLAx:NC,AAPLx:NC,CRCLx:NC
PASS  devnet 2026-W49: sha256(inputs snapshot) = call.inputsSha256
PASS  devnet 2026-W49: the rule re-run on the snapshot reproduces call.json byte for byte
PASS  devnet 2026-W49: the backtest's call = the sealed call (same rule, same data) — SPYx:NC,QQQx:NC,NVDAx:NC,TSLAx:NC,AAPLx:NC,CRCLx:NC
PASS  devnet 2026-W49: backtest model values = sealed call model values (at the sealed 0.1-bps precision)
PASS  at least one recorded desk call memo verified (data/chain/) — 1 verified

PASS verify_offline: 28 passed, 0 failed, 19.8 s, no network
```
