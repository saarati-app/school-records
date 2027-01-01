# Clean V5 code integrity (code-only candidate)

The clean image records a deterministic SHA-256 manifest of every directory, regular file and symlink in `/app`, including the application, assets and npm/OCR dependencies, with file modes, owners and symlink targets. Only the manifest itself and `/app/.hani-tls` (runtime certificate/key mounts, never read by the verifier) are excluded. The image's code tree is root-owned and not writable by the application account. The default Node entry point verifies the seal before `start.cjs` runs, logging `HANI_CODE_SEAL_OK=<digest>` or exiting 78 and logging `HANI_CODE_INTEGRITY_FAILED`. The existing entry point remains the same application and there are no schema or route changes.

Deployment still uses the existing unprivileged Podman runtime: `--read-only --tmpfs /tmp:rw,size=64m --cap-drop=ALL --security-opt=no-new-privileges`; the database stays separate and writable. Do not change those controls. CI checks the image's default startup guard, records the source commit, exact image ID and manifest SHA-256 separately, checks that `/app` is immutable while `/tmp` is writable, and negatively tests that a substituted code asset is rejected before application startup. It exercises the usual clean catalog and approved PostgreSQL fixtures with the same read-only runtime; the latter deliberately mount fixture-only files in `/app` using a test command rather than the default startup guard. No actual school data or network deployment is involved.

On a newly trusted build/release machine, independently record the source ref, **exact** built image ID and emitted seal SHA-256 in a protected release receipt outside the host. Run the verifier on that exact immutable image before deployment:

```sh
podman image inspect --format '{{.Id}}' "$APP_IMAGE"
podman run --rm --network none --read-only --tmpfs /tmp:rw,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges --entrypoint node "$APP_IMAGE" \
  /app/server-development/release-integrity.cjs verify /app "$EXPECTED_CODE_SEAL_SHA256"
```

Here `APP_IMAGE` should be the exact reviewed image ID, not a movable tag, and `EXPECTED_CODE_SEAL_SHA256` must come from the independent protected receipt. Optionally pass `-e HANI_EXPECTED_CODE_SEAL_SHA256` to the existing application launch, with the value set from that receipt; the default startup verifier checks the independent digest when provided, in addition to exact file comparison. Never recalculate the expected digest from a suspicious live host. A rebuild may yield a different exact image/manifest; verify and explicitly record each trusted build. For deeper independent verification, run the verifier from the reviewed source checkout against metadata-preserving extracted application bytes on the trusted machine. Keep the independent receipt inaccessible to the application and host credentials, and monitor startup failure logs. This does not by itself prove dependency provenance, protect the database from a root-level host attacker, or create an off-host alerting service.

**No release or actual attendance data may be sent to the currently compromised server.** A root-level compromise can modify the operating system, container engine, image, manifest/verifier, runtime logs or database. A code seal is defense-in-depth after the host is restored onto a trustworthy OS; it is not a substitute for incident response, a verified data-only restore, independent validation and credential rotation. Do not bypass the seal or declare the current host safe merely because its app seal matches.
