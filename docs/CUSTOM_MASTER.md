# 換成自己的公司母片

整個過程約 10 分鐘，只需要做一次。

## 1. 準備空白母片

1. 用 PowerPoint 開啟公司的簡報範本，刪除所有內容頁，另存成 `.pptx`（不支援 `.potx`，請另存新檔）。
2. 放到 `workspace/masters/`。這個資料夾已列入 `.gitignore`，且 Claude Code 被設定為不可讀取。

> 母片檔本身不會被傳給 AI。排版腳本完全在本機執行。

## 2. 查出版面配置與佔位符 idx

```bash
python engine/inspect_master.py workspace/masters/my-company.pptx --preview output/preview.pptx
```

終端機會列出每個版面配置的名稱與佔位符；`output/preview.pptx` 則是每個版面一頁、每個佔位符上都標著 `idx=數字` 的對照圖。

## 3. 撰寫對應表

複製 `masters/tech-progress.map.yaml` 為 `workspace/masters/my-company.map.yaml`，把 `layout` 換成你的版面配置名稱、把數字換成對應的 idx：

```yaml
mode: deck
cover:        {layout: 標題投影片, title: 0, subtitle: 1}
bullets:      {layout: 標題及內容, title: 0, body: 1}
status:       {layout: 標題及內容, title: 0, content: 1}
table:        {layout: 標題及內容, title: 0, content: 1}
two_column:   {layout: 兩個內容, title: 0, left: 1, right: 2}
charts:       {layout: 兩個內容, title: 0, slots: [1, 2]}
chart_single: {layout: 標題及內容, title: 0, content: 1}
```

- 表格、圖表與圖片會放在指定佔位符的「位置與大小」上，所以任何內容佔位符都可以用。
- `left_heading`、`right_heading`、`captions`、`chart_single` 都是選填；母片沒有對應的佔位符就省略。
- 沒有列出的內容類型會被略過並顯示警告，不會讓整份簡報失敗。

## 4. 指定使用這份母片

修改 `config.yaml`：

```yaml
paths:
  master: workspace/masters/my-company.pptx
  layout_map: workspace/masters/my-company.map.yaml
```

先用示範資料試跑，確認版面沒問題再接自己的筆記：

```bash
python engine/generate_report.py --report demo/smart-planter/report.yaml \
  --master workspace/masters/my-company.pptx --map workspace/masters/my-company.map.yaml
```

字級、溢出、字體問題請看 `docs/TROUBLESHOOTING.md`。
