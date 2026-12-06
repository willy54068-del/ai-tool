#!/usr/bin/env python3
"""從零產生 3 套通用示範母片（無任何 Logo、無品牌元素）。

用法：
    python engine/build_masters.py            # 輸出到 masters/

每套母片會同時輸出一份 <名稱>.map.yaml，描述「內容類型 → 版面配置 / 佔位符 idx」的對應，
generate_report.py 就是靠這份對應表把內容填進正確的位置。
"""
from __future__ import annotations

import re
from pathlib import Path

import yaml
from lxml import etree
from pptx import Presentation
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.util import Inches

NS = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
}
NSDECL = " ".join(f'xmlns:{k}="{v}"' for k, v in NS.items())
SLIDE_W, SLIDE_H = 13.333, 7.5  # 16:9，單位：英吋
EA_FONT = "Microsoft JhengHei"
LATIN_FONT = "Arial"


def emu(inches: float) -> int:
    return int(Inches(inches))


def color_xml(c: str) -> str:
    if re.fullmatch(r"[0-9A-Fa-f]{6}", c):
        return f'<a:srgbClr val="{c.upper()}"/>'
    return f'<a:schemeClr val="{c}"/>'


def xfrm(x, y, w, h) -> str:
    return (f'<a:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/>'
            f'<a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm>')


def ph(kind, idx, name, x, y, w, h, *, sz=None, color=None, bold=False, algn=None,
       anchor=None, fill=None, bullet=None, prompt="", inset=None):
    """產生一個佔位符 (placeholder) 的 XML。kind: title / subTitle / body / obj / sldNum"""
    attrs = "" if kind == "obj" else f' type="{kind}"'
    if kind != "title":
        attrs += f' idx="{idx}"'
    sp_pr = xfrm(x, y, w, h)
    if fill:
        sp_pr += f"<a:solidFill>{color_xml(fill)}</a:solidFill>"
    body_attr = f' anchor="{anchor}"' if anchor else ""
    if inset is not None:
        i = emu(inset)
        body_attr += f' lIns="{i}" rIns="{i}" tIns="{i // 2}" bIns="{i // 2}"'
    rpr = ""
    if sz:
        rpr += f' sz="{int(sz * 100)}"'
    if bold:
        rpr += ' b="1"'
    fill_xml = f"<a:solidFill>{color_xml(color)}</a:solidFill>" if color else ""
    ppr_attr = f' algn="{algn}"' if algn else ""
    if bullet is False:
        ppr_attr += ' marL="0" indent="0"'
    bu = "<a:buNone/>" if bullet is False else ""
    lst = ""
    if rpr or fill_xml or ppr_attr or bu:
        lst = f"<a:lvl1pPr{ppr_attr}>{bu}<a:defRPr{rpr}>{fill_xml}</a:defRPr></a:lvl1pPr>"
    if kind == "sldNum":
        para = ('<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">'
                '<a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld></a:p>')
    else:
        para = f'<a:p><a:r><a:rPr lang="zh-TW"/><a:t>{prompt}</a:t></a:r></a:p>'
    return (f'<p:sp {NSDECL}><p:nvSpPr><p:cNvPr id="0" name="{name}"/>'
            f'<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph{attrs}/></p:nvPr></p:nvSpPr>'
            f"<p:spPr>{sp_pr}</p:spPr>"
            f"<p:txBody><a:bodyPr{body_attr}><a:normAutofit/></a:bodyPr>"
            f"<a:lstStyle>{lst}</a:lstStyle>{para}</p:txBody></p:sp>")


def rect(name, x, y, w, h, fill):
    """純裝飾色塊（非佔位符）。"""
    return (f'<p:sp {NSDECL}><p:nvSpPr><p:cNvPr id="0" name="{name}"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr>'
            f'<p:spPr>{xfrm(x, y, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
            f"<a:solidFill>{color_xml(fill)}</a:solidFill><a:ln><a:noFill/></a:ln></p:spPr>"
            f'<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="zh-TW"/></a:p></p:txBody></p:sp>')


def label(name, x, y, w, h, text, *, sz=12, color="tx1", bold=False, fill=None, algn="l"):
    """固定文字標籤（非佔位符），例如欄位標題。"""
    fill_xml = f"<a:solidFill>{color_xml(fill)}</a:solidFill>" if fill else "<a:noFill/>"
    b = ' b="1"' if bold else ""
    return (f'<p:sp {NSDECL}><p:nvSpPr><p:cNvPr id="0" name="{name}"/><p:cNvSpPr txBox="1"/><p:nvPr userDrawn="1"/></p:nvSpPr>'
            f'<p:spPr>{xfrm(x, y, w, h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>{fill_xml}</p:spPr>'
            f'<p:txBody><a:bodyPr anchor="ctr" lIns="{emu(0.12)}"/><a:lstStyle/>'
            f'<a:p><a:pPr algn="{algn}"/><a:r><a:rPr lang="zh-TW" sz="{int(sz * 100)}"{b}>'
            f"<a:solidFill>{color_xml(color)}</a:solidFill></a:rPr><a:t>{text}</a:t></a:r></a:p></p:txBody></p:sp>")


def set_shapes(part_obj, shapes_xml: list[str]):
    """清空 spTree 內所有圖形後，依序放入新的圖形，並重新編號 id。"""
    tree = part_obj.shapes._spTree
    for child in list(tree):
        if etree.QName(child).localname in ("sp", "pic", "graphicFrame", "grpSp", "cxnSp"):
            tree.remove(child)
    for n, xml in enumerate(shapes_xml, start=2):
        el = etree.fromstring(xml)
        el.find(".//p:cNvPr", NS).set("id", str(n))
        tree.append(el)


def set_theme(master, name: str, colors: dict):
    theme = master.part.part_related_by(RT.THEME)
    xml = theme.blob.decode("utf-8")
    xml = re.sub(r'<a:theme([^>]*) name="[^"]*"', rf'<a:theme\1 name="{name}"', xml, count=1)
    for key, hexval in colors.items():
        xml = re.sub(rf"<a:{key}>.*?</a:{key}>",
                     f'<a:{key}><a:srgbClr val="{hexval}"/></a:{key}>', xml, count=1, flags=re.S)
    xml = xml.replace('<a:latin typeface="Calibri"/>', f'<a:latin typeface="{LATIN_FONT}"/>')
    xml = xml.replace('<a:ea typeface=""/>', f'<a:ea typeface="{EA_FONT}"/>')
    xml = re.sub(r'<a:font script="Hant" typeface="[^"]*"/>',
                 f'<a:font script="Hant" typeface="{EA_FONT}"/>', xml)
    theme._blob = xml.encode("utf-8")


def set_text_styles(master, title_pt, title_color, body_pts=(20, 16, 14), body_color="tx1"):
    tx = master._element.find("p:txStyles", NS)
    t = tx.find("p:titleStyle/a:lvl1pPr", NS)
    t.set("algn", "l")
    d = t.find("a:defRPr", NS)
    d.set("sz", str(title_pt * 100))
    d.set("b", "1")
    d.find("a:solidFill", NS).clear()
    d.find("a:solidFill", NS).append(etree.fromstring(f"<r {NSDECL}>{color_xml(title_color)}</r>")[0])
    body = tx.find("p:bodyStyle", NS)
    for i in range(1, 10):
        lvl = body.find(f"a:lvl{i}pPr", NS)
        if lvl is None:
            continue
        pt = body_pts[min(i - 1, len(body_pts) - 1)]
        d = lvl.find("a:defRPr", NS)
        d.set("sz", str(pt * 100))
        sf = d.find("a:solidFill", NS)
        sf.clear()
        sf.append(etree.fromstring(f"<r {NSDECL}>{color_xml(body_color)}</r>")[0])
        sp = lvl.find("a:spcBef", NS)
        sp.clear()
        etree.SubElement(sp, f"{{{NS['a']}}}spcPts").set("val", "600")


def set_background(master, hexval):
    csld = master._element.find("p:cSld", NS)
    old = csld.find("p:bg", NS)
    if old is not None:
        csld.remove(old)
    bg = etree.fromstring(
        f'<p:bg {NSDECL}><p:bgPr><a:solidFill><a:srgbClr val="{hexval}"/></a:solidFill>'
        f"<a:effectLst/></p:bgPr></p:bg>")
    csld.insert(0, bg)


def keep_layouts(prs, count: int):
    """只保留前 count 個版面配置，其餘移除。"""
    master = prs.slide_master
    id_lst = master._element.find("p:sldLayoutIdLst", NS)
    for lay_id in list(id_lst)[count:]:
        rid = lay_id.get(f"{{{NS['r']}}}id")
        master.part.drop_rel(rid)
        id_lst.remove(lay_id)


def build(spec: dict, out_dir: Path):
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(SLIDE_W), Inches(SLIDE_H)
    master = prs.slide_master
    set_theme(master, spec["theme_name"], spec["colors"])
    set_background(master, spec["background"])
    set_text_styles(master, spec["title_pt"], spec["title_color"])
    set_shapes(master, spec["master_shapes"])
    keep_layouts(prs, len(spec["layouts"]))
    for layout, lspec in zip(prs.slide_layouts, spec["layouts"]):
        layout.name = lspec["name"]
        layout._element.find("p:cSld", NS).set("name", lspec["name"])
        if lspec.get("hide_master_shapes"):
            layout._element.set("showMasterSp", "0")
        set_shapes(layout, lspec["shapes"])
    prs.core_properties.author = ""
    prs.core_properties.title = spec["theme_name"]
    prs.core_properties.last_modified_by = ""
    out = out_dir / f"{spec['file']}.pptx"
    prs.save(out)
    map_path = out_dir / f"{spec['file']}.map.yaml"
    header = (f"# {spec['label']} 的版面對應表（由 engine/build_masters.py 產生）\n"
              "# 內容類型 → 版面配置名稱 (layout) 與各欄位對應的佔位符 idx。\n"
              "# 換成自己的公司母片時，複製這份檔案並依 inspect_master.py 的輸出修改即可。\n")
    map_path.write_text(header + yaml.safe_dump(spec["map"], allow_unicode=True, sort_keys=False),
                        encoding="utf-8")
    print(f"✔ {out}  ({len(spec['layouts'])} 個版面)")


# ───────────────────────── 共用區塊 ─────────────────────────
M = 0.6  # 左右邊界
CW = SLIDE_W - 2 * M  # 內容寬
GAP = 0.3
HALF = (CW - GAP) / 2


def page_no(color="tx2"):
    return ph("sldNum", 12, "頁碼", SLIDE_W - M - 1.2, 6.95, 1.2, 0.35, sz=11, color=color, algn="r", anchor="ctr")


def std_title(y=0.35, h=0.85, w=CW):
    return ph("title", 0, "標題", M, y, w, h, anchor="ctr", prompt="頁面標題")


# ───────────────────────── 1. 技術研發進度版 ─────────────────────────
def tech_progress():
    top, bh = 1.45, 5.3
    content = lambda name="內容區": ph("obj", 1, name, M, top, CW, bh, prompt="內容")
    return {
        "file": "tech-progress", "label": "技術研發進度版", "theme_name": "Generic Tech Progress",
        "background": "FFFFFF", "title_pt": 28, "title_color": "tx2",
        "colors": {"dk2": "1F2A44", "lt2": "F1F5F9", "accent1": "0F766E", "accent2": "2563EB",
                   "accent3": "D97706", "accent4": "DC2626", "accent5": "16A34A", "accent6": "64748B"},
        "master_shapes": [
            rect("頂部色條", 0, 0, SLIDE_W, 0.12, "accent1"),
            rect("標題底線", M, 1.22, CW, 0.03, "lt2"),
            rect("頁尾線", M, 6.9, CW, 0.015, "accent6"),
            std_title(),
            ph("body", 1, "內文", M, top, CW, bh, prompt="內文"),
            page_no(),
        ],
        "layouts": [
            {"name": "封面", "hide_master_shapes": True, "shapes": [
                rect("封面底色", 0, 0, SLIDE_W, SLIDE_H, "tx2"),
                rect("封面色條", M, 3.05, 1.6, 0.08, "accent1"),
                ph("title", 0, "標題", M, 1.6, CW, 1.3, sz=40, color="FFFFFF", anchor="b", prompt="簡報標題"),
                ph("subTitle", 1, "副標題", M, 3.35, CW, 1.2, sz=20, color="CBD5E1", bullet=False,
                   prompt="週次 / 日期 / 報告人"),
            ]},
            {"name": "條列重點", "shapes": [std_title(), content("條列內容"), page_no()]},
            {"name": "表格頁", "shapes": [std_title(), content("表格區"), page_no()]},
            {"name": "雙欄對比", "shapes": [
                std_title(),
                ph("body", 13, "左欄標題", M, top, HALF, 0.5, sz=16, bold=True, color="FFFFFF",
                   fill="accent1", bullet=False, anchor="ctr", prompt="左欄標題"),
                ph("body", 14, "右欄標題", M + HALF + GAP, top, HALF, 0.5, sz=16, bold=True, color="FFFFFF",
                   fill="accent6", bullet=False, anchor="ctr", prompt="右欄標題"),
                ph("obj", 1, "左欄內容", M, top + 0.65, HALF, bh - 0.65, prompt="左欄內容"),
                ph("obj", 2, "右欄內容", M + HALF + GAP, top + 0.65, HALF, bh - 0.65, prompt="右欄內容"),
                page_no(),
            ]},
            {"name": "圖表並列", "shapes": [
                std_title(),
                ph("obj", 1, "圖表 1", M, top, HALF, bh - 0.6, prompt="圖表 1"),
                ph("obj", 2, "圖表 2", M + HALF + GAP, top, HALF, bh - 0.6, prompt="圖表 2"),
                ph("body", 13, "圖說 1", M, top + bh - 0.5, HALF, 0.5, sz=12, color="accent6", bullet=False,
                   algn="ctr", prompt="圖說 1"),
                ph("body", 14, "圖說 2", M + HALF + GAP, top + bh - 0.5, HALF, 0.5, sz=12, color="accent6",
                   bullet=False, algn="ctr", prompt="圖說 2"),
                page_no(),
            ]},
        ],
        "map": {
            "mode": "deck",
            "cover": {"layout": "封面", "title": 0, "subtitle": 1},
            "bullets": {"layout": "條列重點", "title": 0, "body": 1},
            "status": {"layout": "表格頁", "title": 0, "content": 1},
            "table": {"layout": "表格頁", "title": 0, "content": 1},
            "two_column": {"layout": "雙欄對比", "title": 0, "left_heading": 13, "left": 1,
                           "right_heading": 14, "right": 2},
            "charts": {"layout": "圖表並列", "title": 0, "slots": [1, 2], "captions": [13, 14]},
            "chart_single": {"layout": "表格頁", "title": 0, "content": 1},
        },
    }


# ───────────────────────── 2. 雙欄數據對比版 ─────────────────────────
def dual_column():
    top, bh = 1.55, 5.15
    bar = lambda: rect("標題色塊", 0, 0.4, 0.22, 0.8, "accent1")
    title = lambda: ph("title", 0, "標題", M, 0.4, CW, 0.8, anchor="ctr", prompt="頁面標題")
    card = lambda n, x: rect(f"卡片 {n}", x, top, HALF, bh, "FFFFFF")
    lx, rx, pad = M, M + HALF + GAP, 0.2
    return {
        "file": "dual-column-data", "label": "雙欄數據對比版", "theme_name": "Generic Dual Column",
        "background": "F3F4F6", "title_pt": 28, "title_color": "tx2",
        "colors": {"dk2": "111827", "lt2": "E5E7EB", "accent1": "1D4ED8", "accent2": "EA580C",
                   "accent3": "0D9488", "accent4": "DC2626", "accent5": "16A34A", "accent6": "6B7280"},
        "master_shapes": [bar(), title(), ph("body", 1, "內文", M, top, CW, bh, prompt="內文"), page_no("accent6")],
        "layouts": [
            {"name": "封面", "hide_master_shapes": True, "shapes": [
                rect("封面左色塊", 0, 0, 4.4, SLIDE_H, "accent1"),
                rect("封面強調線", 4.4, 0, 0.12, SLIDE_H, "accent2"),
                ph("title", 0, "標題", 5.1, 2.0, 7.6, 1.6, sz=36, anchor="b", prompt="簡報標題"),
                ph("subTitle", 1, "副標題", 5.1, 3.8, 7.6, 1.2, sz=18, color="accent6", bullet=False,
                   prompt="週次 / 日期 / 報告人"),
            ]},
            {"name": "單欄內容", "shapes": [
                bar(), title(), rect("卡片", M, top, CW, bh, "FFFFFF"),
                ph("obj", 1, "內容區", M + pad, top + pad, CW - 2 * pad, bh - 2 * pad, prompt="內容"),
                page_no("accent6"),
            ]},
            {"name": "雙欄對比", "shapes": [
                bar(), title(), card(1, lx), card(2, rx),
                rect("左欄色條", lx, top, HALF, 0.08, "accent1"), rect("右欄色條", rx, top, HALF, 0.08, "accent2"),
                ph("body", 13, "左欄標題", lx + pad, top + 0.2, HALF - 2 * pad, 0.5, sz=18, bold=True,
                   color="accent1", bullet=False, anchor="ctr", prompt="左欄標題"),
                ph("body", 14, "右欄標題", rx + pad, top + 0.2, HALF - 2 * pad, 0.5, sz=18, bold=True,
                   color="accent2", bullet=False, anchor="ctr", prompt="右欄標題"),
                ph("obj", 1, "左欄內容", lx + pad, top + 0.8, HALF - 2 * pad, bh - 1.0, prompt="左欄內容"),
                ph("obj", 2, "右欄內容", rx + pad, top + 0.8, HALF - 2 * pad, bh - 1.0, prompt="右欄內容"),
                page_no("accent6"),
            ]},
            {"name": "雙圖對比", "shapes": [
                bar(), title(), card(1, lx), card(2, rx),
                ph("obj", 1, "圖表 1", lx + pad, top + pad, HALF - 2 * pad, bh - 1.0, prompt="圖表 1"),
                ph("obj", 2, "圖表 2", rx + pad, top + pad, HALF - 2 * pad, bh - 1.0, prompt="圖表 2"),
                ph("body", 13, "圖說 1", lx + pad, top + bh - 0.7, HALF - 2 * pad, 0.5, sz=12, color="accent6",
                   bullet=False, algn="ctr", prompt="圖說 1"),
                ph("body", 14, "圖說 2", rx + pad, top + bh - 0.7, HALF - 2 * pad, 0.5, sz=12, color="accent6",
                   bullet=False, algn="ctr", prompt="圖說 2"),
                page_no("accent6"),
            ]},
        ],
        "map": {
            "mode": "deck",
            "cover": {"layout": "封面", "title": 0, "subtitle": 1},
            "bullets": {"layout": "單欄內容", "title": 0, "body": 1},
            "status": {"layout": "單欄內容", "title": 0, "content": 1},
            "table": {"layout": "單欄內容", "title": 0, "content": 1},
            "two_column": {"layout": "雙欄對比", "title": 0, "left_heading": 13, "left": 1,
                           "right_heading": 14, "right": 2},
            "charts": {"layout": "雙圖對比", "title": 0, "slots": [1, 2], "captions": [13, 14]},
            "chart_single": {"layout": "單欄內容", "title": 0, "content": 1},
        },
    }


# ───────────────────────── 3. 高層一頁摘要版 ─────────────────────────
def exec_one_pager():
    top = 2.25
    qh = (6.75 - top - GAP) / 2
    lx, rx = M, M + HALF + GAP
    y2 = top + qh + GAP
    hh = 0.42

    def quad(n, x, y, text, color):
        return [rect(f"區塊底 {n}", x, y, HALF, qh, "FFFFFF"),
                label(f"區塊標題 {n}", x, y, HALF, hh, text, sz=14, bold=True, color="FFFFFF", fill=color)]

    def qbody(idx, name, x, y):
        return ph("obj", idx, name, x + 0.1, y + hh + 0.05, HALF - 0.2, qh - hh - 0.1, prompt=name)

    return {
        "file": "exec-one-pager", "label": "高層一頁摘要版", "theme_name": "Generic Exec One Pager",
        "background": "F8FAFC", "title_pt": 22, "title_color": "tx2",
        "colors": {"dk2": "0F172A", "lt2": "E2E8F0", "accent1": "334155", "accent2": "B45309",
                   "accent3": "0369A1", "accent4": "DC2626", "accent5": "16A34A", "accent6": "64748B"},
        "master_shapes": [
            rect("頂部色條", 0, 0, SLIDE_W, 0.1, "tx2"),
            ph("title", 0, "標題", M, 0.3, CW - 2.6, 0.75, anchor="ctr", prompt="頁面標題"),
            ph("body", 1, "內文", M, top, CW, 4.5, prompt="內文"),
            page_no("accent6"),
        ],
        "layouts": [
            {"name": "一頁摘要", "shapes": [
                ph("title", 0, "標題", M, 0.3, CW - 2.6, 0.75, anchor="ctr", prompt="專案名稱｜週次"),
                ph("body", 15, "整體狀態", SLIDE_W - M - 2.3, 0.42, 2.3, 0.52, sz=14, bold=True, color="FFFFFF",
                   fill="accent6", bullet=False, algn="ctr", anchor="ctr", prompt="整體狀態"),
                rect("結論底色", M, 1.25, CW, 0.8, "lt2"), rect("結論色條", M, 1.25, 0.1, 0.8, "accent2"),
                ph("body", 16, "一句話結論", M + 0.25, 1.25, CW - 0.4, 0.8, sz=18, bold=True, bullet=False,
                   anchor="ctr", prompt="一句話結論"),
                *quad(1, lx, top, "本週亮點", "accent5"), *quad(2, rx, top, "風險與對策", "accent4"),
                *quad(3, lx, y2, "需要決策／支援", "accent2"), *quad(4, rx, y2, "關鍵指標", "accent3"),
                qbody(1, "本週亮點", lx, top), qbody(2, "風險與對策", rx, top),
                qbody(3, "需要決策", lx, y2), qbody(4, "關鍵指標", rx, y2),
                page_no("accent6"),
            ]},
        ],
        "map": {
            "mode": "one_pager",
            "exec_summary": {"layout": "一頁摘要", "title": 0, "status": 15, "headline": 16,
                             "highlights": 1, "risks": 2, "asks": 3, "kpi": 4},
        },
    }


def main():
    out_dir = Path(__file__).resolve().parent.parent / "masters"
    out_dir.mkdir(exist_ok=True)
    for spec in (tech_progress(), dual_column(), exec_one_pager()):
        build(spec, out_dir)


if __name__ == "__main__":
    main()
