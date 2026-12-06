# 筆記模板使用方式

把三個模板複製到 `workspace/notes/`（或你的 Obsidian vault 內任一資料夾，再把 `config.yaml` 的 `notes_dir` 指過去）。

| 模板 | 建議檔名 | 多久寫一次 |
|---|---|---|
| `daily-log.md` 每日進度 Log | `2026-12-01-daily.md` | 每天下班前 3 分鐘 |
| `experiment-record.md` 實驗數據紀錄 | `EXP-007-主題.md` | 每個實驗一份，持續更新 |
| `issue-tracker.md` 問題追蹤清單 | `issues.md` | 整個專案共用一份，持續更新 |

規則只有三條：

1. 檔案開頭的 `type:` 不要改，系統靠它判斷筆記類型。
2. 小標題（`## 今日完成` 等）保留原樣，內容怎麼寫都可以。
3. 數據放 CSV、圖片放資料夾，在筆記裡寫相對路徑即可。
