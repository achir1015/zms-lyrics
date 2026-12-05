# 資料助秘歌詞字幕編輯
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/f9d542e8-ff1d-464b-9918-f3e1740ca402" />
<img width="1918" height="1079" alt="image" src="https://github.com/user-attachments/assets/87afe332-5e47-4260-b75b-e1e3e9e16193" />
<img width="1918" height="1079" alt="image" src="https://github.com/user-attachments/assets/98bb23d0-57cf-4a95-b471-ba8a187e81c1" />
<img width="1919" height="1079" alt="image" src="https://github.com/user-attachments/assets/79b715cf-6d54-4d02-9f34-0eda022fef1f" />




https://github.com/user-attachments/assets/ec5e23c9-5a79-403f-8373-6d051679669c



https://github.com/user-attachments/assets/6d7e7368-8ce9-47c3-a19c-8eb4dd238acd




https://github.com/user-attachments/assets/2cfa0cf0-7b31-40fe-9dcc-224c45345975



把歌曲（MP3／MP4）做成卡拉OK歌詞字幕：**語音轉字幕 → 依波形細調 → 點一下套用卡拉OK特效 → 輸出 ASS／SRT／LRC 或 KTV 影片**。
功能參考 [Aegisub](https://aegisub.org/) 3.5.1，全部繁體中文，複雜的「自動化／卡拉OK模板」改成**用函數名稱啟動**，不用寫語法。
說明
開發：吳玉柱 先生 與 Claude AI Opus 5.5

## 特色

- **語音轉字幕（免費、離線）**：本機 faster-whisper（只用 CPU），每個字都有時間；貼上正確歌詞會自動對齊（辨識錯字也沒關係）；簡體自動轉繁體。
- **依波形細調（AI）**：分析人聲頻帶的起音點，把每個字的開始對準歌聲，句尾對到聲音結束。
- **AI 分離人聲（純人聲音軌）**：伴奏太大聲時，用 UVR5 的 MDX-Net「Kim_Vocal_2」模型把歌聲分離出來（onnxruntime-web，只用處理器、不用顯示卡；第一次下載約 67 MB），波形／頻譜可切換「原音／純人聲」。
- **句尾對齊人聲**：每一句的卡拉OK動畫在歌手唱完的那一刻完成，不會跟著後面的音樂繼續跑（有純人聲音軌最準；沒有時限制最後一個字的長度）；語音轉字幕、打拍子、依波形細調後自動套用。按 **D／W** 聽句尾前／後 0.5 秒確認（同 Aegisub）。
- **歌名片頭**：歌曲前 5 秒在畫面中央顯示歌名（字自動放大到約整個畫面寬、置中），下一行「作詞：登入者姓名」（字型大小 180，可選擇顯示或不顯示），有淡入淡出與放大動畫；打開歌曲自動加上，「字幕 → 歌名片頭」可改歌名、作詞、秒數、大小或關掉。預覽、ASS 檔、KTV 影片都有，不受卡拉OK特效影響。
- **六個平台互傳作品**：Windows、Mac、線上版、iPhone／iPad、Android 任兩台之間互相取作品（不能自己連自己）。被動方按「讓別人取我的作品」顯示亂數配對碼，或自訂群組碼讓好幾台一起等；主動方按「取別人的作品」輸入碼、選一台裝置、勾選作品，就傳到這台。一首作品的字幕、特效、歌曲音樂／影片、背景圖片、AI 純人聲音軌一起傳，有全部與單首進度條、已完成項目清單。用 WebRTC（PeerJS）直接在兩台之間傳，不經過雲端。
- **段落風景照片（內建圖庫）**：內建 60 張台灣著名風景區照片（Wikimedia Commons 自由授權，見 [docs/圖庫照片來源與授權.md](docs/圖庫照片來源與授權.md)），依歌曲段落自動配一張當背景（同一首歌不重複），照片會慢慢推近或平移，段落之間有 16 種轉場（淡入淡出、擦除、推移、圓形展開、時鐘掃過…）；可換一張、從圖庫自己挑、指定轉場。預覽和輸出 KTV 影片（電腦版、線上版、手機版）都一樣。
- **跟著音樂打拍子對時**（手機、平板點畫面上的小白球，電腦按空白鍵）、貼上歌詞平均分配、波形上拖曳句子邊界與音節分隔線（Aegisub 卡拉OK模式）。
- **樣式**：字型、大小、粗細（細／一般／中等／粗／特粗）、斜體、顏色、外框、陰影，擺放位置九宮格（上中下 × 左中右）＋離邊緣距離。
- **30 種卡拉OK特效函數**：經典填色、KTV掃光、彈跳、霓虹燈、發光、彩虹、波浪、震動、打字機、依序飛入、唱完散開、愛心飄飄、雪花、下雨…。點一下套用並播放；或在「ƒ 函數指令」打 `彈跳(高度=30, 唱過顏色=粉紅)`。
- **相容 Aegisub 模板**：內建 Aegisub 原版 `kara-templater.lua`＋`karaskel`，用 fengari（Lua 5.3）執行，網路上的 Lua 特效範本（.ass）可以「匯入特效範本檔」變成一個函數、一鍵套用。
- **預覽＝成品**：預覽用 libass（JASSUB）即時繪製；輸出 KTV 影片用 FFmpeg＋libass 把特效燒進 MP4。
- **AI 助理（MCP）**：`ZMSLyricsMCP.exe` 讓 Claude 等 AI 助理呼叫 `apply_effect`、`transcribe`、`preview_frame`、`export_video`… 共 22 個工具，動畫直接在程式畫面播放。
- 雙語字幕、KTV 雙行交錯、樣式管理員、時間平移、自動前導、清除／清理標籤、選取重疊、尋找取代。
- MariaDB 資料庫、使用者與權限（歌曲字幕製作、特效與樣式、輸出、共用歌曲、系統管理）、操作紀錄、備份還原。
- 程式內版本更新、語音動態教學（真人聲：IndexTTS 照真人錄音樣本產生）。

## 平台

| 平台 | 下載／使用 |
|---|---|
| Windows 11 | [ZMSLyrics-Setup-1.2.3.exe](https://github.com/achir1015/zms-lyrics/releases/latest)（安裝後桌面有捷徑，程式內可檢查更新） |
| macOS（Intel／Apple 晶片） | [ZMSLyrics-1.2.3-mac.dmg](https://github.com/achir1015/zms-lyrics/releases/latest)（已簽章與公證） |
| 線上版（瀏覽器） | https://achir1015.github.io/zms-lyrics/ （資料只存在自己的瀏覽器；語音辨識用瀏覽器內的 Whisper；KTV 影片用即時錄製） |
| iPhone／iPad | 線上安裝頁 https://achir1015.github.io/zms-lyrics/ios/ （限登記過的裝置；iPad 直放、橫放都可以用） |
| Android | [ZMSLyrics-1.2.3-android.apk](https://github.com/achir1015/zms-lyrics/releases/latest) |

各平台差異：電腦版有 MariaDB 使用者權限、系統字型、FFmpeg 高畫質輸出與 MCP；線上版與手機版是單人使用、資料存在裝置裡，內建 Noto Sans TC 五種粗細，也可以匯入自己的字型檔。

## 版本紀錄

| 版本 | 日期 | 內容 |
|---|---|---|
| 1.2.3 | 2026-12-05 | 新建立的歌詞（貼上歌詞、打拍子、語音辨識、平均分配）一律用 **Default** 樣式，不會再變成片頭歌名／作詞的樣式。打拍子對時的小白球下方新增**捲動的人聲波形**：紅線是現在，波形碰到紅線就是開始唱，看得出每句的開始位置（有做「AI 分離人聲」時只顯示純人聲）。**段落風景照片更順**：照片先在背景讀好、讀失敗會自動重試，換段時不再黑畫面或出不來；預覽不再每一格重算時間軸，手機不會變鈍。 |
| 1.2.2 | 2026-12-04 | 手機、平板**點字微調**：波形下面列出這一句的每個字（大按鈕），點一個字就在波形上出現那個字的橘色區塊，用十字鍵 ▲加寬 ▼縮短 ◀▶左右移，中間紅色圓鈕完成；每按一下自動存檔，直接點下一個字也會先存好。另有上一個字／下一個字、播放這個字、播放這一句。段落風景照片改成**每 2 句換一張**（40 句的歌約 20 張，可選每 1～6 句或只依段落；舊作品打開時自動改，原本挑好的照片保留）；預覽右上角新增「🖼 這段照片」按鈕，臨時換照片、照片動畫、轉場，可播放這段、上一段／下一段。 |
| 1.2.1 | 2026-12-03 | 語音動態教學全部 36 句改成**真人聲**（IndexTTS-2.5 照真人錄音樣本產生，台灣口音），不再是電腦合成的機器人聲；新增的「六個平台互傳作品」一課也有語音了。 |
| 1.2.0 | 2026-12-03 | **六個平台互傳作品**（首頁「📡 互傳作品」、檔案選單）：任兩台之間由主動方取被動方的作品；亂數配對碼或群組碼（一個主動方、多個被動方）；進度條與已完成項目；語音教學新增一課。 |
| 1.1.2 | 2026-12-03 | 手機（Android／iPhone）版面修正：面板不再自己捲動，整頁一路往下滑不會卡住；字幕格像 Excel 凍結窗格（標題列固定在上，「#」和「文字」固定在左，其他欄左右滑）；波形工具列按鈕不再擠成直排、波形加高；選單排成兩排，「檢視」「說明」不用左右滑才找得到；歌詞文字框依內容自動長高；滑動字幕列不會再誤選到別列。點選一列後，直接在那一列的「樣式」格就能下拉選樣式（電腦版也有；選了好幾列會一起改），手機上「樣式」欄緊接在「文字」旁邊。 |
| 1.1.1 | 2026-12-01 | 歌名片頭的「作詞」這一行可以選擇顯示或不顯示（「字幕 → 歌名片頭」勾選；函數指令 `歌名片頭(顯示作詞=否)`），不顯示時歌名置中在畫面正中間。 |
| 1.1.0 | 2026-12-01 | **歌名片頭**：歌曲前 5 秒畫面中央顯示歌名（約整個畫面寬、置中）＋下一行「作詞：登入者姓名」（大小 180）；打開歌曲自動加上，可在「字幕 → 歌名片頭」調整或關掉；改歌名時片頭跟著換。 |
| 1.0.9 | 2026-12-01 | **段落風景照片**：內建台灣著名風景區 60 張圖庫，依歌曲段落自動換一張當背景（不重複），Ken Burns 動態＋段落轉場，字幕下方自動調暗比較清楚；「預覽」選單 →「段落風景照片」可換照片、選轉場；輸出 KTV 影片也帶照片（電腦版逐格繪製交給 FFmpeg，和預覽一致）。 |
| 1.0.8 | 2026-12-01 | **修正 Intel 晶片 Mac 打開歌曲一秒後畫面變白**：macOS 的 WebKit 跑字幕繪圖（libass）的 WebAssembly 會當掉，Intel Mac 電腦版自動改用 JASSUB 官方純 JavaScript 版繪製預覽（畫面相同）；Apple 晶片 Mac 與其他平台不變。 |
| 1.0.7 | 2026-12-01 | **Android 也能直接收歌**：在「資料助秘Suno歌詞產生器」1.2.4 Android 版按「送到歌詞字幕編輯」，會自動打開這個 App 並建成新歌曲（MP3＋卡拉OK字幕）。 |
| 1.0.6 | 2026-12-01 | **iPhone／iPad 可直接收歌**：在「資料助秘Suno歌詞產生器」1.2.3 的歌曲卡按「送到歌詞字幕編輯」，會自動打開這個 App，把 MP3＋卡拉OK字幕建成新歌曲並打開（和電腦版送歌相同，不必手動分享檔案）。 |
| 1.0.5 | 2026-11-30 | （和 1.0.4 一起發佈）新增 MCP 工具 import_song：**不用登入、不用打開畫面**就能把 MP3／MP4＋卡拉OK字幕建成歌曲（歸到最近登入的帳號，打開時字幕自動讀入；已登入會直接打開）——「資料助秘Suno歌詞產生器」1.2.2 起送歌過來不必先登入。 |
| 1.0.4 | 2026-11-30 | 波形下方加捲軸（拖曳滑塊或點捲軸任一處跳過去）；波形空白處按住拖曳＝左右平移（只點一下仍是跳到該時間）；手機、平板一根手指左右滑；滾輪不會再捲過歌曲結尾。配合「資料助秘Suno歌詞產生器」送來的之一、之二卡拉OK字幕。 |
| 1.0.3 | 2026-11-29 | 新增「AI 分離人聲」（純人聲音軌，同 UVR5 Kim_Vocal_2）與「句尾對齊人聲」：每句卡拉OK動畫在人聲停的時候完成，不再跟著音樂跑；波形工具列加「人聲」切換、頻譜亮度、D／W 聽句尾前後 0.5 秒；各平台開啟跨來源隔離（多執行緒）。 |
| 1.0.2 | 2026-11-29 | 手機、平板（Android、iPhone、iPad）的「打拍子對時」改成點畫面上的小白球，不必用空白鍵；另有「↶ 上一句」按鈕，並顯示已點幾句（Android 點一下會輕震動）。電腦一樣可以按空白鍵。 |
| 1.0.1 | 2026-11-28 | 六個平台都完成實機測試後的修正：iPad 標題列不再被狀態列蓋住、直放時選單排成一行；Android 匯入影片後預覽區不再出現灰色大播放圖示；歌曲清單的「句數」只算歌詞（不算特效產生的行）；語音辨識模型說明文字整理。 |
| 1.0.0 | 2026-11-28 | 第一版：Windows、macOS、線上版、iPhone／iPad、Android 六個平台。 |

## 開發

```powershell
python -m venv .venv
.venv\Scripts\pip install pywebview==6.2.1 pymysql certifi faster-whisper opencc-python-reimplemented numpy pyinstaller pillow
.venv\Scripts\python main.py --web 8740      # 瀏覽器開 http://127.0.0.1:8740/?k=dev
.venv\Scripts\python main.py                 # 桌面視窗
node tests\engine_test.js                     # 特效引擎測試（30 個特效、函數指令、格式轉換）
node tests\lua_test.js                        # Aegisub 原版 Lua 模板引擎測試
.venv\Scripts\python tests\mcp_test.py        # MCP 端到端測試（程式要開著並登入）
.venv\Scripts\python tools\build_windows.py   # 建置安裝檔
.venv\Scripts\python tools\make_pages.py      # 線上版 → site/（GitHub Pages 由 .github/workflows/pages.yml 自動部署）
.venv\Scripts\python android\build.py         # Android APK（金鑰 android/zmslyrics.jks 只在本機，不進 git）
bash tools/build_macos.sh                     # macOS（在 Mac 上；簽章公證用 tools/mac_in_terminal.sh）
bash ios/build-ipa.sh                         # iPhone／iPad .ipa（在 Mac 的終端機視窗執行）
```

`packaging/mariadb`（MariaDB 10.11 最小檔案）與 `packaging/ffmpeg`（含 libass 的 FFmpeg）不放在 git 裡。

## 授權與致謝

- 卡拉OK模板執行器、karaskel：Aegisub（BSD 授權，見 `web/lib/aegisub-lua/Aegisub-license.txt`）
- 內建圖庫照片：Wikimedia Commons 各作者（CC BY／CC BY-SA／CC0／公眾領域），逐張列在 `docs/圖庫照片來源與授權.md` 與程式內「照片來源與授權」
- 人聲分離模型：Kim_Vocal_2（Ultimate Vocal Remover 社群的 MDX-Net 模型，從 Hugging Face `diarizeapp/uvr-kim-vocal-2` 下載，Apache-2.0）、onnxruntime-web（MIT）
- libass／JASSUB（ISC、MIT 等，見 `web/lib/jassub/`）、fengari（MIT）、PeerJS（MIT，`web/lib/peerjs/`）、faster-whisper（MIT）、OpenCC（Apache 2.0）、FFmpeg（GPL）、MariaDB（GPL）、Noto Sans TC（OFL）
- Aegisub 功能清單由官方安裝檔逆向擷取整理：`docs/reverse/Aegisub內定功能清單.md`
