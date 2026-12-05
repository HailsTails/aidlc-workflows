# Rin plugin golden

What the frozen fork pin produces for `plugins/rin`, on all seven hosts, in both `dist/plugins/rin/<host>/` and `dist-release/plugins/rin/<host>/`. One SHA-256 per file, grouped by host.

Bucket A lands `plugins/rin` on `rebuild/foundation`. It is done when this tree's own output matches these files byte for byte:

```sh
bun scripts/package.ts
bun scripts/parity/rin-plugin-golden.ts --check
```

Until bucket A lands, `--check` reports every recorded file as removed. That is expected, and the check is not wired into CI for that reason.

## Provenance

- Producer: `HailsTails/aidlc-workflows` fork `main` at `ea257c8849b82389169796f14e78a427c72d3929`, the commit Rin's consumer pin is frozen at until phase 2 (Rin PR #1097).
- Built from a clean checkout of that commit: `bun install --frozen-lockfile`, then `bun scripts/package-release.ts` (which runs `scripts/package.ts` and its `--check` determinism guard).
- Recorded with `bun scripts/parity/rin-plugin-golden.ts --record --from <that checkout>`.

Re-record only when the frozen pin itself moves. A difference in bucket A's output is a defect to fix in the source, not a reason to re-record.
