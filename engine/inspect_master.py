#!/usr/bin/env python3
"""列出 .pptx 母片內所有版面配置與佔位符，用來撰寫自己的 .map.yaml。

用法：
    python engine/inspect_master.py workspace/masters/my-company.pptx
    python engine/inspect_master.py workspace/masters/my-company.pptx --preview output/preview.pptx

--preview 會輸出一份「每個版面一頁、每個佔位符都標上 idx」的簡報，方便對照位置。
"""
import argparse
import sys

from pptx import Presentation
from pptx.util import Emu


def inch(v):
    return f"{Emu(v).inches:5.2f}" if v is not None else "  ?  "


def main():
    ap = argparse.ArgumentParser(description="檢視母片的版面配置與佔位符 idx")
    ap.add_argument("master")
    ap.add_argument("--preview", help="輸出標示 idx 的預覽簡報")
    args = ap.parse_args()
    prs = Presentation(args.master)
    print(f"投影片尺寸：{inch(prs.slide_width)} x {inch(prs.slide_height)} 吋\n")
    for layout in prs.slide_layouts:
        print(f"版面配置「{layout.name}」")
        for shp in layout.placeholders:
            f = shp.placeholder_format
            kind = str(f.type).split(" ")[0]
            print(f"   idx={f.idx:<3} {kind:<14} 左{inch(shp.left)} 上{inch(shp.top)} "
                  f"寬{inch(shp.width)} 高{inch(shp.height)}  {shp.name}")
        print()
    if args.preview:
        id_lst = prs.slides._sldIdLst
        for sld_id in list(id_lst):
            prs.part.drop_rel(sld_id.rId)
            id_lst.remove(sld_id)
        for layout in prs.slide_layouts:
            slide = prs.slides.add_slide(layout)
            for shp in slide.placeholders:
                if shp.has_text_frame:
                    shp.text_frame.text = f"idx={shp.placeholder_format.idx}｜{layout.name}"
        prs.save(args.preview)
        print(f"✔ 已輸出預覽：{args.preview}")


if __name__ == "__main__":
    sys.exit(main())
