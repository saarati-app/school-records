# Local folder pairing rehearsal (TEST only)

Actual iPad Orion on 2027-01-02 could read synthetic page-created Blob links and decode/HMAC the two synthetic reports, but its extension download tracking was unavailable. The live, user-authenticated Hodoor queue had ten visible anchors without a direct href; passive DOM inspection found no visible same-origin Blob/download anchor during the normal download. The browser did download the existing report locally, with an observed unknown attendance filename and a suffixed permissions duplicate. No file content was inspected.

This new module is **not an extension, native file manager, or production importer**. It provides one pure verifier for a future explicitly authorized dedicated folder adapter. The user gives folder access once through iPadOS; no broad Downloads traversal, no private endpoint or browser-session access. The adapter must take a bounded pre-click folder snapshot and two stable post-click snapshots per exact verified queue item; capture creation time, modification time, size and exact file SHA-256 locally. Candidate contents must remain local. Never overwrite existing files or assume filenames attest provenance. An unknown filename is only provisional: it can pass when exactly one stable new candidate exists for the expected report click, and the canonical decoder subsequently proves both schemas and the selected dates. Queue keys and raw bytes never belong in a server URL. A sparse workbook cannot independently attest full coverage across all calendar days; the approved period selection and queue association must also be verified by the existing DOM stage controller.

The TEST gate accepts only `mode: TEST`. The test uses the existing synthetic fixture and canonical synthetic decoder. A real folder reader, job coordination, protected production registry, authorization, and coded receipt integration are not supplied here. No live deployment or Edge modifications. Real file import must not be enabled from this module by changing a string; it needs a reviewed approved production decoder and scope.

Run from this folder after existing fixture setup:
```
npm ci --ignore-scripts
mkdir -p fixture
python ../tests/pair-fixture.py fixture make
python numeric-fixture.py
node test.cjs
node shortcut-stage.test.cjs
node local-folder-selection.test.cjs
```
