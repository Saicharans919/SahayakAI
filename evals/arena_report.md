# SahayakAI Model Arena Shootout Report

| Model Slot | Utterances | Number/Unit Match % | Valid JSON % | p50 ms | p95 ms | Est Cost ₹ |
|---|---:|---:|---:|---:|---:|---:|
| mock | 50 | 100.0% | 100.0% | 0.05 | 0.09 | ₹0.0 |
| sarvam:saaras-v4-codemix | 50 | 100.0% | 100.0% | 0.06 | 0.15 | ₹2.5 |
| gemini:gemini-3.8-flash | 50 | 100.0% | 100.0% | 0.05 | 0.07 | ₹2.5 |

```json
{
  "arena_results": [
    {
      "model_slot": "mock",
      "utterances": 50,
      "number_unit_exact_match_pct": 100.0,
      "valid_json_rate_pct": 100.0,
      "p50_latency_ms": 0.05,
      "p95_latency_ms": 0.09,
      "est_session_cost_inr": 0.0
    },
    {
      "model_slot": "sarvam:saaras-v4-codemix",
      "utterances": 50,
      "number_unit_exact_match_pct": 100.0,
      "valid_json_rate_pct": 100.0,
      "p50_latency_ms": 0.06,
      "p95_latency_ms": 0.15,
      "est_session_cost_inr": 2.5
    },
    {
      "model_slot": "gemini:gemini-3.8-flash",
      "utterances": 50,
      "number_unit_exact_match_pct": 100.0,
      "valid_json_rate_pct": 100.0,
      "p50_latency_ms": 0.05,
      "p95_latency_ms": 0.07,
      "est_session_cost_inr": 2.5
    }
  ]
}
```
