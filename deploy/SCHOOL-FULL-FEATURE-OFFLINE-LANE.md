# Reviewed additive school features: offline lane

This is a **separate, deliberately offline** preflight and migration-rehearsal lane. It is not a replacement for live staging deployment. The existing rootless Podman updater is byte-for-byte unchanged and retains every destructive-operation, owner, clean-reset, prior-schema and publication guard. Do not feed this lane the live database or bypass its refusal. There is no `--deploy` command.

## Dry run

```
node deploy/school-full-feature-lane.cjs --dry-run /path/to/reviewed-full-term-predecessor
```

Predecessor SQL must match the exact 25 SQL-file digest set from reviewed full-term commit `ea749bd007acffa096dd53ceadd65cf71933b138`. The candidate accepts only these three additional files, with their exact SHA-256:

* `school-calendar.sql` — `02cb628011202410c816f90c4e08678f8cead4de22c58790c44dcfe596284376`
* `administration-requests.sql` — `5dec8123633f26965d9c49b764b5128b0ff5a48665f98445e2c84bba8fa28142`
* `portfolio-evidence-choices.sql` — `881797be2bb710506d71e477bf63fa1b962209659aaaf50be18609e88483558c`

The authority operational marker was regenerated only with the existing updater's ordered 37-file procedure: `sha256sum "${authority_operational_files[@]}" | sha256sum`. The resulting exact digest is `db1deaf5446254701e4e1ee07c54d0b3fe8efd12e060a75377b14643aab481ea`; the verifier checks the ordered manifest and the exact reviewed digest, not just the existence of a marker. An additional or changed SQL file, changed predecessor digest, stale marker, changed authority file, partial schema, or nonreviewed table set fails closed.

## Disposable PostgreSQL rehearsal

The library's `rehearse` function exists only for an independent test harness. It accepts exactly loopback DSNs to `hani_acceptance` (unmodified fixture source) and `hani_feature_lane_verify` (initially empty restore target), both explicitly tagged with a unique disposable fixture marker. Migration role must be `hani_migration_owner`; separate runtime must be `hani` and not own either database or have superuser/role-creation/database-creation authority. The same cluster and explicit confirmation `REHEARSE_DISPOSABLE_LOOPBACK_ONLY` are required. The source must contain only synthetic acceptance school accounts, and all 51 table names must match the reviewed list. No source writes, DROP, TRUNCATE, restore-in-place, remote connection or deployment commands are performed.

The lane creates a private-format `pg_dump`, verifies it restores into the separate empty target, compares all legacy row counts + deterministic SHA-256s, and applies each new file with its precise runtime role grants in a separate migration-owner transaction. It verifies exact table sets **51 → 55 → 56 → 58**, re-applies each additive transaction idempotently, validates strict private readiness with feature flags off and on, and rechecks the unchanged source. It deletes only its own temporary fixture dump. Missing/partial/excessive grants fail startup in the repaired application. The emitted plan lists initial flags empty and the three explicit reviewed feature flags:

* `HANI_SCHOOL_CALENDAR=ENABLE_REVIEWED_SCHOOL_CALENDAR_V1`
* `HANI_ADMINISTRATION_REQUESTS=ENABLE_REVIEWED_ADMINISTRATION_REQUESTS_V1`
* `HANI_PORTFOLIO_EVIDENCE_SELECTION=ENABLE_REVIEWED_PORTFOLIO_EVIDENCE_SELECTION_V1`

Those are subsequent **operator-controlled** settings, not automatic enablement. No changes to prior flags.

## What remains before a real deployment

The stock updater has not been wired to this lane and remains intentionally blocking new SQL files. A reviewed rootless Podman deployment environment must prove the coordinated integration of these exact digest allowlist entries, the pre/post migration phase checks, private grants, backup and restoration against the actual staging backup, initial flags off, authorized later activation, rollback compatibility, and Windows/browser roles. Never manually rewrite its state markers or weaken the core-schema comparison. An active calendar decision cannot be rolled back by hiding the authoring UI; the reviewed calendar data must remain authoritative. The independent restore performed here concerns synthetic test databases only, not actual hosting data. A real host rollout awaits the owner-approved access path, independent recovery/security verification and a reviewed host updater integration.
