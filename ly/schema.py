"""資料表定義（唯一來源）：建表 SQL 與欄位中文說明。

表名前綴：sys_＝系統（使用者、權限、設定、紀錄）、ly_＝歌詞字幕（歌曲專案、素材、自訂特效、輸出紀錄、個人偏好）。
"""

# (表名, 中文名稱, [(欄位, SQL 型別與屬性, 中文說明)], 其他限制)
TABLES = [
    ("sys_meta", "系統參數", [
        ("k", "VARCHAR(40) NOT NULL PRIMARY KEY", "參數代號"),
        ("v", "TEXT", "參數值")], []),
    ("sys_company", "單位設定（單一公司）", [
        ("id", "INT NOT NULL PRIMARY KEY", "固定 1"),
        ("name", "VARCHAR(120) NOT NULL DEFAULT ''", "公司名稱（字幕檔預設署名）"),
        ("out_dir", "VARCHAR(400) NOT NULL DEFAULT ''", "預設輸出資料夾（空白＝使用者的「文件\\歌詞字幕」）")], []),
    ("sys_user", "使用者", [
        ("uid", "VARCHAR(30) NOT NULL PRIMARY KEY", "帳號"),
        ("name", "VARCHAR(60) NOT NULL", "姓名"),
        ("pw_hash", "VARCHAR(200) NOT NULL", "密碼雜湊（PBKDF2）"),
        ("role", "VARCHAR(30) NOT NULL DEFAULT ''", "角色範本"),
        ("dept", "VARCHAR(30) NOT NULL DEFAULT ''", "部門"),
        ("is_admin", "TINYINT NOT NULL DEFAULT 0", "系統管理員"),
        ("active", "TINYINT NOT NULL DEFAULT 1", "啟用"),
        ("last_login", "DATETIME NULL", "最近登入"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "建立時間")], []),
    ("sys_user_perm", "使用者權限", [
        ("uid", "VARCHAR(30) NOT NULL", "帳號"),
        ("func", "VARCHAR(10) NOT NULL", "功能代號"),
        ("lvl", "TINYINT NOT NULL DEFAULT 0", "等級 0 無、1 查詢、2 維護")], ["PRIMARY KEY (uid, func)"]),
    ("sys_audit_log", "操作紀錄", [
        ("id", "BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "時間"),
        ("uid", "VARCHAR(30) NOT NULL DEFAULT ''", "使用者"),
        ("action", "VARCHAR(30) NOT NULL", "動作"),
        ("target", "VARCHAR(80) NOT NULL DEFAULT ''", "對象"),
        ("detail", "TEXT", "內容")], ["KEY ix_at (at)"]),
    ("ly_project", "歌曲專案（一首歌一份字幕）", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("name", "VARCHAR(120) NOT NULL", "歌名／專案名稱"),
        ("artist", "VARCHAR(120) NOT NULL DEFAULT ''", "演唱者"),
        ("owner", "VARCHAR(30) NOT NULL", "建立人"),
        ("shared", "TINYINT NOT NULL DEFAULT 0", "分享給其他使用者"),
        ("media", "INT NULL", "歌曲（MP3／MP4 等）素材"),
        ("audio", "INT NULL", "從影片取出的聲音（波形與語音辨識用）"),
        ("bg", "INT NULL", "背景圖片素材（輸出 KTV 影片用）"),
        ("duration", "DOUBLE NOT NULL DEFAULT 0", "長度（秒）"),
        ("lines", "INT NOT NULL DEFAULT 0", "字幕行數"),
        ("data", "LONGTEXT", "字幕內容（JSON：ASS 腳本資訊、樣式、字幕行、套用的特效、輸出設定）"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "建立時間"),
        ("updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP", "最後修改")],
     ["KEY ix_owner (owner)"]),
    ("ly_asset", "素材（歌曲、影片、聲音、背景圖、字型）", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("owner", "VARCHAR(30) NOT NULL", "匯入人"),
        ("kind", "VARCHAR(8) NOT NULL", "audio 聲音、video 影片、image 圖片、sub 字幕檔、font 字型、file 其他"),
        ("name", "VARCHAR(200) NOT NULL", "原始檔名"),
        ("path", "VARCHAR(300) NOT NULL", "存放路徑（素材庫內的相對路徑）"),
        ("sha1", "CHAR(40) NOT NULL", "檔案指紋（同一個檔案只存一份）"),
        ("size", "BIGINT NOT NULL DEFAULT 0", "檔案大小"),
        ("width", "INT NOT NULL DEFAULT 0", "寬"),
        ("height", "INT NOT NULL DEFAULT 0", "高"),
        ("duration", "DOUBLE NOT NULL DEFAULT 0", "長度（秒）"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "匯入時間")],
     ["KEY ix_owner (owner)", "KEY ix_sha (sha1)"]),
    ("ly_effect", "自訂特效（以內建特效函數加上自己的參數另存）", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("name", "VARCHAR(60) NOT NULL", "特效名稱（也是函數名稱）"),
        ("base", "VARCHAR(40) NOT NULL", "根據的內建特效"),
        ("params", "TEXT", "參數（JSON）"),
        ("template", "TEXT", "進階：卡拉OK模板行（空白＝用內建特效）"),
        ("owner", "VARCHAR(30) NOT NULL", "建立人"),
        ("shared", "TINYINT NOT NULL DEFAULT 1", "其他使用者也能用"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "建立時間")], ["KEY ix_owner (owner)"]),
    ("ly_export", "輸出紀錄", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("project_id", "INT NOT NULL", "歌曲專案"),
        ("uid", "VARCHAR(30) NOT NULL", "輸出人"),
        ("fmt", "VARCHAR(10) NOT NULL", "格式：ass、srt、lrc、txt、mp4"),
        ("path", "VARCHAR(400) NOT NULL DEFAULT ''", "輸出位置"),
        ("size", "BIGINT NOT NULL DEFAULT 0", "大小"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "輸出時間")], ["KEY ix_proj (project_id)"]),
    ("ly_pref", "個人偏好（介面、辨識模型、教學是否看過）", [
        ("uid", "VARCHAR(30) NOT NULL PRIMARY KEY", "帳號"),
        ("data", "TEXT", "設定（JSON）")], []),
]


def ddl():
    out = []
    for name, title, cols, extra in TABLES:
        body = ["  `%s` %s COMMENT '%s'" % (c, t, d.replace("'", "''").replace("\\", "\\\\")) for c, t, d in cols]
        body += ["  " + x for x in extra]
        out.append("CREATE TABLE IF NOT EXISTS `%s` (\n%s\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 "
                   "COLLATE=utf8mb4_unicode_ci COMMENT='%s'" % (name, ",\n".join(body), title))
    return out
