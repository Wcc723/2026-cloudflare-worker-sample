# Cloudflare Worker 部署教學範例

一頁式教學 Landing Page。這個專案本身就是教材成果：頁面上的 HTML / CSS / JS 由
**Workers Static Assets** 服務，`/api/hello` 與 `/api/edge` 由同一個 **Worker** 即時回應。
部署方式是「在 Cloudflare Dashboard 連接 GitHub repo，push 就自動部署」（Workers Builds）。

範例 repo：<https://github.com/Wcc723/2026-cloudflare-worker-sample>

---

## 專案結構

```
cf-worker-demo/
├── public/            ← 靜態資源，整個資料夾都會被公開上傳
│   ├── index.html     ← 教學頁面本體
│   ├── styles.css
│   └── app.js         ← 呼叫 /api/* 的互動邏輯
├── src/
│   └── index.js       ← Worker 進入點，處理 /api/hello 與 /api/edge
├── wrangler.jsonc     ← 部署設定，必須放在 repo 根目錄
├── package.json
└── .gitignore
```

> `src/` 刻意放在 `public/` 外面。`assets.directory` 指到的資料夾底下**所有**檔案都會被原樣上傳並公開存取。

---

## 上課前的準備（3 分鐘）

```bash
npm install          # 產生 package-lock.json，並裝出 $schema 需要的檔案
npx wrangler dev     # 本機預覽，不需要登入 Cloudflare
```

打開終端機顯示的網址（通常是 `http://localhost:8787`），確認：

- 首頁正常顯示
- 右上角的卡片有抓到資料（本機看到的是快取快照，不是即時值）
- 兩顆 Demo 按鈕都有回應

---

## 部署：連接 GitHub 自動部署

完整步驟寫在頁面的「部署步驟」區塊（學員照著頁面做就好）。下面是講師的速查版：

| # | 動作 | 重點 |
|---|------|------|
| 1 | 建立 GitHub repo | **repo 名稱建議取成 `cf-worker-demo`**，與 `wrangler.jsonc` 的 `name` 一致 |
| 2 | `git push` 到 `main` | 確認 `wrangler.jsonc`、`public/`、`src/` 都有上去，且沒有 `node_modules` |
| 3 | Cloudflare Dashboard → Workers & Pages | 新版側邊欄入口寫「Compute (Workers)」 |
| 4 | Create application → **Import a repository** → Get started | 不是選 Templates，也不是 Hello World |
| 5 | 授權 GitHub App「Cloudflare Workers and Pages」 | 建議選 Only select repositories |
| 6 | 填 build 設定 → Save and Deploy | 見下表 |
| 7 | 開 `https://cf-worker-demo.<你的子網域>.workers.dev` | 順便開 `/api/hello`、`/api/edge` |

Build 設定只有一格要填：

```
Worker name      : cf-worker-demo   ← 必須與 wrangler.jsonc 的 name 一字不差
Build command    :（留空）
Deploy command   : npx wrangler deploy    ← 預設值，不用改
Root directory   :（留空）
```

---

## 講師備忘：學員最常卡住的三件事

1. **Worker 名稱不一致（本範例刻意保留，當教材用）** — repo 叫
   `2026-cloudflare-worker-sample`，但 `wrangler.jsonc` 的 `name` 是 `cf-worker-demo`。

   官方 troubleshoot 文件說這樣 build 會失敗
   （`✘ [ERROR] The name in your Wrangler configuration file (…) must match the name of your Worker.`），
   **但 2026-07-27 實測的實際行為是 build 照樣成功**——Cloudflare 用 Dashboard 上的名稱部署，
   同時由 `cloudflare-workers-and-pages` bot 自動開一個 PR
   （標題：Update name in Wrangler configuration file to match deployed Worker）把 `name` 改掉。

   👉 **這是本單元最好的一個教學點：官方文件不一定跟得上產品行為，實測永遠是最終依據。**
   課堂上可以直接打開 repo 的 Pull requests 分頁給學生看那個 bot PR。

   兩個要提醒學生的副作用：
   - repo 會躺著一個沒處理的自動 PR（合併或關掉都可以，別假裝沒看到）
   - **本機 `npx wrangler deploy` 會部署到「另一個」叫 `cf-worker-demo` 的 Worker**，
     因為本機 wrangler 只認設定檔的 `name`。帳號裡會冒出兩個 Worker、兩個網址、內容不同步。

2. **忘了先建 `.gitignore` 就 `git add .`** — 把整包 `node_modules` 推上去，push 極慢；
   而且單次 push 超過 3,000 個檔案變更時，系統會略過 build watch paths 直接 build。

3. **`package.json` 裡加註解** — `wrangler.jsonc` 可以寫註解，`package.json` **不行**（嚴格 JSON）。
   加了會在安裝相依套件階段就以 JSON parse error 失敗，錯誤訊息看不出跟註解有關。
   這正好是很好的教學對比點。

---

## 為什麼沒有 `wrangler.example.jsonc`

因為 **Workers Builds 是從 GitHub repo 讀設定檔的**，`wrangler.jsonc` 必須 commit 上去。
一旦把它加進 `.gitignore`、只留一份 example，會發生兩件事的其中之一：

- build 直接停在 `✘ [ERROR] Missing entry-point`
- 或 Cloudflare 啟動 autoconfig 幫你開一個 configuration PR，
  **在你合併它之前每次 build 都會跑兩次建置**，既慢又吃 build 分鐘

而 `name` 其實不需要每個學生都不一樣：Worker 名稱只在**同一個 Cloudflare 帳號**底下要唯一，
每個學生用自己的帳號、自己的子網域（`<name>.<各自的子網域>.workers.dev`），
全班都叫 `cf-worker-demo` 也不會撞。真正必須一致的是
「Dashboard 那格 Worker 名稱」↔「`wrangler.jsonc` 的 `name`」，而 Dashboard 那格在匯入畫面就能直接改。

所以這裡的做法是：**單一份 `wrangler.jsonc` 照常 commit**，在 `name` 上方用醒目註解標成
「這是唯一該由你決定的值，改不改都可以」。

---

## 可以拿來出的變化題

- 改 `not_found_handling` 為 `"404-page"`，加一支 `public/404.html`，觀察打錯網址的行為變化
- 把 `run_worker_first` 拿掉，看 `/api/*` 還會不會進 Worker（會，因為比對不到靜態檔）
- 把 `run_worker_first` 改成 `true`，到 Dashboard 觀察請求數的變化（連 CSS/JS 都開始計費了）
- 在 `src/index.js` 加一支 `/api/echo`，回傳完整的 `request.cf` 物件
- 開 `Settings > Build > Branch control`，勾選非 production branch builds，開一個 PR 看 preview URL

---

## 本機與線上的已知落差（示範時可對照）

| 項目 | `npx wrangler dev`（本機） | 部署後（線上） |
|------|---------------------------|---------------|
| `request.cf` | 讀 `.wrangler/cache/cf.json` 的快照，每次都一樣 | 每個請求的即時值 |
| `cf-ray` header | `null` | `<16 位十六進位>-<資料中心三碼>` |
| `httpProtocol` | HTTP/1.1 | HTTP/2 或 HTTP/3 |
| `tlsVersion` | 有值但語意是假的（本機沒有 TLS） | 真實的 TLS 版本 |
| 時區 | workerd 以 `TZ=UTC` 執行 | 同樣是 UTC |

---

## 常用指令

```bash
npm run dev          # = wrangler dev，本機開發
npm run deploy       # = wrangler deploy，手動部署（本課不走這條，但可示範）
npm run tail         # = wrangler tail，看線上 log（需先 npx wrangler login）
```

---

## 資料來源

頁面上的額度、限制與 Dashboard 操作路徑均取自 Cloudflare 官方文件
（`developers.cloudflare.com` 與 `cloudflare.com/network`），擷取日期 **2026-07-27**。
Cloudflare 的介面與定價會調整，開課前建議快速對照一次官方文件。
