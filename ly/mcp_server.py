"""MCP 伺服器（stdio，JSON-RPC 2.0）：讓 Claude 等 AI 助理用「函數名稱」操作歌詞字幕編輯。

AI 助理呼叫工具 → 這支程式讀資料夾的 mcp.json（程式開著時寫入：連接埠＋MCP 權杖）→ 轉給程式 →
程式畫面用同一套卡拉OK特效引擎執行，並且「即時在畫面上播放動畫」給使用者看。
程式沒開會自動打開（使用者要登入一次）。只用 Python 標準函式庫。
"""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.request

from . import APP_NAME, APP_VERSION
from .settings import data_dir, program_dir

PROTOCOL = "2025-06-18"


def _p(desc, **props):
    return {"type": "object", "properties": props, "additionalProperties": False, "description": desc}


S = lambda d, **k: dict(type="string", description=d, **k)
N = lambda d, **k: dict(type="number", description=d, **k)
B = lambda d: dict(type="boolean", description=d)
O = lambda d: dict(type="object", description=d)
A = lambda d, it: dict(type="array", description=d, items=it)

TOOLS = [
    ("app_status", "查看歌詞字幕編輯是否開著、誰登入、畫面是否連線。其他工具不能用時先呼叫這個。", _p("")),
    ("list_songs", "列出歌曲專案（id、歌名、演唱者、長度、字幕行數）。", _p("")),
    ("open_song", "在程式畫面打開一首歌（之後的工具都作用在這首歌）。", dict(_p("", id=N("歌曲專案 id")), required=["id"])),
    ("import_song", "（不需要登入）把電腦上的 MP3／MP4 建立成歌曲專案，可同時放入 ASS 卡拉OK字幕或純文字歌詞；歌曲歸到最近登入的帳號，使用者打開時字幕會自動讀入。程式只要開著（停在登入畫面也可以）就能用。",
     dict(_p("", path=S("檔案完整路徑"), name=S("歌名"), artist=S("演唱者（可省略）"), ass=S("ASS 字幕內容（可省略）"),
             lyrics=S("純文字歌詞，每行一句（沒有 ASS 時用）"), source=S("來源程式名稱（寫在操作紀錄）"), open=B("有人登入時順便在畫面打開，預設 true")),
          required=["path"])),
    ("new_song_from_file", "用電腦上的 MP3／MP4 等檔案建立新歌曲專案並打開。",
     dict(_p("", path=S("檔案完整路徑"), name=S("歌名（可省略）"), artist=S("演唱者（可省略）")), required=["path"])),
    ("get_song", "取得目前歌曲的摘要：樣式、每一行字幕（時間、樣式、文字、是否已有卡拉OK音節）。",
     _p("", max_lines=N("最多回傳幾行，預設 200"))),
    ("set_lyrics", "用純文字歌詞取代目前的字幕（每行一句）；有時間的話先用 transcribe 或 auto_time。",
     dict(_p("", text=S("歌詞，每行一句"), style=S("樣式名稱，預設 Default")), required=["text"])),
    ("transcribe", "語音轉字幕：用本機免費模型辨識歌聲，產生每個字都有時間的卡拉OK字幕。給 lyrics 時會把時間對齊到正確歌詞。會在背景執行，回傳工作代號，用 transcribe_status 查進度（完成後自動放進畫面）。",
     _p("", model=S("base 快速／small 標準／medium 精準／large-v3-turbo 最精準", enum=["base", "small", "medium", "large-v3-turbo"]),
        lyrics=S("正確歌詞（每行一句，可省略）"), lang=S("語言代碼，預設 zh"))),
    ("transcribe_status", "查語音轉字幕的進度。", dict(_p("", job=S("transcribe 回傳的工作代號")), required=["job"])),
    ("fine_tune_timing", "依聲音波形（音量起伏與起音點）自動細調每個字的時間，讓字幕更貼近歌聲。",
     _p("", strength=N("0～1，越大越靠近起音點，預設 0.7"), lines=S("all 全部（預設）或 selected 選取的行"))),
    ("split_syllables", "把字幕行拆成一個字一個卡拉OK音節（平均分配時間），已經有音節的行不動。",
     _p("", lines=S("all 或 selected"), mode=S("char 一字一音節（中文）或 word 一詞一音節（英文）"))),
    ("list_effects", "列出所有卡拉OK／動態特效函數（中文名稱、分類、說明、參數與預設值），也包含使用者自訂特效。", _p("", category=S("分類（可省略）"))),
    ("apply_effect", "用函數名稱套用卡拉OK特效到字幕（例如「彈跳」「經典填色」「霓虹發光」），會重新產生特效行並在畫面播放預覽。可以同時套用多個（每個樣式各一個主特效）。",
     dict(_p("", effect=S("特效函數名稱，見 list_effects"), params=O("參數，例如 {\"高度\": 20, \"唱過顏色\": \"#ff3366\"}"),
             style=S("只套用到這個樣式（省略＝目前字幕最常用的樣式）"), keep_others=B("保留其他樣式已套用的特效，預設 true")), required=["effect"])),
    ("remove_effects", "清除所有已產生的特效行，回到原本的卡拉OK字幕。", _p("")),
    ("run_function", "直接執行一行函數指令（和程式裡「函數指令」框相同），例如「彈跳(高度=20)」「雙語字幕(第二語言=英文)」「時間平移(秒=0.5)」「自動前導()」。",
     dict(_p("", command=S("函數指令")), required=["command"])),
    ("set_style", "新增或修改字幕樣式（字型、大小、顏色、外框、位置）。",
     dict(_p("", name=S("樣式名稱"), font=S("字型"), size=N("字型大小"), primary=S("唱過／主要顏色 #RRGGBB"),
             secondary=S("未唱顏色 #RRGGBB"), outline_color=S("外框顏色"), outline=N("外框粗細"), shadow=N("陰影"),
             align=N("對齊 1～9（數字鍵盤位置，2＝下中）"), margin_v=N("上下邊距"), bold=B("粗體")), required=["name"])),
    ("play", "在程式畫面播放字幕動畫（從某秒開始），讓使用者直接看到效果。", _p("", start=N("開始秒數"), end=N("結束秒數（可省略）"))),
    ("preview_frame", "擷取某一秒的字幕畫面（PNG 圖片，用 libass 繪製，與輸出影片相同）。", _p("", time=N("秒數"), size=S("尺寸，例如 1280x720"))),
    ("get_ass", "取得目前完整的 ASS 字幕文字（含特效行）。", _p("")),
    ("set_ass", "用 ASS 字幕文字取代目前的字幕（可貼上 Aegisub 做好的 .ass，模板行也會保留）。", dict(_p("", ass=S("ASS 檔內容")), required=["ass"])),
    ("export_subtitle", "輸出字幕檔到電腦（ass／srt／lrc／txt），回傳檔案路徑。", _p("", format=S("ass、srt、lrc 或 txt", enum=["ass", "srt", "lrc", "txt"]), folder=S("資料夾（可省略）"))),
    ("export_video", "合成 KTV 影片（MP4，字幕特效燒進畫面），背景可用原影片、圖片或純色。背景執行，用 render_status 查進度。",
     _p("", background=S("video 原影片／image 圖片／color 純色", enum=["video", "image", "color"]), color=S("純色背景顏色"),
        size=S("1920x1080、1280x720、1080x1920（直式）"), quality=S("high／mid／small"))),
    ("render_status", "查影片合成進度。", dict(_p("", job=S("export_video 回傳的工作代號")), required=["job"])),
]


def _info():
    try:
        with open(os.path.join(data_dir(), "mcp.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _alive(info):
    try:
        r = urllib.request.urlopen("http://127.0.0.1:%d/api/state?k=%s" % (info["port"], info["key"]), timeout=3)
        return r.status == 200
    except Exception:
        return False


def _launch():
    """程式沒開：打開它（安裝版是旁邊的 ZMSLyrics.exe；開發時用 python main.py）。"""
    if getattr(sys, "frozen", False):
        exe = os.path.join(program_dir(), "ZMSLyrics.exe" if os.name == "nt" else "ZMSLyrics")
        if sys.platform == "darwin" and not os.path.isfile(exe):
            subprocess.Popen(["open", "-a", "ZMSLyrics"])
            return
        cmd = [exe]
    else:
        cmd = [sys.executable, os.path.join(program_dir(), "main.py")]
    flags = 0x00000008 | 0x00000200 if os.name == "nt" else 0      # DETACHED_PROCESS | NEW_PROCESS_GROUP
    subprocess.Popen(cmd, cwd=program_dir(), creationflags=flags, stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)


def _connect(wait=60):
    info = _info()
    if info and _alive(info):
        return info
    _launch()
    t = time.time()
    while time.time() - t < wait:
        time.sleep(1)
        info = _info()
        if info and _alive(info):
            return info
    raise RuntimeError("無法打開「%s」，請手動打開程式後再試一次" % APP_NAME)


def call_app(tool, args):
    info = _connect()
    req = urllib.request.Request("http://127.0.0.1:%d/mcp/call" % info["port"],
                                 data=json.dumps({"tool": tool, "args": args}).encode("utf-8"),
                                 headers={"Content-Type": "application/json", "X-MCP-Token": info["token"]})
    with urllib.request.urlopen(req, timeout=240) as r:
        j = json.loads(r.read().decode("utf-8"))
    if not j.get("ok"):
        raise RuntimeError(j.get("error") or "失敗")
    return j.get("data")


def _result(data):
    if isinstance(data, dict) and data.get("__image__"):
        p = data.pop("__image__")
        with open(p, "rb") as f:
            b64 = base64.b64encode(f.read()).decode()
        try:
            os.remove(p)
        except OSError:
            pass
        return {"content": [{"type": "image", "data": b64, "mimeType": "image/png"},
                            {"type": "text", "text": json.dumps(data, ensure_ascii=False)}]}
    return {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, indent=1)}]}


def handle(msg):
    m, mid, params = msg.get("method"), msg.get("id"), msg.get("params") or {}
    if m == "initialize":
        return {"protocolVersion": params.get("protocolVersion") or PROTOCOL,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "zms-lyrics", "title": APP_NAME, "version": APP_VERSION},
                "instructions": "資料助秘歌詞字幕編輯：用函數名稱製作卡拉OK字幕特效。流程：app_status → list_songs／open_song（或 new_song_from_file）"
                                " → transcribe（語音轉字幕，可給正確歌詞對齊）→ fine_tune_timing → list_effects → apply_effect（畫面會即時播放）"
                                " → preview_frame 看效果 → export_subtitle 或 export_video。所有文字請用繁體中文。"}
    if m == "tools/list":
        return {"tools": [{"name": n, "description": d, "inputSchema": {k: v for k, v in s.items() if k != "description"}}
                          for n, d, s in TOOLS]}
    if m == "tools/call":
        name = params.get("name")
        if name not in {t[0] for t in TOOLS}:
            return {"content": [{"type": "text", "text": "沒有這個工具：%s" % name}], "isError": True}
        try:
            return _result(call_app(name, params.get("arguments") or {}))
        except Exception as e:
            return {"content": [{"type": "text", "text": str(e)}], "isError": True}
    if m == "ping":
        return {}
    if mid is not None:
        raise KeyError(m)
    return None


def main():
    stdin = sys.stdin.buffer
    out = sys.stdout.buffer
    for line in stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line.decode("utf-8"))
        except ValueError:
            continue
        mid = msg.get("id")
        try:
            res = handle(msg)
            if mid is None:
                continue
            resp = {"jsonrpc": "2.0", "id": mid, "result": res}
        except KeyError as e:
            resp = {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": "Method not found: %s" % e}}
        except Exception as e:
            resp = {"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": str(e)}}
        out.write((json.dumps(resp, ensure_ascii=False) + "\n").encode("utf-8"))
        out.flush()


if __name__ == "__main__":
    main()
