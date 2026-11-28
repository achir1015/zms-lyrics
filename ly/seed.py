"""第一次使用的預設資料：權限功能與角色。"""

# 權限功能：(代號, 名稱, 說明)；等級 0 無、1 查詢、2 維護
FUNCS = [
    ("SONG", "歌曲字幕製作", "等級 1 可開啟、播放自己的歌曲字幕；等級 2 可新增歌曲、語音轉字幕、編輯時間軸與歌詞、刪除"),
    ("FX", "特效與樣式", "等級 1 可套用內建卡拉OK特效；等級 2 可另存自訂特效、編輯進階模板"),
    ("OUT", "輸出", "輸出 ASS／SRT／LRC 字幕檔、合成 KTV 影片（MP4）"),
    ("SHARE", "共用歌曲", "等級 1 可開啟別人分享的歌曲；等級 2 可修改、刪除別人分享的歌曲"),
    ("SYS", "系統管理", "使用者與權限、公司設定、備份還原、版本更新、操作紀錄、MCP 連線設定"),
]
FUNC_NAMES = {f[0]: f[1] for f in FUNCS}
LEVEL_NAMES = {0: "無", 1: "查詢", 2: "維護"}


def _r(**kw):
    return {f[0]: kw.get(f[0], 0) for f in FUNCS}


ROLES = {
    "系統管理員": {f[0]: 2 for f in FUNCS},
    "字幕製作": _r(SONG=2, FX=2, OUT=2, SHARE=1),
    "校稿人員": _r(SONG=2, FX=1, SHARE=2),
    "觀看者": _r(SONG=1, SHARE=1),
}


def seed_all(db, first=False):
    """每次開啟都會補上缺的參考資料（INSERT IGNORE，不覆蓋使用者修改過的內容）。"""
    db.exec("INSERT IGNORE INTO sys_company (id, name) VALUES (1, '')")
