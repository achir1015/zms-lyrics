package com.achir.zmslyrics;

import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 其他 App 送歌進來（Android 版的 Suno歌詞產生器「送到歌詞字幕編輯」）：
 *   Intent 動作 com.achir.zmslyrics.IMPORT_SONG，EXTRA_STREAM＝MP3、"ass"＝卡拉OK字幕（content:// 並附讀取權限），
 *   另有 name、artist、lyrics。
 * 這裡馬上把檔案複製到 App 自己的 inbox/<代號>/（權限只在這次有效），再請網頁（local.js 的 __zmsInbox）匯入成新歌曲並打開。
 * 網頁讀 inbox：GET /__inbox（清單）、GET /__inbox/<代號>/<檔名>、POST /__inbox_done?id=<代號>（收完刪除）— 和 iPhone／iPad 版相同。
 */
final class Inbox {
    static final String ACTION = "com.achir.zmslyrics.IMPORT_SONG";

    static File dir(MainActivity a) { return new File(a.getFilesDir(), "inbox"); }

    static void receive(final MainActivity a, final Intent it) {
        if (it == null || !ACTION.equals(it.getAction())) return;
        final Uri audio = it.getParcelableExtra(Intent.EXTRA_STREAM);
        final Uri ass = it.getParcelableExtra("ass");
        if (audio == null) return;
        final String name = str(it.getStringExtra("name")), artist = str(it.getStringExtra("artist")), lyrics = str(it.getStringExtra("lyrics"));
        new Thread(() -> {
            try {
                File d = new File(dir(a), UUID.randomUUID().toString());
                if (!d.mkdirs()) throw new Exception("無法建立暫存資料夾");
                copy(a, audio, new File(d, "song.mp3"));
                boolean hasAss = false;
                if (ass != null) { try { copy(a, ass, new File(d, "song.ass")); hasAss = true; } catch (Exception ignored) { } }
                JSONObject meta = new JSONObject().put("name", name).put("artist", artist).put("lyrics", lyrics).put("from", "Suno歌詞產生器")
                        .put("audio", "song.mp3").put("ass", hasAss ? "song.ass" : "");
                write(new File(d, "meta.json"), meta.toString().getBytes(StandardCharsets.UTF_8));   // 最後才寫：有它才算收完整
                a.js("window.__zmsInbox && window.__zmsInbox()");
            } catch (Exception e) {
                a.alert("沒有收到送來的歌曲（" + e.getMessage() + "）。\n請回到 Suno歌詞產生器，再按一次「送到歌詞字幕編輯」。");
            }
        }).start();
    }

    static String str(String s) { return s == null ? "" : s; }

    static void copy(MainActivity a, Uri from, File to) throws Exception {
        long total = 0;
        try (InputStream in = a.getContentResolver().openInputStream(from); OutputStream out = new FileOutputStream(to)) {
            if (in == null) throw new Exception("讀不到檔案");
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); total += n; }
        }
        if (total == 0) throw new Exception("檔案是空的");
    }

    static void write(File f, byte[] data) throws Exception {
        try (OutputStream out = new FileOutputStream(f)) { out.write(data); }
    }

    static boolean safe(String s) { return s != null && !s.isEmpty() && !s.contains("/") && !s.contains("\\") && !s.contains(".."); }

    static WebResourceResponse serve(MainActivity a, Uri u) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        h.put("Cross-Origin-Resource-Policy", "same-origin");
        try {
            String p = u.getPath();
            File root = dir(a);
            if ("/__inbox".equals(p)) {
                JSONArray list = new JSONArray();
                File[] ds = root.listFiles();
                if (ds != null) {
                    Arrays.sort(ds);
                    for (File d : ds) {
                        File m = new File(d, "meta.json");
                        if (!m.isFile()) continue;
                        byte[] b = new byte[(int) m.length()];
                        try (InputStream in = new FileInputStream(m)) { int off = 0, n; while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n; }
                        list.put(new JSONObject().put("id", d.getName()).put("meta", new JSONObject(new String(b, StandardCharsets.UTF_8))));
                    }
                }
                return new WebResourceResponse("application/json", "utf-8", 200, "OK", h, new ByteArrayInputStream(list.toString().getBytes(StandardCharsets.UTF_8)));
            }
            if ("/__inbox_done".equals(p)) {
                String id = u.getQueryParameter("id");
                if (safe(id)) {
                    File d = new File(root, id);
                    File[] fs = d.listFiles();
                    if (fs != null) for (File f : fs) f.delete();
                    d.delete();
                }
                return new WebResourceResponse("application/json", "utf-8", 200, "OK", h, new ByteArrayInputStream("{\"ok\":true}".getBytes(StandardCharsets.UTF_8)));
            }
            String[] seg = p.substring("/__inbox/".length()).split("/");
            if (seg.length == 2 && safe(seg[0]) && safe(seg[1])) {
                File f = new File(new File(root, seg[0]), seg[1]);
                if (f.isFile()) {
                    h.put("Content-Length", String.valueOf(f.length()));
                    return new WebResourceResponse(MainActivity.mime(f.getName()), null, 200, "OK", h, new FileInputStream(f));
                }
            }
        } catch (Exception ignored) { }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
    }
}
