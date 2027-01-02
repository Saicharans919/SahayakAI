"""Media-only assembly from a verified, exact injected-mock recording artifact."""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

src = Path(sys.argv[1]).resolve(strict=True)
dst = Path(sys.argv[2]).resolve()
assert not dst.exists()
dst.mkdir(mode=0o700)
assert sorted(p.name for p in src.iterdir()) == ["capture-manifest.json", "founder.webm", "operations.webm"]
manifest = json.loads((src / "capture-manifest.json").read_text())
for key, expected in (
    ("product_commit", os.environ["EXACT_PRODUCT"]),
    ("proof_commit", os.environ["EXACT_PROOF"]),
    ("recording_commit", os.environ["EXACT_SOURCE"]),
    ("recording_tree", os.environ["EXACT_RECORDING_TREE"]),
    ("actual_app", True),
    ("actual_database", "disposable PG16"),
    ("provider", "injected mock gateway only"),
    ("live_ai_claim", False),
    ("credential_frames", False),
    ("synthetic_records", True),
    ("real_money", False),
    ("login_omitted", True),
):
    assert manifest[key] == expected, key
proof = manifest["proof"]
assert proof["actualCanonicalHttp"] is True and proof["actualOwnerApp"] is True
assert proof["manualSharedCashReview"] is True and proof["upperBoundPaise"] == 200000
assert proof["commitmentsUnresolved"] is True and proof["sameCase"] is True
assert proof["realModelCalls"] == 0 and proof["browserRounds"] == 7
assert proof["ownerPlanVersions"] == 2 and proof["financialRecordsCreatedByTransition"] == 0
assert proof["explicitSyntheticOrderLinked"] is True and proof["sameCaseOperations"] is True
assert proof["ownerIsolation"] is True and proof["conditionalEgressBlocked"] is True

def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def command(args: list[str], *, capture: bool = False) -> str:
    # Never print raw OCR or file data to the job log.
    result = subprocess.run(args, check=True, stdout=subprocess.PIPE if capture else subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, timeout=90)
    return result.stdout if capture else ""

def probe(path: Path) -> dict:
    raw = json.loads(command(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)], capture=True))
    video = [x for x in raw["streams"] if x["codec_type"] == "video"]
    assert len(video) == 1 and len(raw["streams"]) == 1, "Unexpected stream (audio or additional track)"
    stream = video[0]
    assert stream["width"] >= 720 and stream["height"] >= 1200
    duration = float(raw["format"]["duration"])
    assert 8 < duration < 360
    assert 0 < path.stat().st_size < 100_000_000
    command(["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"])
    return {"file":path.name,"bytes":path.stat().st_size,"duration_seconds":round(duration,3),
            "width":stream["width"],"height":stream["height"],"codec":stream["codec_name"],"sha256":sha(path),
            "full_decode":"PASS","audio_tracks":0}

def encode(source: Path, target: Path) -> None:
    command(["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-xerror", "-i", str(source),
             "-map", "0:v:0", "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "21",
             "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-metadata", "title=SahayakAI actual synthetic owner walkthrough (injected mock AI)", str(target)])

def inspect(path: Path, meta: dict, duration: float) -> dict:
    # Sample actual encoded pixels, with separate footer OCR and full-frame
    # check for synthetic credential canaries. No raw frames are uploaded.
    marks=meta["timeline"]
    selected=sorted(set([0, len(marks)-1, *range(0,len(marks),max(1,len(marks)//7)), *[
        i for i,m in enumerate(marks) if any(x in m["label"] for x in ("₹5,000","₹3,000","₹2,000","Reopen","No payment"))
    ]]))
    footer_valid=0
    no_money_valid=0
    amounts={"5000":False,"3000":False,"2000":False}
    with tempfile.TemporaryDirectory(prefix="owner-media-ocr-") as tmp:
        for i in selected:
            when=max(.2,min(duration-.3,marks[i]["elapsed_ms"]/1000+.7))
            frame=Path(tmp)/f"frame-{i}.png"
            footer=Path(tmp)/f"footer-{i}.png"
            command(["ffmpeg","-nostdin","-v","error","-ss",f"{when:.3f}","-i",str(path),"-frames:v","1","-update","1",str(frame)])
            command(["ffmpeg","-nostdin","-v","error","-i",str(frame),"-vf","crop=iw:120:0:ih-120,scale=iw*2:ih*2","-frames:v","1","-update","1",str(footer)])
            caption=command(["tesseract",str(footer),"stdout","--psm","6"],capture=True).casefold()
            full=command(["tesseract",str(frame),"stdout","--psm","11"],capture=True).casefold()
            footer_valid+=int("mock" in caption and "actual app" in caption)
            no_money_valid+=int("no real money" in caption and "login omitted" in caption)
            compact=re.sub(r"[^0-9]","",full+" "+caption)
            assert "9800000001" not in compact and "9800000002" not in compact, "Credential canary detected"
            assert not ("password" in full and ("phone number" in full or "mobile number" in full)), "Unexpected credential form detected"
            for val in amounts:
                amounts[val] |= val in compact
    assert footer_valid >= max(1, len(selected)//2), "Mock label not readable across representative samples"
    assert no_money_valid >= max(1, len(selected)//2), "Synthetic/no-money label not readable across representative samples"
    return {"samples":len(selected),"mock_label_ocr_matches":footer_valid,"no_money_login_omitted_ocr_matches":no_money_valid,
            "credential_canary_matches":0,"cash_amount_pixel_ocr":amounts}

originals=[]; outputs=[]; pixels=[]
for item in manifest["files"]:
    source=src/item["filename"]
    assert source.name in ("founder.webm","operations.webm")
    assert source.stat().st_size==item["bytes"] and sha(source)==item["sha256"]
    assert item["seconds"]<180
    name="01-founder.mp4" if source.name=="founder.webm" else "02-business-operations.mp4"
    target=dst/name
    encode(source,target)
    details=probe(target)
    assert abs(details["duration_seconds"]-item["seconds"])<6, "Timing mismatch"
    originals.append({"filename":source.name,"sha256":item["sha256"],"bytes":item["bytes"],"timeline":item["timeline"],"elapsed_seconds":item["seconds"]})
    outputs.append(details)
    pixels.append({"file":name,**inspect(target,item,details["duration_seconds"])})
assert {x["file"] for x in outputs}=={"01-founder.mp4","02-business-operations.mp4"}
with tempfile.TemporaryDirectory(prefix="owner-media-join-") as tmp:
    concat=Path(tmp)/"concat.txt"
    concat.write_text("".join(f"file '{dst/name}'\n" for name in ("01-founder.mp4","02-business-operations.mp4")))
    combined=dst/"SahayakAI-connected-mock-walkthrough.mp4"
    command(["ffmpeg","-nostdin","-hide_banner","-v","error","-xerror","-f","concat","-safe","0","-i",str(concat),"-c","copy","-movflags","+faststart",str(combined)])
combined_details=probe(combined)
assert abs(combined_details["duration_seconds"]-sum(x["duration_seconds"] for x in outputs))<1.5
assert sum(x["bytes"] for x in outputs)+combined_details["bytes"]<100_000_000
receipt={"format":"connected-owner-media-verification-v1","product":manifest["product_commit"],
         "proof":manifest["proof_commit"],"recording":manifest["recording_commit"],"recording_tree":manifest["recording_tree"],
         "recording_run":int(os.environ["EXACT_RUN"]),"actual_app":True,"actual_db":"disposable PostgreSQL",
         "provider":"injected mock gateway, zero real calls","no_real_money":True,"credential_capture":"login/relogin omitted, source DOM guards passed and sampled OCR found no canaries",
         "audio":"silent guided captions","visual_review":"machine OCR/decode checks only; human visual review remains necessary",
         "source_manifest_sha256":sha(src/"capture-manifest.json"),"source_files":originals,
         "individual_mp4":outputs,"combined_mp4":combined_details,"sampled_pixel_checks":pixels,"actual_proof":proof}
(dst/"media-receipt.json").write_text(json.dumps(receipt,indent=2,ensure_ascii=False)+"\n")
# Return only non-sensitive summary in workflow logs.
print(json.dumps({"actual_mock_recording":True,"individual_mp4":outputs,"combined_mp4":combined_details,
                  "sampled_pixel_checks":pixels,"manifest_hash_verified":True},ensure_ascii=False))
