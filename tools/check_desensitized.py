#!/usr/bin/env python3
"""上架前的去敏化檢查：掃描整個商品資料夾（含 .pptx 內文），確認沒有出現禁用詞。

用法：
    python tools/check_desensitized.py

禁用詞清單放在 tools/forbidden_terms.txt（一行一個，此檔已列入 .gitignore，只存在你的個人電腦）。
請把「任職單位名稱、產品線、專案代號、內部系統名稱、同事姓名」等填進去。
"""
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".git", "workspace", "build", "output", "__pycache__"}
TERMS_FILE = Path(__file__).with_name("forbidden_terms.txt")


def texts(path: Path):
    if path.suffix.lower() in {".pptx", ".docx", ".xlsx", ".zip"}:
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                if name.endswith((".xml", ".rels")):
                    yield name, z.read(name).decode("utf-8", "ignore")
    else:
        try:
            yield "", path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            return


def main():
    if not TERMS_FILE.exists():
        sys.exit(f"✘ 請先建立 {TERMS_FILE.name}（可複製 forbidden_terms.example.txt 再修改）。")
    terms = [t.strip() for t in TERMS_FILE.read_text(encoding="utf-8").splitlines()
             if t.strip() and not t.startswith("#")]
    found = 0
    for f in sorted(ROOT.rglob("*")):
        if not f.is_file() or SKIP_DIRS & set(f.relative_to(ROOT).parts) or f == TERMS_FILE:
            continue
        for inner, text in texts(f):
            low = text.lower()
            for term in terms:
                if term.lower() in low:
                    found += 1
                    print(f"✘ {f.relative_to(ROOT)}{' › ' + inner if inner else ''}：出現「{term}」")
    if found:
        sys.exit(f"\n共 {found} 處命中禁用詞，請修正後再打包。")
    print(f"✔ 已檢查 {len(terms)} 個禁用詞，沒有命中。")


if __name__ == "__main__":
    main()
