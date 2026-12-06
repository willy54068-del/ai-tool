#!/usr/bin/env python3
"""把結構化的週報內容 (report.yaml) 填進 .pptx 母片的佔位符，輸出可直接微調的簡報。

用法：
    python engine/generate_report.py                       # 依 config.yaml 的路徑執行
    python engine/generate_report.py --report demo/smart-planter/report.yaml \
        --master masters/dual-column-data.pptx --out output/demo.pptx

整個流程都在本機執行，不會連線到任何外部服務。
"""
from __future__ import annotations

import argparse
import copy
import csv
import math
import sys
from pathlib import Path

import yaml
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
from pptx.enum.shapes import PP_PLACEHOLDER
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

ROOT = Path(__file__).resolve().parent.parent
EMU_PER_PT = 12700
CHART_TYPES = {"line": XL_CHART_TYPE.LINE_MARKERS, "column": XL_CHART_TYPE.COLUMN_CLUSTERED,
               "bar": XL_CHART_TYPE.BAR_CLUSTERED}
STATUS_ALIASES = {"green": "green", "綠": "green", "g": "green", "yellow": "yellow", "黃": "yellow",
                  "y": "yellow", "red": "red", "紅": "red", "r": "red"}


# ───────────────────────── 設定與輸入 ─────────────────────────
def deep_merge(base: dict, extra: dict) -> dict:
    out = dict(base)
    for k, v in (extra or {}).items():
        out[k] = deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else v
    return out


def load_yaml(path: Path) -> dict:
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def unmask(obj, mapping: dict):
    """把代號還原成真實名稱（只在本機、輸出簡報前才做）。"""
    if not mapping:
        return obj
    if isinstance(obj, str):
        for alias in sorted(mapping, key=len, reverse=True):
            obj = obj.replace(alias, mapping[alias])
        return obj
    if isinstance(obj, list):
        return [unmask(x, mapping) for x in obj]
    if isinstance(obj, dict):
        return {k: unmask(v, mapping) for k, v in obj.items()}
    return obj


def flatten_bullets(items, level=0) -> list[tuple[int, str]]:
    """接受字串、{text, sub: [...]} 或巢狀清單，攤平成 (層級, 文字)。"""
    out = []
    for it in items or []:
        if isinstance(it, dict):
            out.append((level, str(it.get("text", ""))))
            out.extend(flatten_bullets(it.get("sub"), level + 1))
        elif isinstance(it, list):
            out.extend(flatten_bullets(it, level + 1))
        else:
            out.append((level, str(it)))
    return out


# ───────────────────────── 文字量估算 ─────────────────────────
class Fitter:
    def __init__(self, cfg: dict):
        self.t = cfg["text"]

    def units(self, s: str) -> float:
        return sum(self.t["cjk_char_width"] if ord(c) > 0x2E7F else self.t["latin_char_width"] for c in s)

    def lines(self, text: str, width_pt: float, size: float) -> int:
        per_line = max(width_pt / size, 1)
        return sum(max(1, math.ceil(self.units(part) / per_line)) for part in text.split("\n"))

    def height(self, items, size, width_pt, min_pt) -> float:
        total = 0.0
        for level, text in items:
            sz = max(size - self.t["sub_level_step_pt"] * level, min_pt)
            avail = width_pt - 14.4 - (27 + 31 * level)
            total += self.lines(text, avail, sz) * sz * self.t["line_spacing"] + 6
        return total

    def best_size(self, items, width_pt, height_pt, max_pt, min_pt):
        """回傳塞得下的最大字級；連下限都塞不下則回傳 None。"""
        limit = height_pt * self.t["fill_ratio"] - 7.2
        size = max_pt
        while size >= min_pt:
            if self.height(items, size, width_pt, min_pt) <= limit:
                return size
            size -= 1
        return None

    def chunks(self, items, width_pt, height_pt, min_pt):
        """以下限字級貪婪分頁，子項目盡量跟著父項目。"""
        limit = height_pt * self.t["fill_ratio"] - 7.2
        groups, cur = [], []
        for it in items:  # 先依第一層分組
            if it[0] == 0 and cur:
                groups.append(cur)
                cur = []
            cur.append(it)
        if cur:
            groups.append(cur)
        pages, page = [], []
        for g in groups:
            if page and self.height(page + g, min_pt, width_pt, min_pt) > limit:
                pages.append(page)
                page = []
            page = page + g
        if page:
            pages.append(page)
        if len(pages) < 2:
            return pages
        # 把內容平均分配到各頁，避免最後一頁只剩一行
        h = lambda its: self.height(its, min_pt, width_pt, min_pt)
        target = sum(h(g) for g in groups) / len(pages)
        even, page = [], []
        for g in groups:
            page = page + g
            if h(page) >= target and len(even) < len(pages) - 1:
                even.append(page)
                page = []
        if page:
            even.append(page)
        return even if all(h(pg) <= limit for pg in even) else pages


# ───────────────────────── 產生器 ─────────────────────────
class ReportBuilder:
    def __init__(self, master: Path, layout_map: dict, cfg: dict, base_dirs: list[Path]):
        self.prs = Presentation(str(master))
        self.map = layout_map
        self.cfg = cfg
        self.fit = Fitter(cfg)
        self.base_dirs = base_dirs
        self.warnings: list[str] = []
        self._drop_existing_slides()
        self.layouts = {l.name: l for l in self.prs.slide_layouts}

    # ── 基礎工具 ──
    def _drop_existing_slides(self):
        """公司母片檔常內含範例頁，先清掉，只保留母片與版面配置。"""
        id_lst = self.prs.slides._sldIdLst
        for sld_id in list(id_lst):
            self.prs.part.drop_rel(sld_id.rId)
            id_lst.remove(sld_id)

    def warn(self, msg: str):
        self.warnings.append(msg)

    def resolve(self, p: str) -> Path:
        for base in self.base_dirs:
            cand = (base / p)
            if cand.exists():
                return cand
        raise FileNotFoundError(f"找不到檔案：{p}（已搜尋 {', '.join(str(b) for b in self.base_dirs)}）")

    def new_slide(self, kind: str):
        m = self.map[kind]
        if m["layout"] not in self.layouts:
            raise KeyError(f"母片中找不到版面配置「{m['layout']}」，請用 engine/inspect_master.py 確認名稱。")
        layout = self.layouts[m["layout"]]
        slide = self.prs.slides.add_slide(layout)
        for shp in layout.placeholders:  # python-pptx 不會自動帶入頁碼佔位符，這裡補上
            if shp.placeholder_format.type == PP_PLACEHOLDER.SLIDE_NUMBER:
                slide.shapes._spTree.append(copy.deepcopy(shp._element))
        return slide, m

    def ph(self, slide, idx):
        if idx is None:
            return None
        for shp in slide.placeholders:
            if shp.placeholder_format.idx == idx:
                return shp
        self.warn(f"第 {len(self.prs.slides)} 頁：找不到 idx={idx} 的佔位符，該欄位已略過。")
        return None

    @staticmethod
    def remove(shape):
        if shape is not None:
            shape._element.getparent().remove(shape._element)

    def _style_run(self, run, size=None, bold=None, color=None):
        if size:
            run.font.size = Pt(size)
        if bold is not None:
            run.font.bold = bold
        if color:
            run.font.color.rgb = RGBColor.from_string(color)
        ea = self.cfg["text"].get("force_east_asian_font")
        if ea:
            rpr = run._r.get_or_add_rPr()
            for old in rpr.findall(qn("a:ea")):
                rpr.remove(old)
            el = rpr.makeelement(qn("a:ea"), {"typeface": ea})
            rpr.append(el)

    def set_text(self, shape, text, size=None, bold=None, color=None):
        if shape is None:
            return
        tf = shape.text_frame
        lines = str(text).split("\n")
        tf.text = ""
        for i, line in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            self._style_run(p.add_run(), size, bold, color)
            p.runs[0].text = line

    def write_bullets(self, shape, items, size, min_pt):
        tf = shape.text_frame
        tf.text = ""
        tf.word_wrap = True
        step = self.cfg["text"]["sub_level_step_pt"]
        for i, (level, text) in enumerate(items):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.level = min(level, 4)
            run = p.add_run()
            run.text = text
            self._style_run(run, max(size - step * level, min_pt))

    def fill_bullets(self, shape, items, max_pt, min_pt, where=""):
        w, h = shape.width / EMU_PER_PT, shape.height / EMU_PER_PT
        size = self.fit.best_size(items, w, h, max_pt, min_pt)
        if size is None:
            size = min_pt
            self.warn(f"{where}文字量超過版面，已縮到 {min_pt}pt 仍可能溢出，建議精簡內容或調整 config.yaml。")
        self.write_bullets(shape, items, size, min_pt)

    # ── 內容區塊：表格 / 圖表 / 圖片 ──
    def add_table(self, slide, box, columns, rows, status_col=None):
        left, top, width, height = box
        tcfg = self.cfg["table"]
        n_rows, n_cols = len(rows) + 1, len(columns)
        data = [list(map(str, columns))] + [[str(c) for c in r] for r in rows]
        weights = []
        for c in range(n_cols):  # 欄寬依內容長度分配，並限制極端值
            longest = max(self.fit.units(row[c]) if c < len(row) else 0 for row in data)
            weights.append(min(max(longest, 4), 26))
        col_w = [width * w / sum(weights) for w in weights]
        pad = tcfg["cell_padding_pt"]
        size = tcfg["font_max_pt"]
        while True:
            heights = []
            for row in data:
                n = max(self.fit.lines(row[c] if c < len(row) else "", col_w[c] / EMU_PER_PT - 14.4, size)
                        for c in range(n_cols))
                heights.append(n * size * 1.2 + pad)
            if sum(heights) <= height / EMU_PER_PT or size <= tcfg["font_min_pt"]:
                break
            size -= 1
        if sum(heights) > height / EMU_PER_PT:
            self.warn(f"第 {len(self.prs.slides)} 頁：表格列數過多，已縮到 {size}pt 仍超出版面，建議拆成兩頁。")
        frame = slide.shapes.add_table(n_rows, n_cols, left, top, width, Emu(int(sum(heights) * EMU_PER_PT)))
        table = frame.table
        for c in range(n_cols):
            table.columns[c].width = Emu(int(col_w[c]))
        scfg = self.cfg["status"]
        for r, row in enumerate(data):
            table.rows[r].height = Emu(int(heights[r] * EMU_PER_PT))
            for c in range(n_cols):
                cell = table.cell(r, c)
                cell.vertical_anchor = MSO_ANCHOR.MIDDLE
                text = row[c] if c < len(row) else ""
                key = STATUS_ALIASES.get(text.strip().lower()) if (r > 0 and c == status_col) else None
                if key:
                    text = scfg["labels"][key]
                    cell.fill.solid()
                    cell.fill.fore_color.rgb = RGBColor.from_string(scfg["colors"][key])
                cell.text = ""
                para = cell.text_frame.paragraphs[0]
                run = para.add_run()
                run.text = text
                self._style_run(run, size, bold=True if (r == 0 or key) else None, color="FFFFFF" if key else None)
                if key:
                    para.alignment = PP_ALIGN.CENTER
        return frame

    def add_chart(self, slide, box, spec):
        path = self.resolve(spec["csv"])
        with open(path, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
        x = spec.get("x") or list(rows[0].keys())[0]
        ys = spec.get("y") or [k for k in rows[0] if k != x]
        ys = [ys] if isinstance(ys, str) else ys
        data = CategoryChartData()
        data.categories = [r[x] for r in rows]
        for y in ys:
            data.add_series(y, [float(r[y]) if r[y] not in ("", None) else None for r in rows])
        kind = CHART_TYPES.get(spec.get("kind", "line"), XL_CHART_TYPE.LINE_MARKERS)
        chart = slide.shapes.add_chart(kind, *box, data).chart
        chart.font.size = Pt(self.cfg["chart"]["font_pt"])
        chart.has_legend = len(ys) > 1
        if chart.has_legend:
            chart.legend.position = XL_LEGEND_POSITION.BOTTOM
            chart.legend.include_in_layout = False
        if spec.get("title"):
            chart.has_title = True
            chart.chart_title.text_frame.text = spec["title"]
        else:
            chart.has_title = False

    def add_image(self, slide, box, path_str):
        left, top, width, height = box
        pic = slide.shapes.add_picture(str(self.resolve(path_str)), left, top)
        scale = min(width / pic.width, height / pic.height)  # 等比例縮放，不裁切
        pic.width, pic.height = int(pic.width * scale), int(pic.height * scale)
        pic.left, pic.top = int(left + (width - pic.width) / 2), int(top + (height - pic.height) / 2)

    def fill_slot(self, slide, shape, content, max_pt, min_pt, box=None):
        """content 可以是條列清單，或 {bullets | table | chart | image} 其中之一。"""
        if shape is None:
            return
        box = box or (shape.left, shape.top, shape.width, shape.height)
        if isinstance(content, list):
            content = {"bullets": content}
        content = content or {}
        if content.get("bullets"):
            self.fill_bullets(shape, flatten_bullets(content["bullets"]), max_pt, min_pt,
                              where=f"第 {len(self.prs.slides)} 頁：")
            return
        if content.get("table"):
            t = content["table"]
            self.add_table(slide, box, t["columns"], t["rows"])
        elif content.get("chart"):
            self.add_chart(slide, box, content["chart"])
        elif content.get("image"):
            self.add_image(slide, box, content["image"])
        else:
            return
        self.remove(shape)

    def cleanup(self, slide):
        if not self.cfg.get("remove_empty_placeholders", True):
            return
        for shp in list(slide.placeholders):
            if shp.placeholder_format.type == PP_PLACEHOLDER.SLIDE_NUMBER:
                continue
            if shp.has_text_frame and not shp.text_frame.text.strip():
                self.remove(shp)

    # ── 各種頁面類型 ──
    def cover(self, meta):
        slide, m = self.new_slide("cover")
        self.set_text(self.ph(slide, m.get("title")), meta.get("title", ""))
        sub = [meta.get("subtitle", ""), "｜".join(str(meta[k]) for k in ("author", "date") if meta.get(k))]
        self.set_text(self.ph(slide, m.get("subtitle")), "\n".join(s for s in sub if s))
        self.cleanup(slide)

    def bullets(self, s):
        t = self.cfg["text"]
        items = flatten_bullets(s.get("bullets"))
        slide, m = self.new_slide("bullets")
        body = self.ph(slide, m["body"])
        w, h = body.width / EMU_PER_PT, body.height / EMU_PER_PT
        pages = [items]
        if t["overflow"] == "split" and self.fit.best_size(items, w, h, t["body_max_pt"], t["body_min_pt"]) is None:
            pages = self.fit.chunks(items, w, h, t["body_min_pt"])
        for i, page in enumerate(pages):
            if i > 0:
                slide, m = self.new_slide("bullets")
                body = self.ph(slide, m["body"])
            suffix = f"（{i + 1}/{len(pages)}）" if len(pages) > 1 else ""
            self.set_text(self.ph(slide, m.get("title")), s.get("title", "") + suffix)
            self.fill_bullets(body, page, t["body_max_pt"], t["body_min_pt"], where=f"「{s.get('title', '')}」")
            self.cleanup(slide)

    def table(self, s, status=False):
        slide, m = self.new_slide("status" if status else "table")
        self.set_text(self.ph(slide, m.get("title")), s.get("title", ""))
        shape = self.ph(slide, m["content"])
        box = (shape.left, shape.top, shape.width, shape.height)
        if status:
            keys = ["item", "owner", "progress", "status", "note"]
            columns = s.get("columns") or self.cfg["status"]["columns"]
            rows = [[r.get(k, "") for k in keys] for r in s.get("rows", [])]
            self.add_table(slide, box, columns, rows, status_col=3)
        else:
            self.add_table(slide, box, s["columns"], s["rows"])
        self.remove(shape)
        self.cleanup(slide)

    def two_column(self, s):
        t = self.cfg["text"]
        slide, m = self.new_slide("two_column")
        self.set_text(self.ph(slide, m.get("title")), s.get("title", ""))
        for side in ("left", "right"):
            part = s.get(side) or {}
            if m.get(f"{side}_heading") is not None:
                self.set_text(self.ph(slide, m[f"{side}_heading"]), part.get("heading", ""))
            self.fill_slot(slide, self.ph(slide, m[side]), part, t["body_max_pt"] - 2, t["body_min_pt"] - 2)
        self.cleanup(slide)

    def charts(self, s):
        t = self.cfg["text"]
        items = list(s.get("items", []))
        n_slots = len(self.map["charts"]["slots"])
        while items:
            batch, items = items[:n_slots], items[n_slots:]
            if len(batch) == 1 and "chart_single" in self.map:  # 只有一張圖：改用整頁寬的版面
                self._single_chart(s, batch[0])
                continue
            slide, m = self.new_slide("charts")
            self.set_text(self.ph(slide, m.get("title")), s.get("title", ""))
            slots = [self.ph(slide, i) for i in m["slots"]]
            caps = [self.ph(slide, i) for i in m.get("captions", [])]
            for i, item in enumerate(batch):
                self.fill_slot(slide, slots[i], item, t["body_max_pt"] - 2, t["body_min_pt"] - 2)
                if i < len(caps) and caps[i] is not None and item.get("caption"):
                    self.set_text(caps[i], item["caption"])
            self.cleanup(slide)

    def _single_chart(self, s, item):
        t = self.cfg["text"]
        slide, m = self.new_slide("chart_single")
        self.set_text(self.ph(slide, m.get("title")), s.get("title", ""))
        shape = self.ph(slide, m["content"])
        left, top, width, height = shape.left, shape.top, shape.width, shape.height
        cap_h = Pt(30) if item.get("caption") else 0
        self.fill_slot(slide, shape, item, t["body_max_pt"] - 2, t["body_min_pt"] - 2,
                       box=(left, top, width, height - cap_h))
        if cap_h:
            box = slide.shapes.add_textbox(left, top + height - cap_h, width, cap_h)
            para = box.text_frame.paragraphs[0]
            para.alignment = PP_ALIGN.CENTER
            run = para.add_run()
            run.text = item["caption"]
            self._style_run(run, 12, color="64748B")
        self.cleanup(slide)

    def exec_summary(self, meta, ex):
        scfg, ecfg = self.cfg["status"], self.cfg["exec_summary"]
        key = STATUS_ALIASES.get(str(ex.get("overall_status", "")).lower())
        if "exec_summary" not in self.map:  # 母片沒有一頁摘要版面時，退回一般條列頁
            label = f"｜整體狀態：{scfg['labels'][key]}" if key else ""
            items = [ex.get("headline", "")]
            for name, k in (("本週亮點", "highlights"), ("風險與對策", "risks"), ("需要決策／支援", "asks")):
                if ex.get(k):
                    items.append({"text": name, "sub": ex[k]})
            self.bullets({"title": f"本週摘要{label}", "bullets": items})
            return
        slide, m = self.new_slide("exec_summary")
        title = "｜".join(x for x in (meta.get("title"), meta.get("subtitle")) if x)
        if self.map.get("mode") != "one_pager":  # 一般簡報已有封面，摘要頁標題不必重複專案名稱
            title = "本週摘要"
        self.set_text(self.ph(slide, m.get("title")), title)
        badge = self.ph(slide, m.get("status"))
        if badge is not None and key:
            self.set_text(badge, f"整體狀態：{scfg['labels'][key]}")
            badge.fill.solid()
            badge.fill.fore_color.rgb = RGBColor.from_string(scfg["colors"][key])
        self.set_text(self.ph(slide, m.get("headline")), ex.get("headline", ""))
        for k in ("highlights", "risks", "asks", "kpi"):
            if m.get(k) is not None and ex.get(k):
                self.fill_slot(slide, self.ph(slide, m[k]), ex[k], ecfg["body_max_pt"], ecfg["body_min_pt"])
        self.cleanup(slide)

    # ── 主流程 ──
    def build(self, report: dict):
        meta = report.get("meta", {})
        ex = report.get("exec_summary")
        if self.map.get("mode") == "one_pager":
            if not ex:
                raise ValueError("一頁摘要母片需要 report.yaml 內有 exec_summary 區塊。")
            self.exec_summary(meta, ex)
            return
        if "cover" in self.map:
            self.cover(meta)
        if ex:
            self.exec_summary(meta, ex)
        handlers = {"bullets": self.bullets, "table": self.table, "two_column": self.two_column,
                    "charts": self.charts, "status": lambda s: self.table(s, status=True)}
        for n, s in enumerate(report.get("slides", []), start=1):
            kind = s.get("type")
            if kind not in handlers:
                self.warn(f"slides[{n}]：不支援的類型「{kind}」，已略過。")
            elif kind not in self.map:
                self.warn(f"slides[{n}]：此母片的對應表沒有定義「{kind}」，已略過。")
            else:
                handlers[kind](s)


def main(argv=None):
    ap = argparse.ArgumentParser(description="把 report.yaml 填入 .pptx 母片，產生週報簡報。")
    ap.add_argument("--config", default=str(ROOT / "config.yaml"))
    ap.add_argument("--report", help="結構化內容 (YAML)；預設讀 config 的 paths.report_yaml")
    ap.add_argument("--master", help=".pptx 母片；預設讀 config 的 paths.master")
    ap.add_argument("--map", help="版面對應表；預設為與母片同名的 .map.yaml")
    ap.add_argument("--out", help="輸出檔名")
    ap.add_argument("--unmask", help="代號對照表 (sanitize.yaml)，輸出前把代號還原成真實名稱")
    args = ap.parse_args(argv)

    cfg = deep_merge(load_yaml(ROOT / "config.yaml"), load_yaml(Path(args.config)))
    paths = cfg["paths"]
    report_path = Path(args.report or ROOT / paths["report_yaml"]).resolve()
    master = Path(args.master or ROOT / paths["master"]).resolve()
    if args.map:
        map_path = Path(args.map)
    elif args.master:
        map_path = master.with_suffix("").with_suffix(".map.yaml")
    else:
        map_path = ROOT / paths["layout_map"]
    for p, what in ((report_path, "內容檔"), (master, "母片"), (map_path, "版面對應表")):
        if not p.exists():
            sys.exit(f"✘ 找不到{what}：{p}")

    report = load_yaml(report_path)
    mask_path = Path(args.unmask) if args.unmask else ROOT / paths["sanitize_map"]
    if args.unmask or (not args.report and mask_path.exists()):
        mapping = {alias: real for real, alias in (load_yaml(mask_path).get("terms") or {}).items()}
        report = unmask(report, mapping)

    builder = ReportBuilder(master, load_yaml(map_path), cfg, [report_path.parent, ROOT, Path.cwd()])
    builder.build(report)
    out = Path(args.out) if args.out else ROOT / paths["output_dir"] / f"{report_path.stem}__{master.stem}.pptx"
    out.parent.mkdir(parents=True, exist_ok=True)
    builder.prs.save(out)
    print(f"✔ 已輸出 {out}（共 {len(builder.prs.slides)} 頁）")
    for w in builder.warnings:
        print(f"  ⚠ {w}")
    return out


if __name__ == "__main__":
    main()
