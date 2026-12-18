# SahayakAI QA 2 Readiness & Policy Provenance Report

## 1. Environment & Adapter Configuration (Secrets Redacted)
- `APP_ENV`: `development`
- Active defaults: `asr=mock`, `llm=mock`, `tts=mock`, `vlm=mock`
- Optional key presence: Sarvam=`False`, Gemini=`False`, OpenAI=`True`, BHASHINI=`False`

## 2. Auditable Policy Corpus (`9` Rules, `9` Vector Chunks)
| Rule Code | Authority | Status | Effective From | Document ID | Source SHA-256 Prefix |
|---|---|---|---|---|---|
| `DPDP_ACT_RULES_2025` | Ministry of Electronics and Information Technology (MeitY) | `active` | 2025-11-13 | `MeitY-DPDP-Rules-2025-11-13` | `PENDING_QA2_...` |
| `FSSAI_REG_2026` | Food Safety and Standards Authority of India (FSSAI) | `active` | 2026-04-01 | `FoSCoS-KoB-Eligibility-2026-04` | `PENDING_QA2_...` |
| `GST_TRIAGE_CGST` | Central Board of Indirect Taxes and Customs (CBIC) | `active` | 2022-01-01 | `CGST-Act-2017-Sec9-5-Sec24` | `PENDING_QA2_...` |
| `PMEGP_KVIC_STATUS` | Khadi and Village Industries Commission (KVIC) / Ministry of MSME | `paused` | 2026-04-01 | `KVIC-PMEGP-2021-26-CYCLE-STATUS` | `PENDING_QA2_...` |
| `PMMY_MUDRA` | Department of Financial Services (DFS), Ministry of Finance / JanSamarth | `active` | 2024-10-24 | `DFS-PMMY-Tiers-2025` | `PENDING_QA2_...` |
| `PM_SVANIDHI_2020` | Ministry of Housing and Urban Affairs (MoHUA) | `active` | 2020-06-01 | `MoHUA-PMSVANidhi-Tranches-2025` | `PENDING_QA2_...` |
| `PM_VISHWAKARMA_2023` | Ministry of Micro, Small and Medium Enterprises (MoMSME) | `active` | 2023-09-17 | `MoMSME-PMV-Guidelines-2023-09` | `PENDING_QA2_...` |
| `SHOP_ESTABLISHMENT_TRIAGE` | State Labour Department / Municipal Portal | `active` | 2024-01-01 | `IN-STATE-SHOPS-EST-TRIAGE-2025` | `PENDING_QA2_...` |
| `UDYAM_MICRO_2025` | Ministry of Micro, Small and Medium Enterprises (MoMSME) | `active` | 2025-04-01 | `S.O. 1364(E)` | `PENDING_QA2_...` |

## 3. Verified Support Directory (`6` Entries)
| Category | Name | District | Verified By | Portal |
|---|---|---|---|---|
| `bank_bc` | JanSamarth / Public Sector Bank BC Micro-Credit Desk | Hyderabad, Telangana | `QA2_OFFICIAL_PORTAL_SEED` | https://www.jansamarth.in/ |
| `csc` | Digital Seva Common Service Centre (CSC) | Hyderabad, Telangana | `QA2_OFFICIAL_PORTAL_SEED` | https://locator.csccloud.in/ |
| `dic` | District Industries Centre (DIC) — MSME Helpdesk | Hyderabad, Telangana | `QA2_OFFICIAL_PORTAL_SEED` | https://udyamregistration.gov.in/ |
| `mentor` | WE-Hub / Local Food Micro-Enterprise Mentor Desk | Hyderabad, Telangana | `QA2_OFFICIAL_PORTAL_SEED` | https://wehub.telangana.gov.in/ |
| `mentor` | WE-Hub / Local Micro-Enterprise Mentor Desk | Hyderabad, Telangana | `QA2_OFFICIAL_PORTAL_SEED` | https://wehub.telangana.gov.in/ |
| `shg` | MEPMA / SERP Urban Women SHG Federation Desk | Hyderabad, Telangana | `QA2_OFFICIAL_PORTAL_SEED` | https://tmepma.cgg.gov.in/ |

## 4. Measured Operational Telemetry (`telemetry_events`)
- Recorded events: **6**
- Latency p50 / p95: **145.0 ms / 145.0 ms**
- Total LLM tokens: **0** · Total TTS chars: **0**
- Cumulative measured cost: **₹0.1500**

## 5. Remaining Human / Field QA 2 Sign-Off Checklist
- [ ] Record real speaker voice clips across 6 languages if calibrating cloud ASR.
- [ ] Confirm municipal desk telephone numbers for local support centers.
- [ ] Verify Android budget-phone airplane mode & shared-phone logout UX.
- [ ] Complete 3-5 user comparative study & record 3-minute demo video.
