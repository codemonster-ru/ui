# CodeMonster UI 2.0 readiness

This is the historical handoff for the internal `2.0.0` candidate prepared in
[PR #29](https://github.com/codemonster-ru/ui/pull/29). The preparation was integrated into
`main`. The [reference integration record](../verification/reference-integration.md) covers the
combined product.

**Status at handoff: BLOCKED.** Native VoiceOver and Windows NVDA acceptance, Trusted
Publishing verification, and the first npm publication of Icons and Layouts were pending.
See the [quality gates](QUALITY_GATES.md) for the evidence available at handoff.

Icons and Layouts subsequently appeared in the npm registry. Registry availability provides no
native assistive technology or Trusted Publishing verdict for any candidate. Apply the
[release checklist](../release-checklist.md) and record the results on the exact candidate
before an authorized publication.

## Restart

For a current release, start with the [release checklist](../release-checklist.md).

For the original internal candidate, the restart procedure was as follows.

Start from a clean checkout of the release commit on `main`. Record its SHA (`git rev-parse HEAD`)
and the matching [GitHub Actions result on `main`](https://github.com/codemonster-ru/ui/actions/workflows/ci.yml?query=branch%3Amain).
Continue the first eligible [task](TASK_QUEUE.md). Run the native reader script on both
production adapters and record speech, focus and platform versions. Follow the
[release checklist](../release-checklist.md) after the release is accepted and the owner
authorizes publication.

## Original PR #29 handoff

At intake, `main` was at `857c0e396077a7703a6b0b28c7c731fdb7f7befb`. The preparation branch used
the approved showcase integration from [PR #27](https://github.com/codemonster-ru/ui/pull/27).
Its last product change before the handoff was `2da9ff4e5100da24d80a9c9080ea5245bd1d249e`.

The original status, index digest, changed-file hashes, npm and CI results, browser logs and
artifact checksums are recorded under `artifacts/release-2.0.0-20261119` in the original checkout.
Match logs and tarballs to the exact SHA recorded in the evidence.
