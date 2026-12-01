"""內建圖庫：台灣著名風景區 60 張（預覽／KTV 影片依段落自動換照片用）。

照片全部來自 Wikimedia Commons（維基共享資源），只收自由授權（CC BY／CC BY-SA／CC0／公眾領域），
每張都記錄作者、授權與來源網址（web/assets/gallery/taiwan/gallery.json；程式內「照片來源與授權」會顯示）。

用法：python tools/fetch_gallery.py            依清單搜尋、自動挑最適合的一張、裁成 16:9（1600×900）＋縮圖（320×180）
      python tools/fetch_gallery.py tw07=3      第 tw07 張改用第 3 個候選（看過總覽圖覺得不合適時）
      python tools/fetch_gallery.py --sheet     只重做總覽圖（tools/gallery-sheet-*.jpg，不進 git）
"""
import html
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "web", "assets", "gallery", "taiwan")
CAND = os.path.join(HERE, "tools", "gallery-candidates.json")
UA = {"User-Agent": "zms-lyrics-gallery/1.0 (open-source karaoke subtitle editor)"}
W, H, TW, TH = 1600, 900, 320, 180

# (代號, 中文名稱, 地區, Commons 搜尋字)
SPOTS = [
    ("tw01", "台北101", "台北", "Taipei 101 skyline"),
    ("tw02", "陽明山擎天崗", "台北", "Qingtiangang Yangmingshan grassland"),
    ("tw03", "淡水漁人碼頭", "新北", "Tamsui Fisherman's Wharf"),
    ("tw04", "九份山城", "新北", "Jiufen"),
    ("tw05", "野柳女王頭", "新北", "Yehliu Geopark"),
    ("tw06", "十分瀑布", "新北", "Shifen Waterfall"),
    ("tw07", "金瓜石", "新北", "Jinguashi Taiwan"),
    ("tw08", "鼻頭角", "新北", "Bitou Cape"),
    ("tw09", "烏來瀑布", "新北", "Wulai Waterfall"),
    ("tw10", "基隆和平島", "基隆", "Heping Island Keelung"),
    ("tw11", "龜山島", "宜蘭", "Guishan Island Yilan"),
    ("tw12", "太平山翠峰湖", "宜蘭", "Cuifeng Lake Taipingshan"),
    ("tw13", "梅花湖", "宜蘭", "Meihua Lake Yilan"),
    ("tw14", "石門水庫", "桃園", "Shimen Reservoir"),
    ("tw15", "拉拉山", "桃園", "Lalashan"),
    ("tw16", "小烏來瀑布", "桃園", "Xiaowulai Waterfall"),
    ("tw17", "龍騰斷橋", "苗栗", "Longteng Bridge"),
    ("tw18", "三義勝興村", "苗栗", "Shengxing Sanyi Miaoli"),
    ("tw19", "武陵農場", "台中", "Wuling Farm"),
    ("tw20", "高美濕地", "台中", "Gaomei Wetlands"),
    ("tw21", "彩虹眷村", "台中", "Rainbow Village Taichung"),
    ("tw22", "東海大學路思義教堂", "台中", "Luce Memorial Chapel"),
    ("tw23", "合歡山", "南投", "Hehuanshan"),
    ("tw24", "清境農場", "南投", "Cingjing Farm"),
    ("tw25", "日月潭", "南投", "Sun Moon Lake Nantou lake view"),
    ("tw26", "溪頭", "南投", "Xitou Nature Education Area"),
    ("tw27", "集集車站", "南投", "Jiji Station"),
    ("tw28", "鹿港老街", "彰化", "Lukang Old Street"),
    ("tw29", "八卦山大佛", "彰化", "Baguashan Great Buddha"),
    ("tw30", "阿里山", "嘉義", "Alishan National Scenic Area"),
    ("tw31", "奮起湖", "嘉義", "Fenqihu"),
    ("tw32", "玉山", "南投", "Yushan Jade Mountain"),
    ("tw33", "故宮南院", "嘉義", "Southern Branch National Palace Museum"),
    ("tw34", "安平古堡", "台南", "Anping Fort"),
    ("tw35", "赤崁樓", "台南", "Chihkan Tower"),
    ("tw36", "七股鹽山", "台南", "Cigu Salt Mountain"),
    ("tw37", "井仔腳瓦盤鹽田", "台南", "Jingzaijiao Tile-paved Salt Fields"),
    ("tw38", "蓮池潭龍虎塔", "高雄", "Dragon and Tiger Pagodas"),
    ("tw39", "西子灣", "高雄", "Sizihwan"),
    ("tw40", "佛光山", "高雄", "Fo Guang Shan Buddha Museum"),
    ("tw41", "旗津", "高雄", "Cijin Island Kaohsiung Taiwan"),
    ("tw42", "墾丁", "屏東", "Kenting National Park"),
    ("tw43", "鵝鑾鼻燈塔", "屏東", "Eluanbi Lighthouse"),
    ("tw44", "龍磐公園", "屏東", "Longpan Kenting"),
    ("tw45", "小琉球花瓶岩", "屏東", "Liuqiu Vase Rock"),
    ("tw46", "大鵬灣", "屏東", "Dapeng Bay"),
    ("tw47", "太魯閣", "花蓮", "Taroko Gorge"),
    ("tw48", "清水斷崖", "花蓮", "Qingshui Cliff"),
    ("tw49", "七星潭", "花蓮", "Qixingtan Beach"),
    ("tw50", "六十石山", "花蓮", "Liushidan Mountain"),
    ("tw51", "石梯坪", "花蓮", "Shitiping Hualien Taiwan"),
    ("tw52", "伯朗大道", "台東", "Mr. Brown Avenue Chishang"),
    ("tw53", "三仙台", "台東", "Sanxiantai"),
    ("tw54", "多良車站", "台東", "Duoliang Station Taitung Taiwan"),
    ("tw55", "都蘭", "台東", "Dulan Taitung Taiwan"),
    ("tw56", "綠島", "台東", "Green Island Taiwan"),
    ("tw57", "蘭嶼", "台東", "Orchid Island Lanyu"),
    ("tw58", "澎湖雙心石滬", "澎湖", "Twin Hearts Stone Weir Penghu"),
    ("tw59", "金門", "金門", "Kinmen"),
    ("tw60", "馬祖芹壁", "連江", "Qinbi Village Matsu"),
]
OK_LICENSE = re.compile(r"^(CC0|Public domain|PD|CC BY(-SA)? [1-4]\.0)", re.I)
BAD_WORDS = re.compile(r"statue|lion|sign|map|logo|plaque|stamp|interior|inside|menu|food|dish|ticket|people|portrait|"
                       r"close-?up|detail|insect|bird|flower|butterfly|museum exhibit|car|bus|train interior|night market|"
                       r"diagram|panorama.*360|\.svg|\.tif", re.I)


def api(params):
    u = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(dict(params, format="json"))
    for k in range(4):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40))
        except Exception:
            time.sleep(2 + 3 * k)
    return {}


def strip(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


def candidates(search):
    found = {}
    for qy in (search + " incategory:Quality_images", search + " incategory:Featured_pictures_on_Wikimedia_Commons",
               search + " filetype:bitmap"):
        d = api({"action": "query", "generator": "search", "gsrnamespace": 6, "gsrsearch": qy, "gsrlimit": 20,
                 "prop": "imageinfo", "iiprop": "url|size|extmetadata|mime", "iiurlwidth": 1920})
        for pg in ((d.get("query") or {}).get("pages") or {}).values():
            if pg["title"] in found or not pg.get("imageinfo"):
                continue
            ii = pg["imageinfo"][0]
            md = ii.get("extmetadata", {})
            lic = (md.get("LicenseShortName") or {}).get("value", "")
            if ii.get("mime") != "image/jpeg" or not OK_LICENSE.match(lic):
                continue
            w, h = ii["width"], ii["height"]
            if w < 1600 or not (1.3 <= w / h <= 2.1) or BAD_WORDS.search(pg["title"]):
                continue
            score = (3 if "Quality" in qy or "Featured" in qy else 0) + (1 if w >= 3000 else 0) - abs(w / h - 1.6) \
                + (1 if lic.upper().startswith(("CC0", "PUBLIC", "PD", "CC BY ")) and "SA" not in lic.upper() else 0)
            found[pg["title"]] = dict(title=pg["title"], thumb=ii.get("thumburl") or ii["url"], page=ii.get("descriptionurl"),
                                      width=w, height=h, license=lic, license_url=(md.get("LicenseUrl") or {}).get("value", ""),
                                      artist=strip((md.get("Artist") or {}).get("value", ""))[:120], score=round(score, 2))
        time.sleep(0.5)
    return sorted(found.values(), key=lambda c: -c["score"])


def save(spot, cand):
    sid = spot[0]
    raw = urllib.request.urlopen(urllib.request.Request(cand["thumb"], headers=UA), timeout=60).read()
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    r = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    x, y = (im.width - W) // 2, max(0, int((im.height - H) * 0.45))     # 稍微偏上（天空少一點、景多一點）
    im = im.crop((x, y, x + W, y + H))
    im.save(os.path.join(OUT, sid + ".jpg"), quality=76, optimize=True, progressive=True)
    im.resize((TW, TH), Image.LANCZOS).save(os.path.join(OUT, "thumb", sid + ".jpg"), quality=78, optimize=True)


def sheet():
    meta = json.load(open(os.path.join(OUT, "gallery.json"), encoding="utf-8"))["photos"]
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/msjh.ttc", 18)
    except OSError:
        font = ImageFont.load_default()
    for part in range(0, len(meta), 30):
        grid = Image.new("RGB", (6 * TW, 5 * (TH + 26)), (20, 24, 30))
        d = ImageDraw.Draw(grid)
        for k, p in enumerate(meta[part:part + 30]):
            th = Image.open(os.path.join(OUT, "thumb", p["id"] + ".jpg"))
            x, y = (k % 6) * TW, (k // 6) * (TH + 26)
            grid.paste(th, (x, y))
            d.text((x + 4, y + TH + 2), p["id"] + " " + p["name"], fill=(255, 230, 120), font=font)
        grid.save(os.path.join(HERE, "tools", "gallery-sheet-%d.jpg" % (part // 30 + 1)), quality=85)


def main():
    os.makedirs(os.path.join(OUT, "thumb"), exist_ok=True)
    if "--sheet" in sys.argv:
        return sheet()
    picks = dict(a.split("=") for a in sys.argv[1:] if "=" in a)
    cands = json.load(open(CAND, encoding="utf-8")) if os.path.exists(CAND) else {}
    meta_path = os.path.join(OUT, "gallery.json")
    meta = {p["id"]: p for p in json.load(open(meta_path, encoding="utf-8"))["photos"]} if os.path.exists(meta_path) else {}
    for spot in SPOTS:
        sid, name, region, search = spot
        if picks and sid not in picks:
            continue
        if sid not in cands:
            cands[sid] = candidates(search)
            json.dump(cands, open(CAND, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        cs = cands[sid]
        if not cs:
            print("找不到", sid, name)
            continue
        c = cs[min(int(picks.get(sid, 0)), len(cs) - 1)]
        if sid in meta and not picks and os.path.exists(os.path.join(OUT, sid + ".jpg")):
            continue
        save(spot, c)
        meta[sid] = dict(id=sid, name=name, region=region, title=c["title"].replace("File:", ""), artist=c["artist"],
                         license=c["license"], license_url=c["license_url"], source=c["page"])
        print(sid, name, "←", c["title"][:70], c["license"])
        time.sleep(0.3)
    photos = [meta[s[0]] for s in SPOTS if s[0] in meta]
    json.dump({"name": "台灣著名風景區", "source": "Wikimedia Commons", "photos": photos},
              open(meta_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    sheet()
    print("共", len(photos), "張")


if __name__ == "__main__":
    main()
