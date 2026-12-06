#!/usr/bin/env python3
"""依方案打包成 ZIP：先跑去敏化檢查，通過才輸出到 dist/。

用法：
    python tools/package_release.py starter
    python tools/package_release.py pro
"""
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STARTER = ["templates", "prompts", "masters", "demo/smart-planter/notes", "demo/smart-planter/expected"]
STARTER_README = "docs/starter/README.md"  # 入門包專用說明，打包時放在最上層的 README.md
PRO = STARTER + ["README.md", "CLAUDE.md", ".claude", "config.yaml", "requirements.txt", "engine", "docs", "demo",
                 "workspace/sanitize.example.yaml", "workspace/notes/.gitkeep", "workspace/data/.gitkeep",
                 "workspace/masters/.gitkeep", ".gitignore"]
TIERS = {"starter": STARTER, "pro": PRO}


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in TIERS:
        sys.exit("用法：python tools/package_release.py [starter|pro]")
    tier = sys.argv[1]
    subprocess.run([sys.executable, str(ROOT / "tools/check_desensitized.py")], check=True)
    files = set()
    for entry in TIERS[tier]:
        p = ROOT / entry
        files |= {f for f in p.rglob("*") if f.is_file()} if p.is_dir() else {p}
    starter_dir = (ROOT / STARTER_README).parent
    files = sorted(f for f in files if "__pycache__" not in f.parts and starter_dir not in f.parents
                   and (tier == "pro" or not (f.name.endswith(".map.yaml") or f.parent.name == "notes"
                                              and f.name == "README.md" and "templates" in f.parts)))
    out = ROOT / "dist" / f"weeklydeck-{tier}.zip"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, Path(f"weeklydeck-{tier}") / f.relative_to(ROOT))
        if tier == "starter":
            z.write(ROOT / STARTER_README, f"weeklydeck-{tier}/README.md")
    print(f"✔ {out}（{len(files) + (tier == 'starter')} 個檔案）")


if __name__ == "__main__":
    main()
