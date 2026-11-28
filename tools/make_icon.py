"""產生程式圖示：web/assets/icon.png（1024）、icon-256.png、icon-180.png、packaging/icon.ico。

資料助秘系列的圓角方塊（紫到青綠漸層）；中間是麥克風＋一行卡拉OK字幕「歌詞」（左半已唱、變色），
旁邊有音符；上方「歌詞字幕編輯」標題列，左下角「資料助秘」標籤。字型用內附的 Noto Sans TC（思源黑體，OFL）。
用法：python tools/make_icon.py（需要 Pillow）
"""
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 1024


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def font(size, weight="Black"):
    for p in (os.path.join(HERE, "web", "assets", "fonts", "NotoSansTC-VF.ttf"), r"C:\Windows\Fonts\msjhbd.ttc"):
        try:
            f = ImageFont.truetype(p, size)
            try:
                f.set_variation_by_name(weight)
            except Exception:
                pass
            return f
        except Exception:
            continue
    return ImageFont.load_default()


def shadow(img, draw_fn, blur=18, alpha=120, offset=(10, 16)):
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(sh), offset, (0, 0, 0, alpha))
    return Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(blur)))


def main():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        gd.line([(0, y), (S, y)], fill=lerp((70, 30, 130), (12, 130, 150), y / S) + (255,))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], radius=220, fill=255)
    img.paste(grad, (0, 0), mask)
    # 舞台光暈
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([180, 260, 844, 860], fill=(255, 120, 200, 70))
    img = Image.alpha_composite(img, Image.composite(glow.filter(ImageFilter.GaussianBlur(70)), Image.new("RGBA", (S, S)), mask))
    gloss = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(gloss).ellipse([-200, -520, S + 200, 420], fill=(255, 255, 255, 30))
    img = Image.alpha_composite(img, Image.composite(gloss, Image.new("RGBA", (S, S)), mask))

    # 麥克風
    def mic(d, o, f=None):
        x, y = 512 + o[0], 300 + o[1]
        d.rounded_rectangle([x - 95, y, x + 95, y + 250], radius=95, fill=f or (235, 238, 245, 255))
        d.arc([x - 140, y + 90, x + 140, y + 330], 0, 180, fill=f or (235, 238, 245, 255), width=26)
        d.rectangle([x - 13, y + 330, x + 13, y + 400], fill=f or (235, 238, 245, 255))
        d.rounded_rectangle([x - 90, y + 392, x + 90, y + 420], radius=14, fill=f or (235, 238, 245, 255))
    img = shadow(img, lambda d, o, f: mic(d, o, f), blur=20, alpha=120)
    d = ImageDraw.Draw(img)
    mic(d, (0, 0))
    # 麥克風網格
    for k in range(5):
        yy = 330 + k * 36
        d.line([(437, yy), (587, yy)], fill=(160, 170, 190, 255), width=8)
    d.rounded_rectangle([417, 300, 607, 550], radius=95, outline=(200, 205, 220, 255), width=8)

    # 卡拉OK字幕列「歌詞」：左邊唱過（青藍）、右邊未唱（白），黑框
    f = font(190)
    txt = "歌詞"
    tx, ty = 512, 770
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.text((tx, ty), txt, font=f, anchor="mm", fill=(255, 255, 255, 255), stroke_width=16, stroke_fill=(20, 24, 60, 255))
    sung = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sung).text((tx, ty), txt, font=f, anchor="mm", fill=(60, 210, 255, 255), stroke_width=16, stroke_fill=(255, 255, 255, 255))
    cut = Image.new("L", (S, S), 0)
    ImageDraw.Draw(cut).rectangle([0, 0, 560, S], fill=255)
    layer.paste(sung, (0, 0), Image.composite(sung, Image.new("RGBA", (S, S)), cut).split()[3])
    img = shadow(img, lambda dd, o, fl: dd.text((tx + o[0], ty + o[1]), txt, font=f, anchor="mm", fill=fl, stroke_width=16, stroke_fill=fl), blur=14, alpha=140)
    img = Image.alpha_composite(img, layer)
    d = ImageDraw.Draw(img)
    # 音符
    nf = font(150, "Bold")
    d.text((800, 420), "♪", font=nf, anchor="mm", fill=(255, 220, 90, 255))
    d.text((225, 470), "♫", font=font(120, "Bold"), anchor="mm", fill=(255, 140, 210, 255))

    # 標題列「歌詞字幕編輯」
    img = shadow(img, lambda dd, o, fl: dd.rounded_rectangle([150 + o[0], 96 + o[1], 874 + o[0], 236 + o[1]], radius=50, fill=fl), blur=14, alpha=90)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([150, 96, 874, 236], radius=50, fill=(58, 28, 110, 255), outline=(200, 150, 255, 255), width=6)
    d.text((512, 162), "歌詞字幕編輯", font=font(92), fill=(255, 255, 255, 255), anchor="mm")
    # 左下「資料助秘」
    d.rounded_rectangle([96, 872, 470, 962], radius=34, fill=(255, 255, 255, 235))
    d.text((283, 915), "資料助秘", font=font(56), fill=(70, 30, 130, 255), anchor="mm")

    os.makedirs(os.path.join(HERE, "web", "assets"), exist_ok=True)
    img.save(os.path.join(HERE, "web", "assets", "icon.png"))
    img.resize((256, 256), Image.LANCZOS).save(os.path.join(HERE, "web", "assets", "icon-256.png"))
    img.resize((180, 180), Image.LANCZOS).save(os.path.join(HERE, "web", "assets", "icon-180.png"))
    os.makedirs(os.path.join(HERE, "packaging"), exist_ok=True)
    img.save(os.path.join(HERE, "packaging", "icon.ico"), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("ok")


if __name__ == "__main__":
    main()
