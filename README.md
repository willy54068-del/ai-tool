# WeeklyDeck 週報引擎

把平日隨手寫的 Markdown 筆記，一行指令變成套好公司母片的週報簡報。筆記濃縮交給你自己訂閱的 Claude Code，排版完全在本機執行，公司母片不會離開你的電腦。

```
Markdown 筆記 ─▶ 去識別化 ─▶ Claude Code 濃縮重點 ─▶ report.yaml ─▶ python-pptx 填入母片 ─▶ .pptx
```

## 3 分鐘看到成果

需要 Python 3.10 以上。

```bash
pip install -r requirements.txt
python engine/run_demo.py
```

`output/` 內會出現 3 份簡報：同一份虛構的「小綠盆 SproutPot」週報內容，分別套上 3 套通用母片。這一步不需要 AI，也不需要網路。

## 用自己的筆記產生週報

1. 把 `templates/notes/` 的 3 個模板複製到 `workspace/notes/`，平日照著寫。數據 CSV 與圖片放在 `workspace/data/`。
2. 複製 `workspace/sanitize.example.yaml` 為 `workspace/sanitize.yaml`，填入要遮蔽的名稱（見 `docs/SANITIZE.md`）。
3. 在這個資料夾啟動 Claude Code，輸入：

   ```
   /weekly-report
   ```

4. 到 `output/` 打開簡報做最後微調。

想先用示範資料走一次完整流程，可以把 `demo/smart-planter/notes/` 複製到 `workspace/notes/`、把 `demo/smart-planter/data/` 與 `assets/` 複製到 `workspace/data/` 再執行。

## 換成公司母片

```bash
python engine/inspect_master.py workspace/masters/my-company.pptx --preview output/preview.pptx
```

依輸出結果寫一份對應表，再修改 `config.yaml` 的兩行路徑即可。完整步驟見 `docs/CUSTOM_MASTER.md`。

## 內容物

| 路徑 | 說明 |
|---|---|
| `templates/notes/` | 每日進度 Log、實驗數據紀錄、問題追蹤清單 |
| `masters/` | 技術研發進度版、雙欄數據對比版、高層一頁摘要版 |
| `CLAUDE.md` | 濃縮規則、紅綠燈判定、頁面編排 |
| `engine/` | 產生簡報、去識別化、檢視母片、一鍵示範 |
| `config.yaml` | 路徑與排版參數（字級、溢出處理、字體） |
| `demo/smart-planter/` | 虛構示範案例與參考成品 |
| `prompts/` | 不用腳本時的手動版 Prompt |
| `docs/` | 規格、格式說明、換母片教學、排錯手冊、去識別化說明 |

## 文件

- `docs/SPEC.md`：商品骨架與 Demo 腳本規格
- `docs/REPORT_SCHEMA.md`：`report.yaml` 格式
- `docs/CUSTOM_MASTER.md`：換成自己的公司母片
- `docs/TROUBLESHOOTING.md`：字體跑版、文字溢出的參數調整
- `docs/SANITIZE.md`：敏感數據去識別化
