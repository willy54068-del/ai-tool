# report.yaml 格式規格

`report.yaml` 是 AI 與排版腳本之間唯一的交接檔：AI 只負責寫出這份結構化內容，`engine/generate_report.py` 只負責把它填進母片。完整範例見 `demo/smart-planter/report.yaml`。

## 最上層

| 欄位 | 必填 | 說明 |
|---|---|---|
| `meta` | 是 | `title`、`subtitle`（週次與日期區間）、`author`、`date` |
| `exec_summary` | 一頁摘要母片必填 | 見下方 |
| `slides` | 否 | 內頁清單，依序產生 |

## exec_summary

```yaml
exec_summary:
  overall_status: yellow        # green / yellow / red
  headline: 一句話結論
  highlights: [亮點 1, 亮點 2]
  risks: [風險與對策 1]
  asks: [需要決策或支援的事項]
  kpi:                          # 可放 table、chart、image 或條列
    table: {columns: [指標, 目標, 本週], rows: [[用水量, "≤ 450 ml", 365 ml]]}
```

套用「高層一頁摘要版」時只會輸出這一頁；套用其他母片時，會自動轉成一頁條列摘要放在封面之後。

## slides 的五種類型

### bullets：條列

```yaml
- type: bullets
  title: 本週完成事項
  bullets:
    - 單層項目
    - text: 有子項目的項目
      sub: [子項目 1, 子項目 2]
```

文字太多時會先自動縮小字級，縮到下限仍塞不下就自動拆成「（1/2）（2/2）」兩頁。

### status：進度紅綠燈

```yaml
- type: status
  title: 進度紅綠燈
  rows:
    - {item: 工作項目, owner: 負責人, progress: 70%, status: yellow, note: 判定依據}
```

`status` 可寫 `green / yellow / red` 或 `綠 / 黃 / 紅`，會轉成有底色的「正常／注意／落後」。

### table：一般表格

```yaml
- type: table
  title: 問題追蹤
  columns: [編號, 問題, 狀態]
  rows:
    - [ISSUE-012, 讀值跳動, 觀察中]
```

欄寬依內容長度自動分配，字級依列數自動調整。

### two_column：雙欄對比

```yaml
- type: two_column
  title: 對照實驗
  left:  {heading: A 組, bullets: [...]}
  right: {heading: B 組, chart: {csv: data/x.csv}}
```

左右欄各自可以放 `bullets`、`table`、`chart` 或 `image` 其中一種。

### charts：多圖並列

```yaml
- type: charts
  title: 實驗數據
  items:
    - chart: {csv: data/soil_moisture.csv, x: 日期, y: [固定排程, 閾值觸發], kind: line}
      caption: 圖說文字
    - image: assets/photo.png
      caption: 圖說文字
```

- `chart` 會畫成 PowerPoint 原生圖表（可在簡報裡直接改顏色與數據），`kind` 支援 `line`、`column`、`bar`。
- `x` 省略時取 CSV 第一欄，`y` 省略時取其餘所有欄。
- `image` 會等比例縮放置中，不裁切。
- 每頁放幾張由母片的圖表區數量決定（內附母片為 2 張），超過自動換頁；只有 1 張時自動改用整頁寬版面。

## 路徑規則

`csv` 與 `image` 的路徑會依序在「report.yaml 所在資料夾」「專案根目錄」「目前工作目錄」尋找。
