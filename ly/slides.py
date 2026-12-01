"""段落風景照片（電腦版輸出 KTV 影片用）：依時間逐格畫出照片＋Ken Burns 動態＋段落轉場，送進 FFmpeg。

規則和網頁的 web/js/slides.js 一致（預覽看到的就是輸出的）：
  slides = [{a: 毫秒, photo: 檔案路徑, trans: 轉場, motion: 動態}]，a＝照片完全出現的時間；轉場在 [a - td, a]；
  第一張從黑色淡入；第 i 張的 Ken Burns 期間是 [a_i - td, a_{i+1}]（最後一張到 end）。
"""
import math

import numpy as np
from PIL import Image


def _ease(x):
    x = min(1.0, max(0.0, x))
    return 0.5 - 0.5 * math.cos(math.pi * x)


def _kb(motion, u):
    u = _ease(u)
    lerp = lambda a, b: a + (b - a) * u  # noqa: E731
    if motion == "out":
        return 1.16 - 0.16 * u, 0.5, 0.5
    if motion == "left":
        return 1.12, lerp(0.85, 0.15), 0.5
    if motion == "right":
        return 1.12, lerp(0.15, 0.85), 0.5
    if motion == "up":
        return 1.12, 0.5, lerp(0.8, 0.2)
    if motion == "down":
        return 1.12, 0.5, lerp(0.2, 0.8)
    return 1.0 + 0.16 * u, 0.5, 0.5


class Slideshow:
    def __init__(self, slides, td, end, size):
        self.sl = sorted([dict(s) for s in slides], key=lambda s: s["a"])
        self.td = max(100, int(td or 1200))
        self.end = max(int(end or 0), (self.sl[-1]["a"] + 8000) if self.sl else 0)
        self.W, self.H = size
        self._img = {}
        if self.sl:
            self.sl[0]["a"] = min(self.sl[0]["a"], self.td)
        for i in range(1, len(self.sl)):
            self.sl[i]["a"] = max(self.sl[i]["a"], self.sl[i - 1]["a"] + self.td + 800)
        W, H = self.W, self.H
        ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
        self.xs, self.ys = xs, ys
        self.rad = np.hypot(xs - W / 2, ys - H / 2)
        ang = np.arctan2(xs - W / 2, -(ys - H / 2))                 # 12 點鐘＝0，順時針增加
        # 字幕看得清楚：整張調暗 12%，下方 40% 再漸層加暗到 45%（和網頁版 dim() 一樣）
        g = np.clip((ys[:, :1] - H * 0.6) / (H * 0.4), 0, 1) * 0.45
        self.keep = ((1 - 0.12) * (1 - g))[..., None].astype(np.float32)   # H×1×1，乘上去即可
        self.ang = np.where(ang < 0, ang + 2 * np.pi, ang)

    def image(self, path):
        im = self._img.get(path)
        if im is None:
            im = Image.open(path).convert("RGB")
            if len(self._img) > 6:                                 # 只留最近幾張，省記憶體
                self._img.pop(next(iter(self._img)))
            self._img[path] = im
        return im

    def _photo(self, i, t):
        """第 i 張照片在時間 t 的畫面（numpy uint8 H×W×3）。"""
        s = self.sl[i]
        t0 = s["a"] - self.td
        t1 = self.sl[i + 1]["a"] if i + 1 < len(self.sl) else self.end
        z, fx, fy = _kb(s.get("motion") or "in", (t - t0) / max(1, t1 - t0))
        im = self.image(s["photo"])
        pw, ph = im.size
        sc = max(self.W / pw, self.H / ph) * z
        vw, vh = self.W / sc, self.H / sc
        cx, cy = vw / 2 + fx * (pw - vw), vh / 2 + fy * (ph - vh)
        # 照片上 (cx±vw/2, cy±vh/2) 這一塊縮放成 W×H（小數座標，和網頁 drawImage 一樣；resize 有 SIMD 加速，比 AFFINE 快很多）
        box = (cx - vw / 2, cy - vh / 2, cx + vw / 2, cy + vh / 2)
        return np.asarray(im.resize((self.W, self.H), Image.BILINEAR, box=box))

    def _trans(self, tid, A, B, p):
        W, H = self.W, self.H
        q = _ease(p)
        if tid in ("fadeblack", "fadewhite"):
            bg = 0.0 if tid == "fadeblack" else 255.0
            if p < 0.5:
                k = 1 - p * 2
                return (A.astype(np.float32) * k + bg * (1 - k)).astype(np.uint8)
            k = p * 2 - 1
            return (B.astype(np.float32) * k + bg * (1 - k)).astype(np.uint8)
        if tid == "slideleft" or tid == "slideright":
            out = np.empty_like(A)
            off = int(round(W * q))
            if tid == "slideleft":
                out[:, :W - off] = A[:, off:]
                out[:, W - off:] = B[:, :off]
            else:
                out[:, off:] = A[:, :W - off]
                out[:, :off] = B[:, W - off:]
            return out
        if tid == "zoomin":
            z = 1 + 0.6 * q
            cw, ch = W / z, H / z
            x0, y0 = (W - cw) / 2, (H - ch) / 2
            Az = np.asarray(Image.fromarray(A).resize((W, H), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch)))
            k = 1 - q
            return (Az.astype(np.float32) * k + B.astype(np.float32) * (1 - k)).astype(np.uint8)
        if tid == "smoothleft":
            e = 0.2
            x0 = W * (1 - q * (1 + e))
            m = np.clip((self.xs - x0) / (W * e), 0, 1)[..., None]
            return (A.astype(np.float32) * (1 - m) + B.astype(np.float32) * m).astype(np.uint8)
        mask = None
        R = math.hypot(W, H) / 2
        if tid == "wipeleft":
            mask = self.xs >= W * (1 - q)
        elif tid == "wiperight":
            mask = self.xs < W * q
        elif tid == "wipeup":
            mask = self.ys >= H * (1 - q)
        elif tid == "wipedown":
            mask = self.ys < H * q
        elif tid == "circleopen":
            mask = self.rad <= R * q
        elif tid == "circleclose":
            mask = self.rad > R * (1 - q)
        elif tid == "horzopen":
            mask = np.abs(self.ys - H / 2) < H / 2 * q
        elif tid == "vertopen":
            mask = np.abs(self.xs - W / 2) < W / 2 * q
        elif tid == "radial":
            mask = self.ang <= 2 * np.pi * q
        if mask is not None:
            return np.where(mask[..., None], B, A)
        return (A.astype(np.float32) * (1 - q) + B.astype(np.float32) * q).astype(np.uint8)      # fade

    def frame(self, t):
        """時間 t（毫秒）的一格畫面（還沒調暗；調暗由 FFmpeg 疊 dim_png 做），回傳 rgb24 位元組。"""
        return self._frame(t).tobytes()

    def dim_png(self, path):
        """字幕看得清楚的暗化遮罩（黑色＋透明度），FFmpeg overlay 用。"""
        alpha = ((1 - self.keep[..., 0]) * 255).round().astype(np.uint8)
        a = np.broadcast_to(alpha, (self.H, self.W))
        rgba = np.zeros((self.H, self.W, 4), np.uint8)
        rgba[..., 3] = a
        Image.fromarray(rgba, "RGBA").save(path)
        return path

    def _frame(self, t):
        if not self.sl:
            return np.zeros((self.H, self.W, 3), np.uint8)
        td = self.td
        i = 0
        while i + 1 < len(self.sl) and t >= self.sl[i + 1]["a"] - td:
            i += 1
        if i == 0 and t < self.sl[0]["a"]:
            k = _ease((t - (self.sl[0]["a"] - td)) / td)
            return (self._photo(0, t).astype(np.float32) * k).astype(np.uint8)
        if i > 0 and t < self.sl[i]["a"]:
            A, B = self._photo(i - 1, t), self._photo(i, t)
            return self._trans(self.sl[i].get("trans") or "fade", A, B, (t - (self.sl[i]["a"] - td)) / td)
        return self._photo(i, t)
