# V5.67 exact active synthetic app-only calendar and annual preview update (operator review)

This is a narrowly bounded **complete application replacement**, not an in-place patch, overlay, second application, new migration, or second activation. Its only eligible starting application is active V5.66 `3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62`; only eligible image source is exact candidate `dec688ead597acf499e8c9b58697d7fe7db8c2ba` tree `b668ebfaf892f15fa327351308c6d5d3c9586a5c`. The review commit that carries this script is **not** the runtime source. Fourteen exact changed paths are pinned to both parent and candidate Git blob hashes and candidate SHA-256. Ten are runtime files; four are tests. The exact intermediate parent is 20094588c0e880be11aff52214c415bf68a947f5 (tree cc32358577c9d0ffe2fa838c4018fe36544494df), and its sole parent is the published V5.66; both fixes are included in one full image.

The previous migration and activation lanes intentionally refuse this already active system. Never remove their guards, their markers, or their receipts. This lane uses the active rootless synthetic app, same pod and PostgreSQL service, same private settings and TLS security, exact existing 58-table schema, and separately verified original migration and activation receipts. All four active authoring flags remain enabled: second-term records, calendar, administration requests, portfolio evidence selection. Every existing environment value is preserved except the three release provenance keys, advancing 66→67. Only Podman's previously verified **two identical HOSTNAME entries** are allowed to normalize; no conflicting duplicate or duplicate app flag. Compare old/new runtime security settings and image configuration. Never print environment contents. The real preflight identified this Podman host's exact --cap-drop=ALL representation: eleven enumerated default capability removals rather than the literal ALL, with no additions, rootless read-only, non-privileged, no-new-privileges, unchanged restart policy. The host also returned null for both Podman inspect capability arrays, which is **not proof of zero capabilities**. Independently reading the actual running container PID 1 kernel status established exactly CapEff=0000000000000000, CapBnd=0000000000000000 and NoNewPrivs=1. Require all three fields once, with exact values, directly from /proc/1/status for the old running app and new running app (and after rollback), then compare original drop/add lists and all prior security fields. Null, absent, duplicate, malformed or nonzero status fails closed. This correction preserves (and independently verifies) the effective security restriction; it does not allow any additional capability.

## Source and execution

Obtain **two clean verified checkouts** using the existing authorized delivery method: the exact runtime candidate, and the exact review commit containing this operator lane (the latter is not deployed). The script is invoked by absolute path from the runtime candidate checkout. No credentials are supplied on command lines. The review lane will refuse any unclean candidate checkout, hidden path difference, unexpected image/table/term/account, existing candidate tag or journal, conflicting lock, changed SQL or inadequate privilege check.

Read-only preflight, under the existing rootless synthetic staging operator with its existing private context:

```sh
cd /path/to/exact-dec688ea-candidate
HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY \
  bash /path/to/exact-review/deploy/mrfqy-active-calendar-update.sh \
  dec688ead597acf499e8c9b58697d7fe7db8c2ba --check
```

The existing migration and activation confirmation variables must be unset. This validates the already active old image and runtime, exact candidate, synthetic scope, reviewed dates and readiness without building, stopping, or authoring an application.

Only after explicit current owner approval of this exact synthetic-only app replacement and a reconciled maintenance window with no concurrent user work:

```sh
cd /path/to/exact-dec688ea-candidate
HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY \
HANI_ACTIVE_CALENDAR_UPDATE_CONFIRM=UPDATE_EXACT_ACTIVE_SYNTHETIC_V567_APP_ONLY_V2 \
  bash /path/to/exact-review/deploy/mrfqy-active-calendar-update.sh \
  dec688ead597acf499e8c9b58697d7fe7db8c2ba --update
```

The update uses the unchanged reviewed Dockerfile.clean + existing TLS mount initialization, from an exact `git archive` build context. It is one clean fresh image, never a layer of corrections on the serving container or a duplicated UI. It does not refresh a local base tag; existing normal package-install build access/caches must work. Before cutover, verify image configuration, entire clean UI and server source file paths and content (except exactly the existing retired legacy files), changed files, all 28 unchanged SQL file digests, and private runtime role readiness. A build refusal leaves the healthy old app serving unchanged. The existing one-activation lock is reused and kept open in the operator process, never inherited by Podman/conmon.

The exact known reviewed terms are retained:
- First semester, revision 1: 2026-08-23 through 2027-01-06.
- Second semester, revision 2: 2027-01-17 through 2027-06-24.

All accounts and school/school_id scoped tables must be in the same synthetic tenant. Do not interpret a synthetic scope as permission for real data. Stop **only** the previous active app and freeze/compute exact all-58 table fingerprints (including any existing new-table records, including the cancelled demo draft), private schema/ACL fingerprint and both old receipt digests. Run the existing no-change legacy audit and recompare. Rename that stopped active app without deleting it, then start exactly one new app container with identical security configuration and release metadata changed only as above. Check health/readiness, release sha/number/generation, four public portal shells, authenticated route boundaries (anonymous 401), retirement boundaries (410), and the exact 58-table fingerprints and receipts again.

A mismatch is a blocker, not permission to change data. Before the candidate is accepted, unchanged-data failure returns the **old active** retained container and verifies release and environment; the failed image/container is retained stopped for private review. If any row, schema, term, receipt or recovery identity changed, do not guess, delete, restore, re-migrate, or restart an incompatible app. Stop the candidate, keep the retained old active rollback and private evidence for operator review. No data restore, migration, grant, database restart or table deletion is performed by this lane. A new separate private one-time update receipt is published only on success, along with the new release pointer; previous preparation/activation receipts and rollback containers remain immutable. An interrupted/ambiguous commit must be investigated before any retry.

The annual preview regression uses immutable original archive proof identities rather than varying transient rendered PDF metadata; actual rendered bytes are still verified, and genuine source, page or term changes still refuse stale previews. The fixture with 6 raw / 5 effective / 4 covered criteria proves one intentional sensitive-source exclusion without exposing its bytes; it does not identify any actual live sixth record.

The local tests exercise pure private preflight validation and simulated orchestration (read-only check, wrong term refusal, one full image replacement, failed start rollback, data mismatch stop). **Actual Podman is unavailable in the isolated development environment; no host-level deployment, readiness, or Windows acceptance is claimed here.** If host output differs from reviewed assumptions, stop and investigate without bypassing the preflight. Provider incident remediation remains outside this synthetic-only request.
