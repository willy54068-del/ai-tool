#!/usr/bin/env python3
"""產生示範案例用的系統架構圖 (PNG)。只在維護示範素材時需要執行，需安裝 Pillow 與任一中文字型。"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES = [
    "C:/Windows/Fonts/msjh.ttc", "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
]


def font(size):
    for f in FONT_CANDIDATES:
        if Path(f).exists():
            return ImageFont.truetype(f, size)
    sys.exit("找不到中文字型，請在 FONT_CANDIDATES 加入字型路徑。")


def main():
    W, H = 1800, 700
    img = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(img)
    f_title, f_sub = font(40), font(26)
    boxes = [("土壤濕度感測器", "每 300 秒取樣", "#0F766E"), ("控制板", "閾值判斷 / 離線暫存", "#1F2A44"),
             ("幫浦", "單次 30 ml", "#2563EB"), ("手機 App", "即時曲線 / 低電量通知", "#D97706")]
    bw, bh, gap, y = 320, 220, 140, 240
    x0 = (W - (bw * 4 + gap * 3)) // 2
    for i, (title, sub, color) in enumerate(boxes):
        x = x0 + i * (bw + gap)
        d.rounded_rectangle([x, y, x + bw, y + bh], radius=24, fill=color)
        d.text((x + bw / 2, y + 85), title, font=f_title, fill="white", anchor="mm")
        d.text((x + bw / 2, y + 150), sub, font=f_sub, fill="#E2E8F0", anchor="mm")
        if i < 2:
            ax, ay = x + bw + 10, y + bh // 2
            d.line([ax, ay, ax + gap - 30, ay], fill="#64748B", width=6)
            d.polygon([(ax + gap - 30, ay - 14), (ax + gap - 10, ay), (ax + gap - 30, ay + 14)], fill="#64748B")
    labels = ["濕度讀值", "澆水指令"]
    for i, t in enumerate(labels):
        d.text((x0 + i * (bw + gap) + bw + gap / 2, y + bh / 2 - 36), t, font=font(22), fill="#475569", anchor="mm")
    # 控制板 → App 的 Wi-Fi 連線（從上方繞過幫浦）
    cx, px = x0 + (bw + gap) + bw // 2, x0 + 3 * (bw + gap) + bw // 2
    d.line([cx, y, cx, 130, px, 130, px, y - 10], fill="#64748B", width=6)
    d.polygon([(px - 14, y - 24), (px, y - 4), (px + 14, y - 24)], fill="#64748B")
    d.text(((cx + px) / 2, 95), "Wi-Fi 上傳（斷線自動重連）", font=f_sub, fill="#475569", anchor="mm")
    out = Path(__file__).resolve().parent.parent / "demo/smart-planter/assets/system-diagram.png"
    img.save(out, optimize=True)
    print(f"✔ {out}")


if __name__ == "__main__":
    main()
