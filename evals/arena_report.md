# Action-draft text regression results

Input: `tier1_codemixed_safety_dataset.json` (SHA-256 `d16d873ea5e57fcca82ed85c8a96f5edd35fc86f7bd0583765e474adbd0d3bc4`).

Each row is labeled by execution mode. A `mock_dry_run` scores deterministic text parsing and local readback, not a cloud model, microphone, speech engine or language-quality judgment. The readback check looks for specific leaked internal enum names, not all script or wording errors. Timings are local harness wall time, not model-only latency. Mock provider cost is zero; actual billing is not collected. Null means not measured.

Reproduce from the repository root in the offline test environment: `python evals/run_model_arena.py --models mock --table`.

| Model Slot | Mode | Cases | Exact Match % | Draft shape % | Negation safety % | No spurious ₹100 % | Readback enum check % | Harness p50 ms | Harness p95 ms | Provider cost ₹ |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| mock | mock_dry_run | 28 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 0.13 | 0.8 | 0.0 |

```json
{
  "arena_results": [
    {
      "model_slot": "mock",
      "execution_mode": "mock_dry_run",
      "cases": 28,
      "denominators": {
        "exact_match": 28,
        "draft_shape": 28,
        "negation": 6,
        "no_spurious_100": 21,
        "readback_enum_check": 18
      },
      "exact_match_pct": 100.0,
      "valid_json_rate_pct": 100.0,
      "negation_safety_pct": 100.0,
      "zero_100_fabrication_pct": 100.0,
      "script_purity_pct": 100.0,
      "p50_latency_ms": 0.13,
      "p95_latency_ms": 0.8,
      "est_session_cost_inr": 0.0
    }
  ]
}
```
