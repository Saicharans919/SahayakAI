"""Build an *unsigned* synthetic fixture APK from locally supplied Android tools.

No package downloads, devices, passwords, keystores or signing. Input paths are
explicit; all outputs are written under a new android/out/build-* folder.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

BASE = Path(__file__).resolve().parent
REPO = BASE.parent
CANONICAL = REPO / "contracts" / "blueprint-v3" / "fixtures" / "home_idli.v1.json"
PUBLIC = BASE / "src" / "main" / "web"
ASSETS = {"index.html", "journey.css", "journey.js"}
API = 35


def binary(folder: Path, name: str) -> Path:
    for suffix in ("", ".exe", ".bat", ".cmd"):
        p = folder / (name + suffix)
        if p.is_file():
            return p
    raise FileNotFoundError(f"Missing local tool: {folder / name}")


def run(*args: str | Path) -> None:
    subprocess.run([str(x) for x in args], check=True)


def check_assets() -> None:
    if PUBLIC.is_symlink() or set(x.name for x in PUBLIC.iterdir()) != ASSETS:
        raise ValueError("Only the three reviewed public assets may be packaged")
    for p in [CANONICAL, *(PUBLIC / name for name in ASSETS)]:
        if not p.is_file() or p.is_symlink() or REPO not in p.resolve().parents:
            raise ValueError(f"Missing or linked public asset: {p.name}")
    if not isinstance(json.loads(CANONICAL.read_text(encoding="utf-8-sig")), dict):
        raise ValueError("The shared journey fixture must be a JSON object")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jdk", required=True, type=Path, help="JDK 17 home (javac + jar)")
    parser.add_argument("--sdk", required=True, type=Path, help="Android SDK root with platforms/android-35")
    parser.add_argument("--build-tools", default="35.0.0", help="Already-installed SDK Build Tools version")
    args = parser.parse_args()
    if not all(p.isdigit() for p in args.build_tools.split(".")):
        parser.error("Use a numeric installed Build Tools version, e.g. 35.0.0")
    try:
        javac, jar = (binary(args.jdk.resolve() / "bin", x) for x in ("javac", "jar"))
        tools = args.sdk.resolve() / "build-tools" / args.build_tools
        aapt2, d8, align = (binary(tools, x) for x in ("aapt2", "d8", "zipalign"))
        platform = args.sdk.resolve() / "platforms" / f"android-{API}" / "android.jar"
        if not platform.is_file():
            raise FileNotFoundError(f"Missing platform android-{API}")
        check_assets()
    except (OSError, ValueError) as exc:
        parser.exit(2, f"Not built: {exc}\n")

    # d8.bat invokes Java; confine this setting to this build process.
    os.environ["JAVA_HOME"] = str(args.jdk.resolve())
    out = BASE / "out"
    if out.is_symlink() or out.resolve().parent != BASE:
        raise ValueError("Refusing linked build destination")
    out.mkdir(exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="build-", dir=out))
    classes, dex, assets = (work / d for d in ("classes", "dex", "assets"))
    for folder in (classes, dex, assets):
        folder.mkdir()
    for name in sorted(ASSETS):
        shutil.copyfile(PUBLIC / name, assets / name)
    shutil.copyfile(CANONICAL, assets / CANONICAL.name)
    # The protected native lesson never opens or receives the adult scenario.
    lesson = json.loads(CANONICAL.read_text(encoding="utf-8-sig"))["child_learning"]
    projection = {"question": {lang: lesson["question"][lang] for lang in ("te", "hi", "en")},
                  "answer_cash_paise": lesson["answer_cash_paise"],
                  "remaining_units": lesson["remaining_units"]}
    (assets / "lesson.v1.json").write_text(json.dumps(projection, ensure_ascii=False), encoding="utf-8")
    source = BASE / "src" / "main" / "java" / "in" / "sahayakai" / "localfixture" / "FixtureActivity.java"
    manifest = BASE / "src" / "main" / "AndroidManifest.xml"
    run(javac, "-encoding", "UTF-8", "-source", "8", "-target", "8", "-bootclasspath", platform,
        "-d", classes, source)
    classes_jar = work / "classes.jar"
    run(jar, "cf", classes_jar, "-C", classes, ".")
    run(d8, "--release", "--lib", platform, "--min-api", "26", "--output", dex, classes_jar)
    unsigned = work / "package.unaligned.apk"
    run(aapt2, "link", "-I", platform, "--manifest", manifest, "-A", assets, "-o", unsigned)
    with zipfile.ZipFile(unsigned, "a") as pkg:
        pkg.write(dex / "classes.dex", "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
    candidate = work / "sahayakai-fixture-unsigned.apk"
    run(align, "-f", "4", unsigned, candidate)
    run(align, "-c", "4", candidate)
    with zipfile.ZipFile(candidate) as pkg:
        if pkg.read("assets/" + CANONICAL.name) != CANONICAL.read_bytes():
            raise ValueError("Packaged journey fixture differs from its shared source")
    print(f"Unsigned (not installable until separately signed): {candidate}")
    print("SHA-256:", hashlib.sha256(candidate.read_bytes()).hexdigest())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
