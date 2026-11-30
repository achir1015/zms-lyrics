"""服務層：素材庫、歌曲專案、自訂特效、輸出紀錄、個人偏好。

規則都在這裡檢查（畫面只負責顯示），日後手機版透過 API 也共用同一套。
"""
import hashlib
import json
import os
import shutil
import struct
import tempfile

from . import media
from .core import Base, BizError
from .settings import data_dir

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".gif", ".webp", ".jfif"}
VIDEO_EXT = {".mp4", ".m4v", ".webm", ".mov", ".mkv", ".avi", ".wmv", ".flv", ".ts", ".mpg", ".mpeg"}
AUDIO_EXT = {".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus", ".wma"}
SUB_EXT = {".ass", ".ssa", ".srt", ".lrc", ".txt", ".vtt"}
FONT_EXT = {".ttf", ".otf", ".ttc", ".woff", ".woff2"}
KINDS = {"audio", "video", "image", "sub", "font", "file"}
WEB_AUDIO = {".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus"}
WEB_VIDEO = {".mp4", ".m4v", ".webm"}


def kind_of(name):
    ext = os.path.splitext(name)[1].lower()
    for k, s in (("image", IMAGE_EXT), ("video", VIDEO_EXT), ("audio", AUDIO_EXT), ("sub", SUB_EXT), ("font", FONT_EXT)):
        if ext in s:
            return k
    return "file"


def lib_root():
    d = os.path.join(data_dir(), "library")
    os.makedirs(d, exist_ok=True)
    return d


def _sha1_file(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def image_size(path):
    """不靠外部套件讀 JPEG／PNG／GIF／WebP／BMP 的寬高。"""
    try:
        with open(path, "rb") as f:
            head = f.read(32)
            if head[:8] == b"\x89PNG\r\n\x1a\n":
                return struct.unpack(">II", head[16:24])
            if head[:6] in (b"GIF87a", b"GIF89a"):
                return struct.unpack("<HH", head[6:10])
            if head[:2] == b"BM":
                w, h = struct.unpack("<ii", head[18:26])
                return w, abs(h)
            if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                f.seek(12)
                chunk = f.read(30)
                if chunk[:4] == b"VP8X":
                    return 1 + int.from_bytes(chunk[12:15], "little"), 1 + int.from_bytes(chunk[15:18], "little")
                if chunk[:4] == b"VP8 ":
                    w, h = struct.unpack("<HH", chunk[14:18])
                    return w & 0x3FFF, h & 0x3FFF
            if head[:2] == b"\xff\xd8":
                f.seek(2)
                while True:
                    m = f.read(2)
                    if len(m) < 2 or m[0] != 0xFF:
                        break
                    if m[1] in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                        f.read(3)
                        h, w = struct.unpack(">HH", f.read(4))
                        return w, h
                    ln = struct.unpack(">H", f.read(2))[0]
                    f.seek(ln - 2, 1)
    except Exception:
        pass
    return 0, 0


def _fmt_dt(r, *keys):
    for k in keys:
        if r.get(k) and hasattr(r[k], "strftime"):
            r[k] = r[k].strftime("%Y-%m-%d %H:%M")
    return r


class Library(Base):
    # ================================================================ 素材庫
    def import_file(self, src_path, name=None, kind=None):
        """把檔案放進素材庫（同一個檔案只存一份）。網頁播不了的格式自動轉成 MP4／M4A。回傳素材資料。"""
        self.need("SONG")
        name = (name or os.path.basename(src_path))[:200]
        kind = kind if kind in KINDS else kind_of(name)
        sha = _sha1_file(src_path)
        old = self.db.row("SELECT * FROM ly_asset WHERE sha1=%s AND kind=%s ORDER BY id LIMIT 1", (sha, kind))
        if old and os.path.isfile(self.asset_path(old)):
            mine = self.db.row("SELECT * FROM ly_asset WHERE sha1=%s AND kind=%s AND owner=%s LIMIT 1", (sha, kind, self.uid))
            if mine:
                return self._row(mine)
            aid = self.db.exec("INSERT INTO ly_asset (owner, kind, name, path, sha1, size, width, height, duration) "
                               "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                               (self.uid, kind, name, old["path"], sha, old["size"], old["width"], old["height"],
                                old["duration"]))
            return self.asset_get(aid)
        ext = os.path.splitext(name)[1].lower() or ".bin"
        work = tempfile.mkdtemp(prefix="zmslyrics-in-")
        try:
            src = src_path
            # 網頁（WebView2／Safari）播不了的影音：先轉檔
            if kind == "audio" and ext not in WEB_AUDIO:
                src = os.path.join(work, "a.m4a")
                media.to_m4a(src_path, src)
                ext = ".m4a"
            elif kind == "video" and ext not in WEB_VIDEO:
                src = os.path.join(work, "v.mp4")
                media.to_mp4(src_path, src)
                ext = ".mp4"
            rel = sha[:2] + "/" + sha + ext
            os.makedirs(os.path.join(lib_root(), sha[:2]), exist_ok=True)
            shutil.copyfile(src, os.path.join(lib_root(), rel))
            w = h = 0
            dur = 0.0
            if kind == "image":
                w, h = image_size(src)
            elif kind in ("audio", "video"):
                info = media.probe(src)
                w, h, dur = info.get("w", 0), info.get("h", 0), info.get("dur", 0.0)
            aid = self.db.exec("INSERT INTO ly_asset (owner, kind, name, path, sha1, size, width, height, duration) "
                               "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                               (self.uid, kind, name, rel, sha, os.path.getsize(src), w, h, dur))
        finally:
            shutil.rmtree(work, ignore_errors=True)
        return self.asset_get(aid)

    def import_bytes(self, data, name, kind=None):
        d = tempfile.mkdtemp(prefix="zmslyrics-up-")
        try:
            p = os.path.join(d, os.path.basename(name) or "file.bin")
            with open(p, "wb") as f:
                f.write(data)
            return self.import_file(p, name=name, kind=kind)
        finally:
            shutil.rmtree(d, ignore_errors=True)

    @staticmethod
    def _row(r):
        return dict(id=r["id"], kind=r["kind"], name=r["name"], size=r["size"], w=r["width"], h=r["height"],
                    dur=r["duration"], ext=os.path.splitext(r["path"])[1].lower())

    def asset_get(self, aid):
        r = self.db.row("SELECT * FROM ly_asset WHERE id=%s", (aid,))
        if not r:
            raise BizError("找不到素材")
        return self._row(r)

    @staticmethod
    def asset_path(r):
        return os.path.join(lib_root(), r["path"])

    def asset_file(self, aid):
        r = self.db.row("SELECT path FROM ly_asset WHERE id=%s", (aid,))
        return self.asset_path(r) if r else None

    def assets(self, kinds=("audio", "video", "image")):
        rows = self.db.rows("SELECT * FROM ly_asset WHERE owner=%s AND kind IN (%s) ORDER BY id DESC LIMIT 500"
                            % ("%s", ",".join("%s" for _ in kinds)), (self.uid,) + tuple(kinds))
        return [self._row(r) for r in rows]

    def audio_of(self, aid):
        """影片素材 → 取出聲音成 M4A 素材（波形與語音辨識用）；本來就是聲音就直接回傳。"""
        a = self.asset_get(aid)
        if a["kind"] == "audio":
            return a
        src = self.asset_file(aid)
        d = tempfile.mkdtemp(prefix="zmslyrics-a-")
        try:
            out = os.path.join(d, os.path.splitext(a["name"])[0] + "（聲音）.m4a")
            media.to_m4a(src, out)
            return self.import_file(out, kind="audio")
        finally:
            shutil.rmtree(d, ignore_errors=True)

    # ================================================================ 免登入匯入（給「資料助秘Suno歌詞產生器」等本機程式透過 MCP 用）
    def act_as(self, uid=""):
        """不輸入密碼、以某個帳號的身分執行（只給本機 MCP 權杖呼叫）：
        預設＝這台電腦最近登入的帳號；找不到就用最近登入過的系統管理員。"""
        u = None
        if uid:
            u = self.db.row("SELECT * FROM sys_user WHERE uid=%s AND active=1", (uid,))
        if not u:
            u = self.db.row("SELECT * FROM sys_user WHERE active=1 AND is_admin=1 ORDER BY last_login IS NULL, last_login DESC LIMIT 1")
        if not u:
            raise BizError("歌詞字幕編輯還沒有建立帳號：請先打開程式，建立系統管理員後再送歌曲過來")
        self.user = u
        self.perms = {r["func"]: r["lvl"] for r in self.db.rows("SELECT func, lvl FROM sys_user_perm WHERE uid=%s", (u["uid"],))}
        return u

    def import_song(self, path, name="", artist="", ass="", lyrics="", source=""):
        """把歌曲檔（MP3／MP4…）建立成歌曲專案；字幕先存成「待讀入」，使用者打開這首歌時由畫面的字幕引擎讀進來。"""
        self.need("SONG", 2)
        if not path or not os.path.isfile(path):
            raise BizError("找不到歌曲檔：%s" % path)
        m = self.import_file(path)
        if m["kind"] not in ("audio", "video"):
            raise BizError("不是聲音或影片檔")
        audio = self.audio_of(m["id"]) if m["kind"] == "video" else m
        data = {"pendingAss": ass} if ass else ({"pendingLyrics": lyrics} if lyrics else {})
        title = (name or os.path.splitext(os.path.basename(path))[0]).strip()
        pid = self.project_save(None, name=title, data=data, artist=artist or "", media_id=m["id"], audio=audio["id"],
                                duration=m.get("dur") or audio.get("dur") or 0)
        n = sum(1 for l in (ass or "").splitlines() if l.startswith("Dialogue:")) if ass else             len([x for x in (lyrics or "").splitlines() if x.strip()])
        self.db.exec("UPDATE ly_project SET `lines`=%s WHERE id=%s", (n, pid))
        self.log("mcp_import", pid, "%s（%s，%d 句）" % (title, source or "MCP", n))
        return dict(id=pid, name=title, owner=self.uid, owner_name=self.user["name"], lines=n,
                    subtitle="karaoke" if ass else ("lyrics" if lyrics else "none"))

    # ================================================================ 歌曲專案
    def _visible(self, alias=""):
        p = alias + "." if alias else ""
        if self.can("SHARE", 1):
            return "(%sowner=%%s OR %sshared=1)" % (p, p), (self.uid,)
        return "%sowner=%%s" % p, (self.uid,)

    def projects(self):
        self.need("SONG", 1)
        w, a = self._visible("p")
        rows = self.db.rows("SELECT p.id, p.name, p.artist, p.owner, u.name AS owner_name, p.shared, p.media, p.duration, "
                            "p.`lines`, p.updated_at, a.kind AS media_kind, a.name AS media_name FROM ly_project p "
                            "LEFT JOIN sys_user u ON u.uid=p.owner LEFT JOIN ly_asset a ON a.id=p.media "
                            "WHERE " + w + " ORDER BY p.updated_at DESC", a)
        for r in rows:
            r["mine"] = r["owner"] == self.uid
            _fmt_dt(r, "updated_at")
        return rows

    def _proj_row(self, pid):
        r = self.db.row("SELECT * FROM ly_project WHERE id=%s", (pid,))
        if not r:
            raise BizError("找不到這首歌")
        if r["owner"] != self.uid and not (r["shared"] and self.can("SHARE", 1)):
            raise BizError("這首歌沒有分享給您")
        return r

    def _editable(self, r):
        return (r["owner"] == self.uid and self.can("SONG", 2)) or (r["owner"] != self.uid and self.can("SHARE", 2))

    def project_get(self, pid):
        r = self._proj_row(pid)
        out = dict(id=r["id"], name=r["name"], artist=r["artist"], owner=r["owner"], shared=r["shared"],
                   media=r["media"], audio=r["audio"], bg=r["bg"], duration=r["duration"],
                   data=json.loads(r["data"] or "{}"), editable=self._editable(r), mine=r["owner"] == self.uid)
        for k in ("media", "audio", "bg"):
            if r[k]:
                try:
                    out[k + "_info"] = self.asset_get(r[k])
                except BizError:
                    out[k] = None
        return out

    def project_save(self, pid, name=None, data=None, artist=None, media_id=None, audio=None, bg=None, duration=None):
        self.need("SONG")
        if pid:
            r = self._proj_row(int(pid))
            if not self._editable(r):
                raise BizError("您不能修改這首歌")
        vals = {}
        if name is not None:
            vals["name"] = (name or "").strip()[:120] or "未命名歌曲"
        if artist is not None:
            vals["artist"] = (artist or "").strip()[:120]
        if data is not None:
            vals["data"] = json.dumps(data, ensure_ascii=False)
            vals["lines"] = len([e for e in (data.get("events") or []) if (not e.get("comment") or e.get("effect") == "karaoke") and e.get("effect", "") in ("", "karaoke")])   # 只算歌詞行，不算特效產生的 fx 行
        for k, v in (("media", media_id), ("audio", audio), ("bg", bg)):
            if v is not None:
                vals[k] = int(v) if v else None
        if duration is not None:
            vals["duration"] = float(duration or 0)
        if pid:
            if vals:
                self.db.exec("UPDATE ly_project SET %s WHERE id=%%s" % ", ".join("`%s`=%%s" % k for k in vals),
                             tuple(vals.values()) + (int(pid),))
            return int(pid)
        vals.setdefault("name", "未命名歌曲")
        vals["owner"] = self.uid
        pid = self.db.exec("INSERT INTO ly_project (%s) VALUES (%s)" % (", ".join("`%s`" % k for k in vals), ", ".join("%s" for _ in vals)),
                           tuple(vals.values()))
        self.log("project_new", pid, vals["name"])
        return pid

    def project_meta(self, pid, name=None, shared=None, artist=None):
        r = self._proj_row(pid)
        if r["owner"] != self.uid:
            raise BizError("只有建立人可以改名或分享")
        if name is not None:
            self.db.exec("UPDATE ly_project SET name=%s WHERE id=%s", ((name or "").strip()[:120] or r["name"], pid))
        if artist is not None:
            self.db.exec("UPDATE ly_project SET artist=%s WHERE id=%s", ((artist or "").strip()[:120], pid))
        if shared is not None:
            self.db.exec("UPDATE ly_project SET shared=%s WHERE id=%s", (int(bool(shared)), pid))

    def project_copy(self, pid):
        r = self._proj_row(pid)
        self.need("SONG")
        return self.db.exec("INSERT INTO ly_project (name, artist, owner, media, audio, bg, duration, `lines`, data) "
                            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                            (r["name"] + "（複製）", r["artist"], self.uid, r["media"], r["audio"], r["bg"],
                             r["duration"], r["lines"], r["data"]))

    def project_delete(self, pid):
        r = self._proj_row(pid)
        if not ((r["owner"] == self.uid and self.can("SONG", 2)) or self.can("SHARE", 2)):
            raise BizError("您不能刪除這首歌")
        self.db.exec("DELETE FROM ly_project WHERE id=%s", (pid,))
        self.log("project_delete", pid, r["name"])

    # ================================================================ 自訂特效
    def effects(self):
        self.need("FX", 1)
        rows = self.db.rows("SELECT e.*, u.name AS owner_name FROM ly_effect e LEFT JOIN sys_user u ON u.uid=e.owner "
                            "WHERE e.owner=%s OR e.shared=1 ORDER BY e.name", (self.uid,))
        for r in rows:
            r["params"] = json.loads(r["params"] or "{}")
            r["mine"] = r["owner"] == self.uid
            _fmt_dt(r, "created_at")
        return rows

    def effect_save(self, eid, name, base, params, template="", shared=1):
        self.need("FX")
        name = (name or "").strip()[:60]
        if not name:
            raise BizError("請輸入特效名稱")
        if eid:
            r = self.db.row("SELECT owner FROM ly_effect WHERE id=%s", (eid,))
            if not r or r["owner"] != self.uid:
                raise BizError("只能修改自己建立的特效")
            self.db.exec("UPDATE ly_effect SET name=%s, base=%s, params=%s, template=%s, shared=%s WHERE id=%s",
                         (name, base or "", json.dumps(params or {}, ensure_ascii=False), template or "",
                          int(bool(shared)), eid))
            return int(eid)
        return self.db.exec("INSERT INTO ly_effect (name, base, params, template, owner, shared) VALUES (%s,%s,%s,%s,%s,%s)",
                            (name, base or "", json.dumps(params or {}, ensure_ascii=False), template or "",
                             self.uid, int(bool(shared))))

    def effect_delete(self, eid):
        self.need("FX")
        r = self.db.row("SELECT owner FROM ly_effect WHERE id=%s", (eid,))
        if not r or (r["owner"] != self.uid and not self.user["is_admin"]):
            raise BizError("只能刪除自己建立的特效")
        self.db.exec("DELETE FROM ly_effect WHERE id=%s", (eid,))

    # ================================================================ 偏好、輸出
    def pref(self):
        v = self.db.value("SELECT data FROM ly_pref WHERE uid=%s", (self.uid,))
        return json.loads(v) if v else {}

    def save_pref(self, data):
        p = self.pref()
        p.update(data or {})
        self.db.exec("REPLACE INTO ly_pref (uid, data) VALUES (%s, %s)", (self.uid, json.dumps(p, ensure_ascii=False)))
        return p

    def export_log(self, pid, fmt, path):
        size = 0
        try:
            size = os.path.getsize(path)
        except OSError:
            pass
        self.db.exec("INSERT INTO ly_export (project_id, uid, fmt, path, size) VALUES (%s,%s,%s,%s,%s)",
                     (pid, self.uid, fmt, path, size))
        self.log("export", pid, fmt + " " + path)

    def exports(self, pid=None):
        w, a = "uid=%s", (self.uid,)
        if pid:
            w += " AND project_id=%s"
            a += (pid,)
        rows = self.db.rows("SELECT * FROM ly_export WHERE " + w + " ORDER BY id DESC LIMIT 100", a)
        for r in rows:
            _fmt_dt(r, "created_at")
            r["exists"] = os.path.exists(r["path"])
        return rows

    def default_out_dir(self):
        c = self.company().get("out_dir") or ""
        if c and os.path.isdir(c):
            return c
        base = os.path.expanduser("~")
        for cand in (os.path.join(base, "OneDrive", "Documents"), os.path.join(base, "OneDrive", "文件"),
                     os.path.join(base, "Documents")):
            if os.path.isdir(cand):
                base = cand
                break
        d = os.path.join(base, "歌詞字幕")
        os.makedirs(d, exist_ok=True)
        return d
