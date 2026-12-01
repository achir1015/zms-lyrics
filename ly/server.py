"""本機網頁伺服器：程式畫面（web/）、JSON API、素材（支援 Range）、字型、MCP 橋接。

只聽 127.0.0.1；每次開程式產生一組金鑰（KEY），API 與素材都要帶（網址 ?k= 或標頭 X-Key），
避免電腦上其他網頁偷連。登入後另有工作階段代號（X-Session／?s=）。
MCP（給 Claude 等 AI 助理用）另有一組 MCP 權杖，寫在資料夾的 mcp.json，只有本機使用者讀得到。
"""
import json
import mimetypes
import os
import queue
import re
import secrets
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import APP_NAME, APP_VERSION, CREDIT, asr, maintenance, media
from .library import BizError, Library
from .seed import FUNCS, ROLES
from .settings import data_dir, resource_dir

KEY = os.environ.get("LY_KEY") or secrets.token_urlsafe(18)
MCP_TOKEN = secrets.token_urlsafe(24)
WEB = os.path.join(resource_dir(), "web")
STATE = {"db": None, "st": None, "ready": False, "error": "", "native": None, "port": 0}
SESSIONS = {}
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("video/mp4", ".m4v")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("font/ttf", ".ttf")
mimetypes.add_type("font/otf", ".otf")
mimetypes.add_type("font/collection", ".ttc")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/plain", ".ass")


class ApiError(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.code = code


def _sess(h, q):
    sid = h.headers.get("X-Session") or q.get("s", "")
    a = SESSIONS.get(sid)
    if not a or not a.user:
        raise ApiError("請先登入", 401)
    MCP["last_sid"] = sid
    return a


# ==================================================================== API：系統、登入
def api_state(h, q, body):
    a = SESSIONS.get(h.headers.get("X-Session") or "")
    out = dict(ready=STATE["ready"], error=STATE["error"], app=APP_NAME, version=APP_VERSION, credit=CREDIT,
               native=bool(STATE["native"]), funcs=[dict(id=f[0], name=f[1], desc=f[2]) for f in FUNCS],
               roles=ROLES, desktop=True, jassub_js=_intel_mac())
    if STATE["ready"]:
        b = Library(STATE["db"])
        out["has_users"] = b.has_users()
        out["company"] = b.company().get("name", "")
    if a and a.user:
        out["user"] = dict(uid=a.uid, name=a.user["name"], is_admin=bool(a.user["is_admin"]),
                           perms={f[0]: a.level(f[0]) for f in FUNCS})
    return out


_INTEL_MAC = []


def _intel_mac():
    """Intel 晶片的 Mac：macOS 的 WebKit 跑 libass 的 WebAssembly 會讓網頁程序當掉（打開歌曲一秒後畫面變白），
    預覽字幕改用 JASSUB 的純 JavaScript 版（web/lib/jassub/jassub-worker-js.js）。
    Apple 晶片（含用 Rosetta 執行這個 Intel 版程式）hw.optional.arm64＝1，照常用 WebAssembly。"""
    if not _INTEL_MAC:
        ok = False
        if sys.platform == "darwin":
            try:
                ok = subprocess.run(["/usr/sbin/sysctl", "-n", "hw.optional.arm64"], capture_output=True, text=True,
                                    timeout=5).stdout.strip() != "1"
            except Exception:
                ok = True
        _INTEL_MAC.append(ok)
    return _INTEL_MAC[0]


def _need_ready():
    if not STATE["ready"]:
        raise ApiError(STATE["error"] or "資料庫啟動中，請稍候…", 503)


def api_setup(h, q, body):
    _need_ready()
    Library(STATE["db"]).create_first_admin(body.get("uid"), body.get("name"), body.get("pw"))
    return api_login(h, q, body)


def api_login(h, q, body):
    _need_ready()
    a = Library(STATE["db"])
    a.login(body.get("uid"), body.get("pw"))
    sid = secrets.token_urlsafe(18)
    SESSIONS[sid] = a
    MCP["last_sid"] = sid
    st = STATE["st"]
    if st:
        st.last_user = a.uid
        st.save()
    return dict(session=sid, uid=a.uid, name=a.user["name"])


def api_logout(h, q, body):
    a = SESSIONS.pop(h.headers.get("X-Session") or "", None)
    if a:
        a.logout()
    return {}


def api_last_user(h, q, body):
    return dict(uid=(STATE["st"].last_user if STATE["st"] else ""))


def api_password(h, q, body):
    _sess(h, q).change_password(body.get("old"), body.get("new"))
    return {}


def api_users(h, q, body):
    a = _sess(h, q)
    a.need("SYS", 1)
    rows = a.users()
    for r in rows:
        r["last_login"] = r["last_login"].strftime("%Y-%m-%d %H:%M") if r["last_login"] else ""
    return rows


def api_user_save(h, q, body):
    _sess(h, q).save_user(body.get("uid"), body.get("name"), body.get("role", ""), body.get("is_admin"),
                          body.get("active", 1), body.get("perms") or {}, pw=body.get("pw") or None,
                          is_new=body.get("is_new"), dept=body.get("dept", ""))
    return {}


def api_user_delete(h, q, body):
    _sess(h, q).delete_user(body.get("uid"))
    return {}


def api_audit(h, q, body):
    a = _sess(h, q)
    a.need("SYS", 1)
    rows = a.audit(300)
    for r in rows:
        r["at"] = r["at"].strftime("%Y-%m-%d %H:%M:%S")
    return rows


def api_company(h, q, body):
    a = _sess(h, q)
    if body:
        a.save_company(body.get("name"), body.get("out_dir"))
    c = a.company()
    return dict(name=c.get("name", ""), out_dir=c.get("out_dir", ""), default_out=a.default_out_dir())


def api_pref(h, q, body):
    a = _sess(h, q)
    return a.save_pref(body) if body else a.pref()


# ==================================================================== 素材
def api_assets(h, q, body):
    kinds = tuple(k for k in (q.get("kinds") or "audio,video,image").split(",") if k)
    return _sess(h, q).assets(kinds)


def api_import_paths(h, q, body):
    """電腦版：從選檔視窗選到的檔案路徑匯入素材庫。"""
    a = _sess(h, q)
    out, errors = [], []
    for p in body.get("paths") or []:
        try:
            if not os.path.isfile(p):
                raise BizError("找不到檔案：" + p)
            out.append(a.import_file(p, kind=body.get("kind") or None))
        except (BizError, RuntimeError) as e:
            errors.append(str(e))
    return dict(items=out, errors=errors)


def api_upload(h, q, body_bytes):
    a = _sess(h, q)
    return a.import_bytes(body_bytes, q.get("name") or "file.bin", q.get("kind") or None)


def api_audio_of(h, q, body):
    return _sess(h, q).audio_of(int(body["id"]))


def api_read_text(h, q, body):
    """讀電腦上的字幕／歌詞文字檔（自動判斷 UTF-8／Big5／UTF-16）。"""
    _sess(h, q)
    p = body.get("path") or ""
    if not os.path.isfile(p) or os.path.getsize(p) > 20 << 20:
        raise BizError("找不到檔案或檔案太大")
    raw = open(p, "rb").read()
    for enc in ("utf-8-sig", "utf-16", "cp950", "gb18030", "latin1"):
        try:
            if enc == "utf-16" and not raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
                continue
            return dict(name=os.path.basename(p), text=raw.decode(enc))
        except UnicodeDecodeError:
            continue
    return dict(name=os.path.basename(p), text=raw.decode("utf-8", "replace"))


# ==================================================================== 歌曲專案
def api_projects(h, q, body):
    return _sess(h, q).projects()


def api_project(h, q, body):
    return _sess(h, q).project_get(int(q.get("id") or body.get("id")))


def api_project_save(h, q, body):
    a = _sess(h, q)
    pid = a.project_save(body.get("id"), body.get("name"), body.get("data"), artist=body.get("artist"),
                         media_id=body.get("media"), audio=body.get("audio"), bg=body.get("bg"),
                         duration=body.get("duration"))
    return dict(id=pid)


def api_project_meta(h, q, body):
    _sess(h, q).project_meta(int(body["id"]), body.get("name"), body.get("shared"), body.get("artist"))
    return {}


def api_project_copy(h, q, body):
    return dict(id=_sess(h, q).project_copy(int(body["id"])))


def api_project_delete(h, q, body):
    _sess(h, q).project_delete(int(body["id"]))
    return {}


# ==================================================================== 特效
def api_effects(h, q, body):
    return _sess(h, q).effects()


def api_effect_save(h, q, body):
    a = _sess(h, q)
    return dict(id=a.effect_save(body.get("id"), body.get("name"), body.get("base"), body.get("params"),
                                 body.get("template", ""), body.get("shared", 1)))


def api_effect_delete(h, q, body):
    _sess(h, q).effect_delete(int(body["id"]))
    return {}


def api_fonts(h, q, body):
    return [dict(name=f["name"]) for f in media.system_fonts()]


# ==================================================================== 語音轉字幕
def api_asr_models(h, q, body):
    return asr.models_public()


def api_asr_start(h, q, body):
    a = _sess(h, q)
    a.need("SONG")
    aid = int(body["audio"])
    fp = a.asset_file(aid)
    if not fp or not os.path.isfile(fp):
        raise BizError("找不到歌曲檔")
    info = a.asset_get(aid)
    return dict(job=asr.start(fp, body.get("model") or "small", body.get("lang") or "zh", body.get("lyrics") or "",
                              bool(body.get("vad", True)), info.get("dur") or 0))


def api_asr_job(h, q, body):
    _sess(h, q)
    j = asr.JOBS.get(q.get("id") or body.get("id") or "")
    if not j:
        raise ApiError("找不到辨識工作")
    return {k: v for k, v in j.items() if k != "cancel"}


def api_asr_cancel(h, q, body):
    _sess(h, q)
    j = asr.JOBS.get(body.get("id") or "")
    if j:
        j["cancel"] = True
    return {}


# ==================================================================== 輸出
def _safe_name(n, ext):
    n = "".join(c for c in (n or "歌詞字幕") if c not in '\\/:*?"<>|').strip() or "歌詞字幕"
    return n + ext


def _unique(path):
    if not os.path.exists(path):
        return path
    b, e = os.path.splitext(path)
    i = 2
    while os.path.exists("%s (%d)%s" % (b, i, e)):
        i += 1
    return "%s (%d)%s" % (b, i, e)


def api_export_file(h, q, body):
    a = _sess(h, q)
    a.need("OUT", 1)
    fmt = body.get("fmt") if body.get("fmt") in ("ass", "srt", "lrc", "txt", "vtt") else "ass"
    folder = body.get("folder") or a.default_out_dir()
    os.makedirs(folder, exist_ok=True)
    path = body.get("path") or _unique(os.path.join(folder, _safe_name(body.get("name"), "." + fmt)))
    with open(path, "w", encoding="utf-8-sig" if fmt in ("ass", "srt") else "utf-8", newline="\r\n" if fmt in ("ass", "srt") else "\n") as f:
        f.write(body.get("content") or "")
    if body.get("pid"):
        a.export_log(int(body["pid"]), fmt, path)
    return dict(path=path, size=os.path.getsize(path))


def api_render_start(h, q, body):
    a = _sess(h, q)
    a.need("OUT")
    pid = int(body["pid"])
    p = a.project_get(pid)
    folder = body.get("folder") or a.default_out_dir()
    os.makedirs(folder, exist_ok=True)
    out = _unique(os.path.join(folder, _safe_name(body.get("name") or p["name"], ".mp4")))
    mfile = a.asset_file(p["media"]) if p.get("media") else None
    is_video = (p.get("media_info") or {}).get("kind") == "video"
    bgmode = body.get("bg") or ("video" if is_video else "color")
    image = a.asset_file(int(body["image"])) if bgmode == "image" and body.get("image") else None
    fonts = [media.font_file(n) for n in body.get("fonts") or []]
    w, hh = [int(x) for x in (body.get("size") or "1920x1080").split("x")]
    slides = None
    if bgmode == "slides" and isinstance(body.get("slides"), dict):
        # 段落風景照片：照片代號 → 內建圖庫檔案（只接受 tw01 這種代號，不能指到別的檔案）
        gdir = os.path.join(WEB, "assets", "gallery", "taiwan")
        items = []
        for x in body["slides"].get("slides") or []:
            pid_ = str(x.get("photo") or "")
            fp = os.path.join(gdir, pid_ + ".jpg")
            if re.fullmatch(r"tw\d{2,3}", pid_) and os.path.isfile(fp):
                items.append(dict(a=int(x.get("a") or 0), photo=fp, trans=str(x.get("trans") or "fade"), motion=str(x.get("motion") or "in")))
        if items:
            slides = dict(slides=items, td=int(body["slides"].get("td") or 1200), end=int(body["slides"].get("end") or 0))
    jid = media.render_start(body.get("ass") or "", out, audio=mfile, video=mfile if (bgmode == "video" and is_video) else None,
                             image=image, color=body.get("color") or "#101820", size=(w, hh), slides=slides,
                             fps=int(body.get("fps") or 30), duration=float(p.get("duration") or body.get("duration") or 0),
                             quality=body.get("quality") or "high", fonts=[f for f in fonts if f],
                             on_done=lambda path: _log_export(pid, path))
    MCP["render_owner"][jid] = a.uid
    return dict(job=jid, path=out)


def _log_export(pid, path):
    try:
        sid = MCP.get("last_sid")
        a = SESSIONS.get(sid)
        if a:
            a.export_log(pid, "mp4", path)
            STATE["db"].close()
    except Exception:
        traceback.print_exc()


def api_render_job(h, q, body):
    _sess(h, q)
    j = media.JOBS.get(q.get("id") or body.get("id") or "")
    if not j:
        raise ApiError("找不到輸出工作")
    return {k: v for k, v in j.items() if k != "cancel"}


def api_render_cancel(h, q, body):
    _sess(h, q)
    j = media.JOBS.get(body.get("id") or "")
    if j:
        j["cancel"] = True
    return {}


def api_exports(h, q, body):
    return _sess(h, q).exports(int(q["pid"]) if q.get("pid") else None)


def _check_export_path(a, p):
    if not STATE["db"].value("SELECT 1 FROM ly_export WHERE uid=%s AND path=%s LIMIT 1", (a.uid, p)):
        raise BizError("找不到這筆輸出紀錄")


def api_reveal(h, q, body):
    a = _sess(h, q)
    p = body.get("path") or ""
    _check_export_path(a, p)
    n = STATE.get("native")
    if n and os.path.exists(p):
        n.reveal(p)
    return {}


def api_open_path(h, q, body):
    a = _sess(h, q)
    p = body.get("path") or ""
    _check_export_path(a, p)
    n = STATE.get("native")
    if n and os.path.exists(p):
        n.open_file(p)
    return {}


# ==================================================================== 系統
def api_update_check(h, q, body):
    import urllib.error
    try:
        info = maintenance.check_update()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return dict(latest=True, info=None, current=APP_VERSION,
                        note="目前還沒有發佈到網路上的新版本，您使用的就是最新版。")
        raise ApiError("無法連到更新伺服器：%s" % e)
    except Exception as e:
        raise ApiError("無法連到更新伺服器：%s" % e)
    return dict(latest=info is None, info=info, current=APP_VERSION)


def api_update_install(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    info = maintenance.check_update()
    if not info or not info.get("name"):
        raise ApiError("找不到可以自動安裝的新版本，請到發佈頁下載")
    path = maintenance.download(info["url"])
    maintenance.launch_installer(path)
    threading.Timer(1.5, lambda: STATE.get("quit") and STATE["quit"]()).start()
    return dict(ok=True)


def api_backup(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    folder = body.get("folder") or a.default_out_dir()
    import datetime
    path = os.path.join(folder, "歌詞字幕編輯資料庫備份-%s.sql.gz" % datetime.datetime.now().strftime("%Y%m%d-%H%M"))
    size = maintenance.backup(STATE["st"], path)
    a.log("backup", "", path)
    return dict(path=path, size=size)


def api_restore(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    p = body.get("path") or ""
    if not os.path.isfile(p):
        raise BizError("找不到備份檔")
    maintenance.restore(STATE["st"], p)
    a.log("restore", "", p)
    return {}


def api_shortcut(h, q, body):
    maintenance.create_desktop_shortcut()
    return {}


# ==================================================================== MCP 橋接
# 工具呼叫流程：MCP 程式 → /api/mcp_call（MCP 權杖）→ 放進佇列 → 畫面每 0.4 秒 /api/mcp_poll 取走、
# 用畫面上的特效引擎執行、即時顯示動畫 → /api/mcp_result 回傳 → MCP 程式拿到結果。
MCP = {"q": queue.Queue(), "wait": {}, "last_sid": "", "render_owner": {}, "polled": 0.0}


def mcp_info_path():
    return os.path.join(data_dir(), "mcp.json")


def write_mcp_info(port):
    try:
        with open(mcp_info_path(), "w", encoding="utf-8") as f:
            json.dump({"port": port, "key": KEY, "token": MCP_TOKEN, "pid": os.getpid(), "version": APP_VERSION,
                       "at": time.time()}, f)
    except OSError:
        traceback.print_exc()


def clear_mcp_info():
    try:
        with open(mcp_info_path(), encoding="utf-8") as f:
            if json.load(f).get("pid") == os.getpid():
                os.remove(mcp_info_path())
    except (OSError, ValueError):
        pass


def api_mcp_poll(h, q, body):
    _sess(h, q)
    MCP["polled"] = time.time()
    out = []
    try:
        while len(out) < 4:
            out.append(MCP["q"].get_nowait())
    except queue.Empty:
        pass
    return out


def api_mcp_result(h, q, body):
    _sess(h, q)
    w = MCP["wait"].get(body.get("cid") or "")
    if w:
        w["res"] = body.get("result")
        w["err"] = body.get("error") or ""
        w["ev"].set()
    return {}


def mcp_call(tool, args):
    """給 MCP 程式呼叫：伺服器自己能處理的直接處理，其餘交給畫面執行。"""
    if tool == "app_status":
        a = SESSIONS.get(MCP.get("last_sid") or "")
        ui = time.time() - MCP["polled"] < 3
        return dict(app=APP_NAME, version=APP_VERSION, database_ready=STATE["ready"],
                    logged_in_user=(a.user["name"] if a and a.user else None), screen_connected=ui,
                    note=None if (a and a.user and ui) else "請先在「歌詞字幕編輯」視窗登入，畫面開著時 AI 助理才能操作")
    if tool == "preview_frame":
        res = _mcp_ui("get_render_input", args)
        out = os.path.join(data_dir(), "tmp", "mcp-preview-%d.png" % int(time.time() * 1000))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        media.snapshot(res["ass"], float(args.get("time") or res.get("time") or 0), out,
                       size=tuple(int(x) for x in (args.get("size") or "1280x720").split("x")),
                       video=res.get("video_path"), image=res.get("image_path"), color=res.get("color") or "#101820",
                       fonts=[media.font_file(n) for n in res.get("fonts") or []])
        return {"__image__": out, "time": res.get("time")}
    if tool == "render_status":
        j = media.JOBS.get(args.get("job") or "")
        return {k: v for k, v in (j or {"state": "none"}).items() if k != "cancel"}
    if tool == "import_song":
        # 不需要畫面、也不需要有人登入：資料庫開好就能匯入（歸到這台電腦最近登入的帳號）
        t = time.time()
        while not STATE["ready"] and time.time() - t < 90:
            if STATE["error"]:
                raise BizError(STATE["error"])
            time.sleep(0.5)
        _need_ready()
        a = Library(STATE["db"])
        a.act_as((STATE["st"].last_user if STATE["st"] else "") or "")
        res = a.import_song(args.get("path") or "", args.get("name") or "", args.get("artist") or "", args.get("ass") or "",
                            args.get("lyrics") or "", args.get("source") or "")
        cur = SESSIONS.get(MCP.get("last_sid") or "")
        res["opened"] = False
        if args.get("open", True) and cur and cur.user and cur.uid == a.uid and time.time() - MCP["polled"] < 3:
            try:
                _mcp_ui("open_song", {"id": res["id"]}, timeout=30)
                res["opened"] = True
            except Exception:
                pass
        return res
    if tool == "transcribe_status":
        j = asr.JOBS.get(args.get("job") or "")
        return {k: v for k, v in (j or {"state": "none"}).items() if k not in ("cancel", "lines")}
    return _mcp_ui(tool, args)


def _mcp_ui(tool, args, timeout=180):
    a = SESSIONS.get(MCP.get("last_sid") or "")
    if not a or not a.user:
        raise BizError("「歌詞字幕編輯」還沒有人登入：請先打開程式並登入，AI 助理才能操作。")
    if time.time() - MCP["polled"] > 5:
        raise BizError("找不到程式畫面：請把「歌詞字幕編輯」視窗打開（登入後停在任何畫面都可以）。")
    cid = uuid.uuid4().hex[:10]
    w = MCP["wait"][cid] = {"ev": threading.Event(), "res": None, "err": ""}
    MCP["q"].put({"cid": cid, "tool": tool, "args": args or {}})
    try:
        if not w["ev"].wait(timeout):
            raise BizError("畫面沒有回應（逾時）")
        if w["err"]:
            raise BizError(w["err"])
        res = w["res"]
        # 畫面回傳素材代號 → 換成檔案路徑（給 FFmpeg 擷取畫面用）
        if isinstance(res, dict):
            for k in ("video", "image"):
                if res.get(k):
                    try:
                        res[k + "_path"] = a.asset_file(int(res[k]))
                    except Exception:
                        pass
        return res
    finally:
        MCP["wait"].pop(cid, None)


def api_mcp_config(h, q, body):
    """給「設定 AI 助理（MCP）」對話框：MCP 程式位置與設定片段；body.install=claude_desktop 則寫入 Claude 桌面版設定。"""
    a = _sess(h, q)
    a.need("SYS", 1)
    import sys
    from .settings import program_dir
    if getattr(sys, "frozen", False):
        exe = os.path.join(program_dir(), "ZMSLyricsMCP.exe" if os.name == "nt" else "ZMSLyricsMCP")
        cmd, args = exe, []
    else:
        cmd = sys.executable
        args = [os.path.join(program_dir(), "mcp_main.py")]
    entry = {"command": cmd, "args": args}
    snippet = {"mcpServers": {"zms-lyrics": entry}}
    cfg = ""
    if os.name == "nt":
        cfg = os.path.join(os.environ.get("APPDATA", ""), "Claude", "claude_desktop_config.json")
    else:
        cfg = os.path.expanduser("~/Library/Application Support/Claude/claude_desktop_config.json")
    res = dict(snippet=json.dumps(snippet, ensure_ascii=False, indent=2), command=cmd, args=args,
               claude_desktop=cfg, claude_desktop_exists=os.path.isdir(os.path.dirname(cfg)),
               claude_code="claude mcp add zms-lyrics -- \"%s\"%s" % (cmd, "".join(' "%s"' % x for x in args)))
    if body.get("install") == "claude_desktop":
        a.need("SYS")
        data = {}
        if os.path.isfile(cfg):
            import shutil
            shutil.copy(cfg, cfg + ".zms-lyrics.bak")
            with open(cfg, encoding="utf-8") as f:
                data = json.load(f)
        else:
            os.makedirs(os.path.dirname(cfg), exist_ok=True)
        data.setdefault("mcpServers", {})["zms-lyrics"] = entry
        with open(cfg, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        a.log("mcp_install", "claude_desktop", cfg)
        res["installed"] = True
    return res


ROUTES = {n[4:]: f for n, f in globals().items() if n.startswith("api_") and callable(f)}
RAW = {"upload"}
GET_OK = {"state", "assets", "projects", "project", "effects", "users", "audit", "last_user", "pref", "company",
          "update_check", "asr_models", "asr_job", "render_job", "exports", "fonts", "mcp_poll"}


# ==================================================================== HTTP
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "ZMSLyrics"

    def log_message(self, *a):
        pass

    def _q(self):
        u = urllib.parse.urlsplit(self.path)
        return u.path, {k: v[-1] for k, v in urllib.parse.parse_qs(u.query).items()}

    def end_headers(self):
        # 跨來源隔離：讓網頁可以用多執行緒（SharedArrayBuffer），AI 分離人聲快約 4 倍
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def _send(self, code, data, ctype="application/json; charset=utf-8", extra=None):
        if not isinstance(data, (bytes, bytearray)):
            data = json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _key_ok(self, q):
        return (self.headers.get("X-Key") or q.get("k")) == KEY

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path, q = self._q()
        if path.startswith("/api/"):
            return self._api(path[5:], q, None)
        if path.startswith("/media/"):
            return self._media(path, q)
        if path == "/font":
            return self._font(q)
        return self._static(path)

    def do_POST(self):
        path, q = self._q()
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        if path == "/mcp/call":
            return self._mcp(raw)
        if not path.startswith("/api/"):
            return self._send(404, {"error": "not found"})
        return self._api(path[5:], q, raw, post=True)

    def _mcp(self, raw):
        if self.headers.get("X-MCP-Token") != MCP_TOKEN:
            return self._send(403, {"ok": False, "error": "MCP 權杖不正確"})
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
            res = mcp_call(body.get("tool") or "", body.get("args") or {})
            if STATE["db"]:
                STATE["db"].close()
            return self._send(200, {"ok": True, "data": res})
        except (ApiError, BizError, RuntimeError) as e:
            return self._send(200, {"ok": False, "error": str(e)})
        except Exception as e:
            traceback.print_exc()
            return self._send(200, {"ok": False, "error": "程式錯誤：%s" % e})

    def _api(self, name, q, raw, post=False):
        if not self._key_ok(q):
            return self._send(403, {"error": "金鑰不正確"})
        f = ROUTES.get(name)
        if not f or (not post and name not in GET_OK):
            return self._send(404, {"error": "沒有這個功能：" + name})
        try:
            body = (raw or b"") if name in RAW else (json.loads(raw.decode("utf-8")) if raw else {})
            res = f(self, q, body)
            if STATE["db"]:
                STATE["db"].close()                # 每個請求結束就歸還連線（執行緒會被重複使用）
            return self._send(200, {"ok": True, "data": res})
        except ApiError as e:
            return self._send(e.code, {"ok": False, "error": str(e)})
        except BizError as e:
            return self._send(400, {"ok": False, "error": str(e)})
        except Exception as e:
            traceback.print_exc()
            return self._send(500, {"ok": False, "error": "程式錯誤：%s" % e})

    def _media(self, path, q):
        if not self._key_ok(q):
            return self._send(403, {"error": "金鑰不正確"})
        try:
            a = _sess(self, q)
            fp = a.asset_file(int(path.rsplit("/", 1)[-1].split(".")[0]))
        except Exception:
            fp = None
        if not fp or not os.path.isfile(fp):
            return self._send(404, {"error": "找不到素材"})
        self._file(fp, cache=True)

    def _font(self, q):
        """字型檔（給畫面上的 libass 預覽）：/font?k=&n=字型名稱"""
        if not self._key_ok(q):
            return self._send(403, {"error": "金鑰不正確"})
        fp = media.font_file(q.get("n", ""))
        if not fp or not os.path.isfile(fp):
            return self._send(404, {"error": "找不到字型"})
        self._file(fp, cache=True)

    def _static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        fp = os.path.normpath(os.path.join(WEB, urllib.parse.unquote(path).lstrip("/")))
        if not fp.startswith(os.path.normpath(WEB)) or not os.path.isfile(fp):
            return self._send(404, b"not found", "text/plain")
        self._file(fp, cache=fp.endswith((".wasm", ".ttf", ".woff2", ".mp3")))

    def _file(self, fp, cache):
        size = os.path.getsize(fp)
        ctype = mimetypes.guess_type(fp)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            ctype += "; charset=utf-8"
        rng = self.headers.get("Range")
        start, end = 0, size - 1
        code = 200
        if rng and rng.startswith("bytes="):
            a, _, b = rng[6:].split(",")[0].partition("-")
            try:
                if a:
                    start = int(a)
                    end = int(b) if b else size - 1
                else:
                    start = max(0, size - int(b))
                end = min(end, size - 1)
                code = 206
            except ValueError:
                pass
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", "bytes */%d" % size)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
        length = end - start + 1
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "private, max-age=86400" if cache else "no-cache")
        if code == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with open(fp, "rb") as f:
                f.seek(start)
                left = length
                while left > 0:
                    chunk = f.read(min(256 * 1024, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def serve(port=0):
    srv = Server(("127.0.0.1", port), Handler)
    STATE["port"] = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    threading.Thread(target=media.system_fonts, daemon=True).start()     # 先在背景讀好字型清單
    return srv


def start_database(st=None):
    """啟動內建資料庫並建表（在背景執行緒呼叫）。"""
    from .database import DB
    from .dbserver import LocalDatabaseServer
    from .settings import Settings
    try:
        st = st or Settings.load()
        STATE["st"] = st
        srv = None
        if st.mode == "embedded":
            srv = LocalDatabaseServer(st)
            srv.start()
            st.save()
        db = DB(st)
        db.prepare()
        db.close()
        STATE["db"], STATE["dbserver"], STATE["ready"] = db, srv, True
    except Exception as e:
        traceback.print_exc()
        STATE["error"] = "資料庫啟動失敗：%s" % e


def stop_database():
    srv = STATE.get("dbserver")
    if srv:
        srv.stop()
