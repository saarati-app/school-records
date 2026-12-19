# Dot integrated synthetic preview

Base: e4041ea. Combine the standalone owner counters (57f44ec) and the validated local-only recovery/login-name workflows (115e74e). Update the stale text matcher in the V5 protected-snapshot regression to the current preservation notice; the assertion still requires disabled save, unchanged write count and unchanged local draft. Application behavior is not changed by that test correction.

No live deployment or real acceptance counters are claimed. The account recovery and login-name changes remain opt-in and restricted to local synthetic mode; authorizing them in hosted staging requires a separate hardening and migration gate. Run exact full browser, owner, permission, native V5, isolated authentication, and rootless rehearsal before considering any shared integration. Stable V5 remains untouched.
