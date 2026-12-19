# Native V5 counter rehearsal candidate

Candidate based on the existing shared Native V5 canonical absence path and the verified owner counter preview. It only adds owner counter detail UI/tests and aligns the protected snapshot test's visible conflict notice with the existing application text, preserving the draft and no-overwrite checks.

The integrated preview ae623fa passed application suites, but staging correctly refused its account-schema additions (50551272551). This candidate deliberately excludes all account recovery and username changes, their migrations and related code. It does not change the rehearsal safeguards, rollout guards, or database schema, and is not a deployment or acceptance confirmation. Account changes remain separately tested for local-only synthetic preview.
