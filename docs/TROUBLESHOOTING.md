# 排錯手冊

所有排版參數都在 `config.yaml`，改完重跑 `python engine/generate_report.py` 即可，不需要重新讓 AI 濃縮內容。

## 排版問題

| 症狀 | 原因 | 調整方式 |
|---|---|---|
| 條列文字超出文字框 | 估算的字寬比實際字體窄 | 把 `text.cjk_char_width` 調到 1.05–1.1，或把 `text.fill_ratio` 調到 0.85 |
| 文字框下方留白太多、字太小 | 估算過於保守 | 把 `text.fill_ratio` 調到 0.95–1.0，或調高 `text.body_max_pt` |
| 字縮得太小不好讀 | 下限設太低 | 調高 `text.body_min_pt`，內容會提早自動分頁 |
| 不想自動分頁 | | `text.overflow: shrink` |
| 中文變成新細明體或方框 | 母片的佈景主題沒有設定東亞字體 | 設定 `text.force_east_asian_font: "Microsoft JhengHei"`（Mac 用 `"PingFang TC"`） |
| 表格字太小 | 列數太多 | 減少列數（建議每頁 ≤ 6 列），或調高 `table.font_min_pt` 後拆成兩頁 |
| 表格欄寬不理想 | 欄寬依內容長度自動分配 | 縮短最長那一格的文字；或產生後在 PowerPoint 手動拖拉 |
| 圖表文字太小或太大 | | 調整 `chart.font_pt` |
| 頁碼沒出現 | 版面配置上沒有頁碼佔位符 | 在 PowerPoint 的投影片母片檢視中，為該版面勾選「頁尾」的投影片編號 |
| 紅綠燈顏色想換 | | 修改 `status.colors` 與 `status.labels` |

## 執行錯誤

| 訊息 | 處理方式 |
|---|---|
| `找不到版面配置「…」` | 對應表的 `layout` 名稱與母片不一致，用 `engine/inspect_master.py` 確認（注意全形、半形與空白） |
| `找不到 idx=… 的佔位符` | 對應表的 idx 寫錯，用 `--preview` 產生對照圖確認 |
| `找不到檔案：data/…csv` | `report.yaml` 內的路徑不存在；路徑請相對於專案根目錄 |
| `ModuleNotFoundError: pptx` | 尚未安裝套件，執行 `pip install -r requirements.txt` |
| `PermissionError` 寫不進輸出檔 | 上一版簡報還開在 PowerPoint 裡，關掉後重跑 |
| `Package not found`（開啟母片時） | 檔案是 `.potx` 或 `.ppt`，請在 PowerPoint 另存成 `.pptx` |

## 內容問題

| 症狀 | 處理方式 |
|---|---|
| AI 寫出筆記裡沒有的數字 | 直接修改 `build/report.yaml` 後重跑腳本；並回報 AI「第 N 頁的數字筆記裡沒有」讓它修正 |
| 重點抓得不對 | 在 `CLAUDE.md` 的「濃縮規則」加上你主管在意的面向（例如成本、時程、良率） |
| 想固定頁面順序或增減頁面 | 修改 `CLAUDE.md` 的「頁面編排」 |
