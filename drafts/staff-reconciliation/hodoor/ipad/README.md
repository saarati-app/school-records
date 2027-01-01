# iPad local decoder review prototype (synthetic-only)
Baseline: V5.92 d085a83b2825257776001066455a0a891f1e84cc.
This folder is deliberately isolated from the production runtime. No real identities, network, registry persistence, or server submission.
Run from this folder: npm ci --ignore-scripts; mkdir -p fixture; python ../tests/pair-fixture.py fixture make; node test.cjs.
The parser uses browser primitives and Node DOM for the isolated regression. Real WebKit/iPad execution, Excel native numeric-date handling, parity for multi-day permissions, verified encrypted shared registry, official export workflow, and existing coded envelope integration remain unverified. Do not deploy or connect production data.
