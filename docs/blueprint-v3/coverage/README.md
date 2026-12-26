# Blueprint coverage

Run from the repository root. The report uses the Python standard library, prints JSON to stdout and writes nothing by default.

    python -B docs/blueprint-v3/coverage/report.py
    python -B -m unittest discover -s docs/blueprint-v3/coverage -p "test_*.py" -v

The original feature and team CSVs are the source for all 144 proposed IDs, owners, reviewers, dependencies, desired preset modes and safety constraints. The report keeps these facts separate:

- **Full implementation:** A switch stays "proposed" without a reviewed observation in this report. A narrow, evidenced fixture marks it "in progress", not a completed feature. "Not evidenced" can also mean another workstream has source or standalone test results that have not been mapped to this report.
- **Fixture evidence:** A small allowlist maps tested claims to the offline Chrome smoke record. The record must say that Chrome passed the relevant test and match the SHA-256 of the packaged web files. Missing, malformed, or stale evidence does not get credit. To refresh the actual browser record, the release lane reruns its own attestation before committing it. Report generation itself does not run Chrome.
- **Preset readiness:** The recorded observations concern only the offline web fixture. The report does not grant access or claim an authorized pilot, full OS, Android installation or production release. A sample postal candidate is not an official jurisdiction. The local text fallback is not a tested PDF.
- **Next gates:** Each family has a repository-root check that can be run with the listed dependencies plus the concrete next integration or verification step. Running a narrow check does not pass the family.

Use release/blueprint-v3/tested-web.json for recorded browser and viewport details, docs/blueprint-v3/ANDROID.md for Android host checks and the native gate, and the delivery board for independent review. Record user acceptance, consented field research, official policy evidence, signing and device tests separately if they happen. Update the evidence mapping only after reviewing what the underlying check actually asserts. The tests here use synthetic proof and do not test the UI.
