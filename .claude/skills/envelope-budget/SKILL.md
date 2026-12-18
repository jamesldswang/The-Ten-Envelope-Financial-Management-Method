---
name: envelope-budget
description: 維護、除錯與擴充「信封理財」PWA（十個信封理財法）：記帳、用說的記帳（voice.js 口語解析）、信封分配、Google 試算表同步（apps-script.gs）、記帳人、備份匯入，以及測試與發版流程。使用者回報記帳、語音、同步問題，或要求改功能、改畫面、發新版本時使用。
---

# 信封理財 維護指南

純網頁 PWA：原生 JS，沒有框架、沒有建置步驟、沒有相依套件。資料在瀏覽器的 localStorage，可選擇同步到使用者自己的 Google 試算表。推到 `main` 就是上線（GitHub Pages）。

## 檔案

| 檔案 | 重點 |
|---|---|
| `index.html` | 全部畫面與樣式；三頁 `#pageBudget`（記帳）、`#pageSetup`（分配）、`#pageSet`（設定）；顏色用 `:root` 變數，有深色模式 |
| `app.js` | 全部行為，依 `// ----------` 標題分段：資料 → 記帳人 → 提示／復原 → 月份與統計 → 畫面 → 記帳 → 用說的記帳 → 分配 → 設定 → 同步 → 啟動 |
| `voice.js` | `EnvelopeVoice.parse(文字, 今天)` 口語解析、`extraEnv(品項)` 補充歸類；瀏覽器和 Node 共用，不碰畫面 |
| `pay.js` | `EnvelopePay`：支付方式的格式與合併（`mergePays`）、信用卡帳單期間（`cycle`、`bills`）；不碰畫面 |
| `apps-script.gs` | 使用者自己貼到試算表部署的同步程式；`applyOps_` 等純資料邏輯也被 smoke 測試直接拿來用 |
| `sw.js` | 離線快取；新增檔案要加進 `FILES` |
| `tools/make_excel.py` | 獨立的 Excel 記帳本產生程式，和 App 不相連 |

## 資料規則（改之前先看）

- 主資料 `envelope-budget`：`income / incomes / envelopes / months / tx / items / deleted / setupAt`。讀入一律經過 `normBudget`，新欄位在那裡補預設值，舊資料和舊備份都要能讀。
- 內建信封 id 固定 `e1`～`e10`，名稱可改；`e10` 是儲蓄，記的是「存入」，不算花費。
- 自己新增的信封 id 是 `x` 開頭，`type: 'save'` 是存錢型（判斷一律用 `isSave(id)`，不要只比 `e10`）。順序和格式只由 `normEnvs` 決定，兩邊不一致會一直重送同步。
- 自己新增的信封只會 `hidden`，不會真的刪掉；合併兩份分配時用 `keepEnvs` 補上對方有的。列出某個月的信封用 `monthEnvs`，選單用 `shownEnvs`。
- 「什一奉獻」（`xtithe`）是預設會有的第 11 個，走自己新增信封的規則，由 `addTithe` 補上；不要放進 `normEnvs`，不然兩邊都會有、永遠不會上傳到試算表。
- 信封不能同名：試算表明細是用名稱認信封。
- `months[YYYY-MM]` 是那個月的預算快照，第一次記帳時由 `pinMonth` 鎖定；改分配只影響正在看的月份和以後。
- 收入是每月設定，不是一筆一筆的紀錄，所以用說的記帳遇到收入預設不記。
- 改資料一律用 `withUndo(訊息, fn)`：負責存檔、重畫、觸發同步和「復原」。
- 只存在這台、不進備份也不同步：`envelope-budget-sync`（網址和密碼）、`envelope-budget-base`、`envelope-budget-me`（我的名字）、`envelope-budget-last`（上次成功同步的試算表網址）。

## 同步

`base` 是上次同步後試算表的狀態；`diffOps(base, 現在)` 算出變更送出，再拿回完整狀態。一般功能只要改 `data`，不用自己處理同步。

- **不能蓋掉家裡的設定**：要送 `settings`／`months` 前先讀試算表，經過 `protectHome`。第一次連線一律用試算表的分配。
- **不能混到兩家的帳**：這台有帳、`lastUrl` 又和要連的網址不同時，先只讀試算表，讓使用者選「合併」或「換成那一份」。「換成」要先離開原本的試算表再清空，而且不能復原。
- **清空全部會同步出去**：連著試算表時要先選範圍；「只清這台」一定要先 `disconnectSheet()` 再清，順序反了就會刪到試算表。
- `setupAt` 比較新的分配設定才會贏；復原分配時要給新的 `setupAt`。
- **新舊版會並存**：使用者不一定馬上重新部署 `apps-script.gs`，家人的 App 也可能還是舊版。tx 加欄位時，比照 `by`：伺服器回傳支援旗標（`people`），舊伺服器時名字留在本機、不重複上傳；伺服器收到沒有該欄位的舊 App 變更時，保留原值。
- 試算表有自己新增的信封時，沒送 `envs: true` 的舊版 App 會被 `handle_` 擋下；不擋的話，它會把那些帳改歸到別的信封。伺服器回傳的 `envs` 旗標代表支援。
- 改了 `apps-script.gs`，發版說明一定要寫：貼上新版、把 `KEY` 改回原本的密碼、發布新版本。能不改就不改。
- 試算表版面：A～G 是明細（E 編號隱藏、F 記帳人、G 支付），H 起是每月總表（收入、預算、花費、剩餘、每人花費、支付方式、信用卡扣款）。動到欄位時，公式裡的欄名要一起改。
- 網址、密碼、家人的帳目是私人資料，不要寫進程式、測試、紀錄或 commit。

## 支付方式與信用卡

- `data.pays` 每一項各自帶 `at`（修改時間），合併時同一個 id 用比較新的；改任何欄位都要更新 `at`（用 `editPay`），只隱藏、不真的刪。內建 `p1`～`p4`，自己加的是 `y` 開頭。`DEFAULTS` 和 `apps-script.gs` 的 `DEFAULT_PAYS` 要一樣。
- `tx.pay` 是支付 id，以前的帳可能沒有。伺服器旗標是 `payOk`，不支援時留在本機、不重送。
- 刷卡當天就算花費，扣款日不記帳；帳單只是把刷過的加總。不要做成扣款時再產生一筆，會重複算。
- 口語的規則在 `voice.js` 的 `payRules`：信用卡要有「刷／用／卡」或單獨說才算，免得「國泰醫院」被當成刷國泰。

## 圖表

- 長按（`onLongPress`）信封名稱（`envTrend`：近 6 個月和品項排行）或月份（`monthPie`：圓餅圖）→ `openPie`；`pieOf` 記住正在看哪個，資料變動時 `renderAll` 會一起重畫。
- 顏色 `--c1`～`--c8` 的順序驗證過色盲分辨度，不要調換或加第 9 個；超過 8 個信封就合成「其他」（超支的優先單獨顯示，不要被合掉）。月份圖的紅圈是預算：角度＝預算佔比、半徑＝用掉幾成，最多畫到 130%。每一塊的名稱和金額一定要同時列在清單。

## 用說的記帳

- 流程：麥克風／鍵盤麥克風／打字 → `#vText` → `EnvelopeVoice.parse` → 清單給使用者確認 → 一次 `withUndo` 記下。不要改成不確認就記。
- 修「聽對了但拆錯」：先在 `test/voice.test.js` 加那一句和預期結果，再改 `voice.js`。
  - 名稱裡有數字被當成金額 → 加到 `KEEP`
  - 數量被當成金額 → `MEASURE`；收入判斷 → `INCOME_WORDS`
  - 品項歸錯信封 → `app.js` 的 `DEFAULT_ITEMS`（會出現在輸入建議）或 `voice.js` 的 `EXTRA`（不會出現在建議）。避免加單字的常見字，例如「水」會誤中「薪水」、「油」會誤中「油漆」
- 麥克風：`rec` 是正在聽的辨識器，停止後晚到的結果不收；Android 不用 `continuous`，會重複送出同一句。
- 整批先問支付：`vStart` → `askPay` 出聲問 → `vAnswer` → `micBegin` 說「開始記帳」→ 聽。出聲時一定不能同時聽（`talk` 和 `rec` 不會同時有），不然會聽到自己的聲音。這批的付法放 `vPayAll`，不要塞進文字框。
- 語音服務可能一直不給 `isFinal`、也不通知結束：還沒收的字在 `micRest`，`micGuard` 到時間就收下並換新的辨識器。使用者停止要用 `micEnd`（會收下），`micStop` 會丟掉。
- 無頭瀏覽器測不了真正的麥克風，改到 `micStart` 後要請使用者在手機實測。

## 測試

```
node test/run.mjs
```

會跑口語解析、Apps Script 和介面冒煙測試（無頭 Chrome）。全部通過才算完成。修 bug 先加一個會失敗的測試。smoke 會清掉測試網址的 localStorage，不會動到正式網址的資料。畫面有改就再看手機寬度（約 390px）的深淺色。

## 發版

1. 版本號改兩處：`app.js` 的 `VERSION`、`sw.js` 的 `CACHE`。沒改 `sw.js`，已安裝的 App 不會更新。
2. `CHANGELOG.md` 最上面加一段 `## vX.Y.Z — 日期`；功能有變就同步 `README.md`。
3. 跑 `node test/run.mjs`。
4. 使用者同意後才 commit、push `main`（推上去就上線）。commit 標題：`信封理財 vX.Y.Z：一句話說明`。
5. `gh release create vX.Y.Z --target <commit> --title "信封理財 vX.Y.Z"`，內容用 CHANGELOG 那一段，最後附上 App 網址。
6. 確認線上的 `sw.js` 已是新版本號。

## 風格

- 介面、註解、文件一律繁體中文（台灣用語），句子短、口語，告訴使用者下一步怎麼做。
- 沿用現有寫法：原生 JS、不加套件。使用者輸入放進 HTML 前一律用 `esc()`。
