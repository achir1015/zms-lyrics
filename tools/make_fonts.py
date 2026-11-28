"""從 Noto Sans TC 可變字型產生固定粗細的字型檔（libass 不會套用可變字型的粗細，預設還會用到最細的 Thin）。
同一個字族名稱「Noto Sans TC」，libass 會依 ASS 的 Bold（字重）自動挑最接近的一個。
用法：python tools/make_fonts.py（需要 pip install fonttools）"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FD = os.path.join(HERE, "web", "assets", "fonts")
WEIGHTS = [(300, "Light"), (400, "Regular"), (500, "Medium"), (700, "Bold"), (900, "Black")]

for w, sub in WEIGHTS:
    f = TTFont(os.path.join(HERE, "tools", "fonts", "NotoSansTC-VF.ttf"))
    s = instancer.instantiateVariableFont(f, {"wght": w}, updateFontNames=True)
    s["OS/2"].usWeightClass = w
    if w == 700:
        s["OS/2"].fsSelection = (s["OS/2"].fsSelection | 0x20) & ~0x40      # BOLD
        s["head"].macStyle |= 1
    elif w == 400:
        s["OS/2"].fsSelection = (s["OS/2"].fsSelection | 0x40) & ~0x20      # REGULAR
        s["head"].macStyle &= ~1
    else:
        s["OS/2"].fsSelection &= ~0x60
        s["head"].macStyle &= ~1
    nm = s["name"]
    # 字族一律「Noto Sans TC」，子字族寫粗細（Windows 的 typographic family＝ID 16）
    for rec in list(nm.names):
        if rec.nameID in (1, 16):
            rec.string = "Noto Sans TC"
        elif rec.nameID in (2, 17):
            rec.string = sub
        elif rec.nameID == 4:
            rec.string = "Noto Sans TC " + sub
        elif rec.nameID == 6:
            rec.string = "NotoSansTC-" + sub
    out = os.path.join(FD, "NotoSansTC-%s.ttf" % sub)
    s.save(out)
    print(out, os.path.getsize(out) // 1024, "KB")
