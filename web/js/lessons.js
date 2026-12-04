/* 語音動態教學內容（畫面與 tools/make_voice.py 共用；文字裡不要用半形引號）。
 * sel＝要框起來的畫面元素；do＝先切到哪個畫面（home 歌曲清單、editor 編輯畫面、tab:fx 特效分頁…） */
window.LY_LESSONS = [
  { id: 'intro', title: '認識畫面', desc: '歌曲清單、編輯畫面各區塊在做什麼', steps: [
    { sel: '#home .home-steps', do: 'home', say: '嗨，我是小柯！歌詞字幕編輯只要五個步驟：載入歌曲、語音轉字幕、波形細調、選卡拉OK特效，最後輸出字幕或KTV影片。' },
    { sel: '#btn-new', do: 'home', say: '按這裡新增歌曲，MP3 或 MP4 都可以。影片會自動取出聲音，給波形和語音辨識使用。' },
    { sel: '#btn-sample', do: 'home', say: '第一次使用，可以先建立示範歌曲小星星，裡面已經有卡拉OK字幕，馬上就能玩特效。' },
    { sel: '#pv-stage', do: 'editor', say: '進到編輯畫面，左上是預覽。字幕特效用和輸出影片一樣的引擎即時畫出來，看到什麼就輸出什麼。' },
    { sel: '#side-tabs', do: 'editor', say: '右邊有四個分頁：特效、歌詞與時間、樣式，還有工具。' },
    { sel: '#wave-wrap', do: 'editor', say: '中間是聲音的波形。紅線是這一句的開始，藍線是結束，黃線是每個字的分界，都可以用滑鼠拖曳。' },
    { sel: '#grid-wrap', do: 'editor', say: '最下面是字幕格，一行就是一句。點一下選取，按上下鍵換句，按 R 播放目前這一句。' },
    { sel: '#menubar', do: 'editor', say: '上方選單和 Aegisub 一樣有檔案、編輯、字幕、時間、音訊、自動化，全部都是繁體中文。' },
  ] },
  { id: 'asr', title: '語音轉字幕', desc: '電腦自動聽歌聲寫出歌詞和每個字的時間', steps: [
    { sel: '#side-tabs [data-tab=lyrics]', do: 'tab:lyrics', say: '打開歌詞與時間分頁。' },
    { sel: '#pane-lyrics', do: 'tab:lyrics', say: '按語音轉字幕，電腦會用免費的本機語音辨識聽歌聲，產生每個字都有時間的卡拉OK字幕，不用上傳歌曲。' },
    { sel: '#pane-lyrics', do: 'tab:lyrics', say: '如果手上有正確的歌詞，一起貼進去，辨識出來的時間會對齊到正確的字，錯字也不用擔心。' },
    { sel: '#pane-lyrics', do: 'tab:lyrics', say: '也可以用打拍子對時：歌曲播放時，每一句開始唱就點一下小白球，用電腦的話按空白鍵也可以，簡單又準確。' },
  ] },
  { id: 'timing', title: '波形與時間細調', desc: '拖曳句子和音節、AI 依波形自動細調', steps: [
    { sel: '#wave', do: 'editor', say: '在波形上點一下會跳到那個時間，連點兩下從那裡開始播放。滾輪可以左右捲動，按住 Ctrl 加滾輪可以放大縮小。' },
    { sel: '#kbar', do: 'editor', say: '下面這條是卡拉OK音節列，每一格是一個字。點一下播放那個字，拖曳格子中間的分隔線調整每個字的長短，按右鍵可以合併或拆開。' },
    { sel: '#menubar [data-menu=時間]', do: 'editor', say: '時間選單裡的依波形細調，會分析歌聲的起音點，把每個字自動對準，句尾也會對到聲音結束的地方。不滿意按 Ctrl Z 就能復原。' },
    { sel: '#pane-lyrics', do: 'tab:lyrics', say: '伴奏太大聲、蓋過人聲的時候，先按 AI 分離人聲，把歌聲單獨分離出來，再按句尾對齊人聲。每一句的卡拉OK動畫就會在歌手唱完的那一刻完成，不會跟著後面的音樂繼續跑。' },
    { sel: '#wv-tail', do: 'editor', say: '最後用耳朵確認：按 D 聽句尾前半秒，應該聽得到最後一個字的尾音；按 W 聽句尾後半秒，應該只剩音樂或安靜。波形工具列的人聲按鈕可以切換看純人聲。' },
    { sel: '#kbar', do: 'editor', say: '用手機或平板的時候，手指不容易點到黃線。波形下面會列出這一句的每個字，點一個字，波形上就出現那個字的橘色區塊，旁邊有十字鍵：上是加寬，下是縮短，左右是移動這個字。每按一下都會自動存檔，調好了按中間的紅色圓鈕完成。' },
  ] },
  { id: 'fx', title: '套用卡拉OK特效', desc: '點一下就套用、調參數、函數名稱', steps: [
    { sel: '#side-tabs [data-tab=fx]', do: 'tab:fx', say: '打開特效分頁，這裡有三十多種卡拉OK特效：經典填色、KTV掃光、彈跳、霓虹燈、雪花、下雨，還有愛心飄飄。' },
    { sel: '#pane-fx .fx-grid', do: 'tab:fx', say: '點一下特效就會套用，並且馬上播放目前這一句給你看。不用寫任何語法。' },
    { sel: '#pane-fx .fx-detail', do: 'tab:fx', say: '下面可以調整顏色、高度、速度這些參數，改完會自動重新套用。滿意的話可以另存成我的特效。' },
    { sel: '#pane-fx .fx-fn', do: 'tab:fx', say: '這一行就是這個特效的函數名稱。把它打在最下面的函數指令框，例如彈跳，括號，高度等於三十，按執行，一樣可以套用。' },
    { sel: '#cmdbar', do: 'tab:fx', say: '函數指令框也能執行工具，例如時間平移、自動前導、雙語字幕、清除特效。打一個字就會出現提示。' },
  ] },
  { id: 'template', title: '匯入網路特效範本', desc: '雪花、下雨、荷花這類 Aegisub 範本一鍵套用', steps: [
    { sel: '#menubar [data-menu=自動化]', do: 'tab:fx', say: '網路上很多人分享 Aegisub 的特效範本，例如雪花、下雨、荷花。以前要把模板行一行一行複製貼上，現在不用了。' },
    { sel: '#pane-fx .fx-cats', do: 'tab:fx:我的特效', say: '在我的特效按匯入特效範本檔，選那個點 ass 的檔案，取個名字，它就變成一個函數，點一下就套用到你的歌。' },
    { sel: '#grid-wrap', do: 'tab:fx', say: '範本會用 Aegisub 原版的卡拉OK模板執行器來跑，Lua 寫的程式碼完全相容。進階的人也可以在字幕格直接看到、修改模板行。' },
  ] },
  { id: 'style', title: '樣式與雙語字幕', desc: '字型、顏色、位置；中英對照', steps: [
    { sel: '#side-tabs [data-tab=style]', do: 'tab:style', say: '樣式分頁可以改字型、大小、顏色、外框、陰影和位置。主要色是唱過的顏色，未唱色是還沒唱到的顏色。' },
    { sel: '#pane-style', do: 'tab:style', say: '要做雙語字幕，按雙語按鈕，會建立第二語言的樣式並複製整份時間軸，再把翻譯貼進去，上下位置會自動排好不會重疊。' },
    { sel: '#menubar [data-menu=字幕]', do: 'editor', say: '每首歌一開始的五秒，畫面中央會自動顯示歌名，字放大到大約整個畫面寬，下面一行是作詞者的名字。要改歌名、作詞者、顯示秒數或字的大小，或是不想顯示，到字幕選單的歌名片頭設定。' },
  ] },
  { id: 'export', title: '輸出字幕與 KTV 影片', desc: 'ASS、SRT、LRC 或直接輸出 MP4', steps: [
    { sel: '#menubar [data-menu=檔案]', do: 'editor', say: '檔案選單的輸出字幕檔，可以存成 ASS、SRT、LRC 或純文字。剪輯軟體不支援 ASS 特效的話，就用輸出 KTV 影片。' },
    { sel: '#pv-stage', do: 'editor', say: '輸出 KTV 影片會把特效直接燒進 MP4，背景可以用原本的影片、圖片或純色，YouTube 和任何播放器都能用。' },
    { sel: '#menubar [data-menu=預覽]', do: 'editor', say: '預覽選單的段落風景照片，會依歌曲的段落，自動從內建的六十張台灣風景照片挑一張當背景，同一首歌不重複。照片會慢慢推近或平移，段落之間有轉場動畫，字幕、照片和歌曲就搭配在一起了。不喜歡哪一張，可以換一張或自己從圖庫挑。' },
  ] },
  { id: 'xfer', title: '六個平台互傳作品', desc: '電腦、手機、平板、線上版之間互相取作品', steps: [
    { sel: '#btn-xfer', do: 'home', say: '按互傳作品，就能在 Windows、Mac、線上版、iPhone、iPad 和 Android 之間互相傳作品。兩台都要連上網路，作品直接在兩台之間傳，不經過雲端。' },
    { sel: '#btn-xfer', do: 'home', say: '有作品的那一台，選讓別人取我的作品，畫面會出現一組配對碼。也可以自己訂一個群組碼，讓好幾台一起等。' },
    { sel: '#btn-xfer', do: 'home', say: '要拿作品的那一台，選取別人的作品，輸入配對碼，點一台裝置，勾選作品，再按傳到這台。畫面會顯示進度條和已完成的項目，傳完就在我的歌曲裡了。' },
  ] },
  { id: 'mcp', title: 'AI 助理（MCP）', desc: '讓 Claude 用函數名稱幫你做字幕', steps: [
    { sel: '#ed-user', do: 'editor', say: '在使用者選單的 AI 助理設定，可以把本程式接到 Claude。之後只要跟 Claude 說，幫我做粉紅色彈跳的卡拉OK，它就會呼叫這些函數，你會在預覽畫面直接看到動畫。' },
    { sel: '#btn-guide', do: 'editor', say: '教學就到這裡！隨時可以按這個按鈕再聽一次。祝你做出漂亮的歌詞字幕！' },
  ] },
];
