# Dot infrastructure checkpoint
- Muhammad assigned Dot only infrastructure at 08:30 Riyadh, 20 December 2026. ChatGPT owns visible school records, portals and usability; latest attendance UI checkpoint remains on `hani-v5-dot-attendance-records` for its handoff. No shared or hosting edits from this branch.
- Task ledger server proof: the task's application commit must match its actual successful test; the deployment/external run IDs must independently match the exact accepted current release checkpoint. Mere green runs, missing proof, duplicate/swapped or unrelated runs cannot turn a task into a verified deployment. Existing UI and acceptance counters are unchanged.
- Status: implementation and local tests; run branch evidence and record separately. Not merged/deployed, no official school acceptance or school-record upload inferred.

Central signing notifications now mirror two existing authorization cases: a manager receives the current signature notice when explicitly delegated and loses it when canceled or when the sequence advances; appreciation approval is shown only to the issuing manager who signed it. School/active-account scope, direct teacher account/role matching and the existing central sequence remain in force. No external notification provider or visible interface changes.

- Notification badge excludes approved messages already marked seen by their recipient. The inbox still retains those messages, and undecided reviews and pending signatures continue to count. No UI, schema or external-delivery change.
