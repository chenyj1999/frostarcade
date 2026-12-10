# Frost Arcade

純前端遊戲大廳，收錄霜林拓荒、吸雪大作戰和深海釣手。遊戲卡片由 `games.json` 產生，三款遊戲各有自己的頁面與本機存檔。

## 本機預覽

在此目錄啟動靜態伺服器，例如執行 `python -m http.server 8000 --bind 127.0.0.1`，再開啟 [本機大廳](http://127.0.0.1:8000/)。大廳的遊戲清單和釣魚的 JavaScript 模組需要 HTTP。

霜林拓荒和吸雪大作戰從遊戲選單選擇「回大廳」。深海釣手從遊戲主選單回大廳，進行中的遊戲可先暫停並回主選單。

## 驗證與部署

使用 Node.js 24 執行以下指令，建立靜態發布目錄並檢查大廳連結、封面和返回大廳路徑。打包指令需要尚未建立的輸出目錄。

```sh
npm --prefix games/snow test
npm --prefix games/fishing test
node --check hub/hub.js
node scripts/package-site.mjs dist
```

GitHub 儲存庫的 Pages 發布來源選擇 **GitHub Actions**。工作流程會在 pull request 跑測試和打包，並在推送至 `main` 或從 `main` 手動執行時部署。發布目錄包含大廳及三款遊戲的執行檔案。
