"""資料助秘歌詞字幕編輯 — 程式進入點。

桌面版：python main.py（開一個視窗；關閉視窗時資料庫與所有工作一起停止）
網頁測試：python main.py --web 8740（只開本機伺服器，用瀏覽器開 http://127.0.0.1:8740/?k=dev）
"""
import os
import sys
import threading

if not os.environ.get("SSL_CERT_FILE"):
    try:
        import certifi
        os.environ["SSL_CERT_FILE"] = certifi.where()
    except Exception:
        pass


def _log_to_file():
    """打包版沒有主控台：錯誤寫到資料夾裡的 app.log。"""
    if getattr(sys, "frozen", False):
        from ly.settings import data_dir
        f = open(os.path.join(data_dir(), "app.log"), "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = f


class NativeApi:
    """給畫面呼叫的電腦功能（選檔、選資料夾、在檔案總管顯示、開網頁、全螢幕）。"""

    def __init__(self):
        self._window = None

    def pick_files(self, kind="song", multiple=False):
        import webview
        types = {
            "song": ("歌曲或影片 (*.mp3;*.wav;*.m4a;*.aac;*.flac;*.ogg;*.opus;*.wma;*.mp4;*.m4v;*.mov;*.mkv;*.webm;*.avi;*.wmv;*.flv;*.ts)",
                     "聲音 (*.mp3;*.wav;*.m4a;*.aac;*.flac;*.ogg;*.opus;*.wma)", "影片 (*.mp4;*.m4v;*.mov;*.mkv;*.webm;*.avi;*.wmv)",
                     "所有檔案 (*.*)"),
            "image": ("圖片 (*.jpg;*.jpeg;*.png;*.bmp;*.gif;*.webp)", "所有檔案 (*.*)"),
            "sub": ("字幕或歌詞 (*.ass;*.ssa;*.srt;*.lrc;*.txt;*.vtt)", "所有檔案 (*.*)"),
            "backup": ("資料庫備份 (*.sql.gz;*.sql)", "所有檔案 (*.*)"),
        }.get(kind, ("所有檔案 (*.*)",))
        r = self._window.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=bool(multiple), file_types=types)
        return list(r or [])

    def pick_folder(self, start=""):
        import webview
        r = self._window.create_file_dialog(webview.FileDialog.FOLDER, directory=start or "")
        return r[0] if r else ""

    def reveal(self, path):
        import subprocess
        if os.name == "nt":
            if os.path.isfile(path):
                subprocess.Popen(["explorer", "/select,", os.path.normpath(path)])
            else:
                os.startfile(path)
        elif os.path.isfile(path):
            subprocess.Popen(["open", "-R", path])
        else:
            subprocess.Popen(["open", path])
        return True

    def open_file(self, path):
        if os.name == "nt":
            os.startfile(path)
        else:
            import subprocess
            subprocess.Popen(["open", path])
        return True

    def open_url(self, url):
        import webbrowser
        if url.startswith(("https://", "http://")):
            webbrowser.open(url)
        return True

    def toggle_fullscreen(self):
        self._window.toggle_fullscreen()
        return True


def run_web(port):
    os.environ.setdefault("LY_KEY", "dev")
    from ly import server
    server.KEY = os.environ["LY_KEY"]
    threading.Thread(target=server.start_database, daemon=True).start()
    srv = server.serve(port)
    server.write_mcp_info(srv.server_address[1])
    print("http://127.0.0.1:%d/?k=%s" % (srv.server_address[1], server.KEY), flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        pass
    finally:
        server.clear_mcp_info()
        server.stop_database()


def run_desktop():
    from ly import APP_NAME, single
    if not single.acquire():
        single.activate_existing()
        sys.exit(0)
    _log_to_file()
    if getattr(sys, "frozen", False) and os.name == "nt":
        try:
            import ctypes
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("ZMS.Lyrics")
        except Exception:
            pass
    import webview
    from ly import server
    threading.Thread(target=server.start_database, daemon=True).start()
    srv = server.serve(0)
    server.write_mcp_info(srv.server_address[1])
    url = "http://127.0.0.1:%d/?k=%s" % (srv.server_address[1], server.KEY)
    api = NativeApi()
    win = webview.create_window(APP_NAME, url, js_api=api, width=1400, height=880, min_size=(1100, 680),
                                background_color="#161c24", text_select=False, maximized=True)
    api._window = win
    server.STATE["native"] = api
    server.STATE["quit"] = lambda: win.destroy()

    def on_closed():
        # 關閉視窗＝停止所有工作（語音辨識、影片合成）與資料庫
        from ly import asr, media
        for j in list(asr.JOBS.values()) + list(media.JOBS.values()):
            j["cancel"] = True
        server.clear_mcp_info()
        srv.shutdown()
        server.stop_database()

    win.events.closed += on_closed
    from ly.settings import data_dir
    webview.start(gui="edgechromium" if os.name == "nt" else None, private_mode=False,
                  storage_path=os.path.join(data_dir(), "webview"), debug=bool(os.environ.get("LY_DEBUG")))
    server.clear_mcp_info()
    server.stop_database()
    os._exit(0)


if __name__ == "__main__":
    if "--mcp" in sys.argv:
        from ly.mcp_server import main as mcp_main
        mcp_main()
    elif "--web" in sys.argv:
        i = sys.argv.index("--web")
        run_web(int(sys.argv[i + 1]) if len(sys.argv) > i + 1 else 8740)
    else:
        run_desktop()
