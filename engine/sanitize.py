#!/usr/bin/env python3
"""去識別化：把筆記中的敏感詞換成代號後，才交給 AI 讀取。

用法：
    python engine/sanitize.py                # 依 config.yaml：notes_dir → masked_dir
    python engine/sanitize.py --src demo/smart-planter/notes --dst build/masked_notes --map my.yaml

對照表 (sanitize.yaml) 格式：
    terms:
      真實名稱A: 代號A
      真實名稱B: 代號B
    patterns:            # 選填：正規表示式，命中的內容一律換成指定文字
      - {regex: '[\\w.+-]+@[\\w-]+\\.[\\w.]+', replace: '<EMAIL>'}

產生簡報時，generate_report.py 會在本機把代號還原成真實名稱。
"""
import argparse
import re
import shutil
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
TEXT_EXT = {".md", ".markdown", ".txt", ".csv", ".yaml", ".yml"}


def main():
    cfg = yaml.safe_load((ROOT / "config.yaml").read_text(encoding="utf-8"))["paths"]
    ap = argparse.ArgumentParser(description="把筆記去識別化後輸出到另一個資料夾")
    ap.add_argument("--src", default=str(ROOT / cfg["notes_dir"]))
    ap.add_argument("--dst", default=str(ROOT / cfg["masked_dir"]))
    ap.add_argument("--map", default=str(ROOT / cfg["sanitize_map"]))
    args = ap.parse_args()
    src, dst, map_path = Path(args.src), Path(args.dst), Path(args.map)
    if not src.is_dir():
        sys.exit(f"✘ 找不到筆記資料夾：{src}")
    rules = yaml.safe_load(map_path.read_text(encoding="utf-8")) if map_path.exists() else {}
    terms = (rules or {}).get("terms") or {}
    patterns = [(re.compile(p["regex"]), p["replace"]) for p in (rules or {}).get("patterns") or []]
    if not map_path.exists():
        print(f"⚠ 找不到對照表 {map_path}，筆記將原樣複製（未去識別化）。")
    if dst.resolve() == src.resolve() or dst.resolve() in src.resolve().parents:
        sys.exit("✘ 輸出資料夾不可與筆記資料夾相同或是其上層，以免覆蓋原始筆記。")
    if dst.exists():
        shutil.rmtree(dst)
    hits = 0
    for f in sorted(src.rglob("*")):
        if not f.is_file() or f.name.startswith("."):
            continue
        out = dst / f.relative_to(src)
        out.parent.mkdir(parents=True, exist_ok=True)
        if f.suffix.lower() not in TEXT_EXT:
            shutil.copy2(f, out)
            continue
        text = f.read_text(encoding="utf-8")
        for real in sorted(terms, key=len, reverse=True):  # 長詞優先，避免部分取代
            hits += text.count(real)
            text = text.replace(real, terms[real])
        for rx, rep in patterns:
            text, n = rx.subn(rep, text)
            hits += n
        out.write_text(text, encoding="utf-8")
    print(f"✔ 已輸出去識別化筆記到 {dst}（共取代 {hits} 處）")


if __name__ == "__main__":
    main()
