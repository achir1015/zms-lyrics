/* 段落風景照片：內建圖庫（台灣著名風景區 60 張），依歌曲段落自動配一張（同一首歌不重複），
 * 照片以 Ken Burns 動態（慢慢推近、拉遠、平移）出現，段落與段落之間有轉場動畫。
 * 預覽、線上版／手機版錄影都用這裡的 Canvas 繪製；電腦版輸出由 ly/slides.py 用同一套規則逐格畫（PIL＋numpy），兩邊看起來一樣。
 * 資料：doc.slides = { seed, trans, motion, td, per（每幾句換一張，0＝只依段落）, paras:[{ first:行id 或 at:毫秒, photo, trans, motion }] }；啟用＝doc.preview.bg === 'slides'。
 * 段落的時間每次都從目前的字幕算（改了歌詞時間，照片會跟著走）。 */
(function () {
  const LY = window.LY;
  const { h } = LY;
  const A = LY.ASS, S = LY.S;
  const SL = (LY.Slides = {});
  const BASE = 'assets/gallery/taiwan/';
  SL.TRANS = [
    ['fade', '淡入淡出'], ['fadeblack', '淡出到黑'], ['fadewhite', '閃白'], ['wipeleft', '向左擦除'], ['wiperight', '向右擦除'],
    ['wipeup', '向上擦除'], ['wipedown', '向下擦除'], ['slideleft', '向左推移'], ['slideright', '向右推移'], ['circleopen', '圓形展開'],
    ['circleclose', '圓形收合'], ['horzopen', '上下打開'], ['vertopen', '左右打開'], ['radial', '時鐘掃過'], ['smoothleft', '柔邊擦除'], ['zoomin', '放大淡出'],
  ];
  SL.MOTIONS = [['in', '慢慢推近'], ['out', '慢慢拉遠'], ['left', '向左平移'], ['right', '向右平移'], ['up', '向上平移'], ['down', '向下平移']];
  const TRANS_IDS = SL.TRANS.map((t) => t[0]), MOTION_IDS = SL.MOTIONS.map((m) => m[0]);

  // ------------------------------------------------------------ 圖庫
  let gal = null;
  SL.gallery = async function () {
    if (gal) return gal;
    const r = await fetch(BASE + 'gallery.json');
    if (!r.ok) throw new Error('讀不到內建圖庫');
    gal = await r.json();
    gal.byId = Object.fromEntries(gal.photos.map((p) => [p.id, p]));
    return gal;
  };
  SL.photoURL = (id) => BASE + id + '.jpg';
  SL.thumbURL = (id) => BASE + 'thumb/' + id + '.jpg';
  const imgs = new Map();                  // id → { img, ok, tries }
  // 讀照片：先在背景解碼完才算好（第一次畫不會卡一下）；讀失敗過 1.5 秒自動重試（最多 3 次），不會一直空白
  SL.image = function (id) {
    let r = imgs.get(id);
    if (!r || (r.failed && Date.now() > r.retryAt && r.tries < 3)) {
      const tries = r ? r.tries + 1 : 0;
      r = { img: new Image(), ok: false, tries, failed: false, retryAt: 0 };
      r.img.decoding = 'async';
      const done = () => { if (imgs.get(id) === r) { r.ok = true; SL.redraw(); } };
      r.img.onload = () => { if (r.img.decode) r.img.decode().then(done, done); else done(); };
      r.img.onerror = () => { r.failed = true; r.retryAt = Date.now() + 1500; };
      r.img.src = SL.photoURL(id) + (tries ? '?r=' + tries : '');
      imgs.set(id, r);
    }
    return r.ok ? r.img : null;
  };
  // 只留目前前後幾張在記憶體（iPhone 記憶體有限：1600×900 一張解碼後約 6 MB），其他的放掉
  // 錄 KTV 影片時（preload 全部＋一直用指定時間軸畫）不放掉：最近 30 秒內有錄影在畫就保留 pinned 的照片
  let pinned = new Set(), pinnedAt = 0;
  function keepOnly(ids) {
    const pin = Date.now() - pinnedAt < 30000;
    for (const id of imgs.keys()) if (!ids.has(id) && !(pin && pinned.has(id))) imgs.delete(id);
  }
  // 全部讀好（含解碼）才回來；讀不到的重試完或等超過 20 秒就略過
  SL.preload = function (ids) {
    pinned = new Set(ids); pinnedAt = Date.now();
    return Promise.all(ids.map((id) => new Promise((res) => {
      const t0 = Date.now();
      const chk = () => { const r = imgs.get(id); if (SL.image(id) || (r && r.failed && r.tries >= 3) || Date.now() - t0 > 20000) return res(); setTimeout(chk, 100); };
      chk();
    })));
  };

  // ------------------------------------------------------------ 亂數（固定種子：同一首歌每次打開都一樣）
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ------------------------------------------------------------ 分段
  // 主要樣式的歌詞行，依時間排；句與句之間空了 2.5 秒以上（間奏、換段）＝新段落；
  // per＝每幾句換一張照片（預設 2：40 句的歌約 20 張）；per＝0 是舊規則：一段最多 8 句，唱滿 4 句後遇到 1.2 秒以上的空檔也換段。
  const sungEnd = (e) => { if (!A.hasKaraoke(e.text)) return e.end; let t = e.start; for (const s of LY.Kara.parseSyls(e)) t += s.dur; return Math.max(t, e.start); };   // 卡拉OK動畫完成的時間
  function lines(doc) {
    const st = LY.FX.mainStyle(doc);
    return doc.events.filter((e) => LY.isLyric(e) && e.style === st && A.strip(e.text).trim()).sort((a, b) => a.start - b.start);
  }
  SL.PER = [['1', '每 1 句'], ['2', '每 2 句'], ['3', '每 3 句'], ['4', '每 4 句'], ['6', '每 6 句'], ['0', '只依段落（停頓較久處）']];
  SL.segment = function (doc, per) {
    const ls = lines(doc), groups = [];
    let cur = null;
    for (let i = 0; i < ls.length; i++) {
      const e = ls[i], gap = i ? e.start - sungEnd(ls[i - 1]) : Infinity;
      const len = cur ? cur.length : 0, span = cur ? e.start - cur[0].start : 0;
      if (!cur || gap >= 2500 || (per ? len >= per : (len >= 8 || (len >= 4 && gap >= 1200 && span >= 15000)))) { cur = []; groups.push(cur); }
      cur.push(e);
    }
    return groups;
  };

  // ------------------------------------------------------------ 產生（分段＋挑照片＋轉場＋動態）
  SL.build = async function (opt) {
    opt = opt || {};
    const g = await SL.gallery();
    const old = S.doc.slides || {};
    const seed = opt.reseed || !old.seed ? (Math.random() * 1e9) | 0 : old.seed;
    const trans = opt.trans || old.trans || 'random', motion = opt.motion || old.motion || 'random';
    const td = opt.td || old.td || 1200;
    const per = opt.per !== undefined ? +opt.per : (old.per !== undefined ? +old.per : 2);
    const rnd = rng(seed);
    const groups = SL.segment(S.doc, per);
    let paras;
    if (groups.length) paras = groups.map((gr) => ({ first: gr[0].id }));
    else {                                       // 還沒有歌詞：每 20 秒換一張
      const dur = (S.proj && S.proj.duration ? S.proj.duration * 1000 : 0) || 60000;
      paras = []; for (let t = 0; t < dur - 5000; t += 20000) paras.push({ at: t });
    }
    // keep：重新分段時，開頭同一句的段落保留原本挑好的照片、轉場、動畫
    const kept = new Map(), used = new Set();
    if (opt.keep && old.paras) for (const o of old.paras) if (o.first && !kept.has(o.first)) kept.set(o.first, o);
    for (const p of paras) { const o = p.first && kept.get(p.first); if (o && !used.has(o.photo)) { p.photo = o.photo; p.trans = o.trans; p.motion = o.motion; p.kept = true; used.add(o.photo); } }
    // 照片：整個圖庫洗牌後依序取（不重複）；段落比照片多時再洗一輪，並避開和前一張相同
    let deck = [], prev = null, round = 0;
    for (const p of paras) {
      if (p.kept) { delete p.kept; prev = p.photo; continue; }
      if (!deck.length) { deck = shuffle(g.photos.map((x) => x.id).filter((x) => round || !used.has(x)), rnd); round++; if (deck[0] === prev && deck.length > 1) deck.push(deck.shift()); }
      p.photo = deck.shift(); prev = p.photo;
      let tr = trans === 'random' ? TRANS_IDS[Math.floor(rnd() * TRANS_IDS.length)] : trans;
      p.trans = tr;
      p.motion = motion === 'random' ? MOTION_IDS[Math.floor(rnd() * MOTION_IDS.length)] : motion;
    }
    return { seed, trans, motion, td, per, paras };
  };
  SL.enabled = () => !!(S.doc && S.doc.preview && S.doc.preview.bg === 'slides' && S.doc.slides && S.doc.slides.paras && S.doc.slides.paras.length);

  // ------------------------------------------------------------ 時間軸（每次都依目前字幕計算）
  // 回傳 [{ a, photo, trans, motion }]：a＝照片完全出現的時間（毫秒）；轉場在 [a - td, a]；第一張從 0 淡入。
  SL.timeline = function (doc, durMs) {
    doc = doc || S.doc;
    const sd = doc && doc.slides;
    if (!sd || !sd.paras) return [];
    const td = sd.td || 1200;
    const ls = lines(doc), idx = new Map(ls.map((e, i) => [e.id, i]));
    const out = [];
    for (let pi = 0; pi < sd.paras.length; pi++) {
      const p = sd.paras[pi];
      let a;
      if (p.at !== undefined) a = p.at;
      else {
        const i = idx.get(p.first);
        if (i === undefined) continue;                     // 那一句被刪掉了：這張照片跳過
        const first = ls[i], prevEnd = i > 0 ? sungEnd(ls[i - 1]) : 0;
        // 前一段唱完後才開始轉場，最好在這段開始唱前 0.3 秒完全出現
        a = Math.max(prevEnd + td * 0.8, first.start - 300);
        a = Math.min(a, first.start + td);                 // 空檔太短：轉場稍微壓到這段開頭
      }
      out.push({ a: Math.max(0, Math.round(a)), photo: p.photo, trans: p.trans || 'fade', motion: p.motion || 'in', pi });
    }
    out.sort((x, y) => x.a - y.a);
    if (out.length) out[0].a = Math.min(out[0].a, td);      // 第一張：歌曲一開始就淡入
    for (let i = 1; i < out.length; i++) out[i].a = Math.max(out[i].a, out[i - 1].a + td + 800);
    out.td = td;
    out.end = Math.max(durMs || 0, out.length ? out[out.length - 1].a + 8000 : 0);
    return out;
  };

  // ------------------------------------------------------------ 繪製（和 ly/slides.py 規則一致）
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));
  // Ken Burns：u＝這張照片顯示期間的進度（0～1）
  function kb(motion, u) {
    u = ease(u);
    const L = (a, b) => a + (b - a) * u;
    switch (motion) {
      case 'out': return { z: L(1.16, 1.0), fx: 0.5, fy: 0.5 };
      case 'left': return { z: 1.12, fx: L(0.85, 0.15), fy: 0.5 };
      case 'right': return { z: 1.12, fx: L(0.15, 0.85), fy: 0.5 };
      case 'up': return { z: 1.12, fx: 0.5, fy: L(0.8, 0.2) };
      case 'down': return { z: 1.12, fx: 0.5, fy: L(0.2, 0.8) };
      default: return { z: L(1.0, 1.16), fx: 0.5, fy: 0.5 };
    }
  }
  // 照片依 Ken Burns 參數裁切後填滿 W×H
  function drawPhoto(ctx, img, k, W, H) {
    const pw = img.naturalWidth || img.width, ph = img.naturalHeight || img.height;
    const s = Math.max(W / pw, H / ph) * k.z;
    const vw = W / s, vh = H / s;
    const cx = vw / 2 + k.fx * (pw - vw), cy = vh / 2 + k.fy * (ph - vh);
    ctx.drawImage(img, cx - vw / 2, cy - vh / 2, vw, vh, 0, 0, W, H);
  }
  // 時間 t 時，第 i 張照片畫成一格（含 Ken Burns）到 ctx
  // 回傳 false＝這張照片還沒讀好（畫面先保持黑色）
  function slideFrame(ctx, tl, i, t, W, H) {
    const sl = tl[i], img = SL.image(sl.photo);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (!img) return false;
    const t0 = sl.a - tl.td, t1 = i + 1 < tl.length ? tl[i + 1].a : tl.end;
    drawPhoto(ctx, img, kb(sl.motion, (t - t0) / Math.max(1, t1 - t0)), W, H);
    return true;
  }
  const ready = (tl, i) => i >= 0 && i < tl.length && !!SL.image(tl[i].photo);
  // 轉場：A＝舊照片、B＝新照片（兩張都已畫好的 canvas），p＝0～1
  function transition(ctx, id, A, B, p, W, H) {
    const q = ease(p);
    ctx.save();
    const clipB = (path) => { ctx.drawImage(A, 0, 0); ctx.beginPath(); path(); ctx.clip(); ctx.drawImage(B, 0, 0); };
    switch (id) {
      case 'fadeblack': case 'fadewhite':
        ctx.fillStyle = id === 'fadeblack' ? '#000' : '#fff'; ctx.fillRect(0, 0, W, H);
        if (p < 0.5) { ctx.globalAlpha = 1 - p * 2; ctx.drawImage(A, 0, 0); } else { ctx.globalAlpha = p * 2 - 1; ctx.drawImage(B, 0, 0); }
        break;
      case 'wipeleft': clipB(() => ctx.rect(W * (1 - q), 0, W * q + 1, H)); break;
      case 'wiperight': clipB(() => ctx.rect(0, 0, W * q, H)); break;
      case 'wipeup': clipB(() => ctx.rect(0, H * (1 - q), W, H * q + 1)); break;
      case 'wipedown': clipB(() => ctx.rect(0, 0, W, H * q)); break;
      case 'slideleft': ctx.drawImage(A, -W * q, 0); ctx.drawImage(B, W * (1 - q), 0); break;
      case 'slideright': ctx.drawImage(A, W * q, 0); ctx.drawImage(B, -W * (1 - q), 0); break;
      case 'circleopen': clipB(() => ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * q, 0, Math.PI * 2)); break;
      case 'circleclose':
        ctx.drawImage(B, 0, 0); ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * (1 - q), 0, Math.PI * 2); ctx.clip(); ctx.drawImage(A, 0, 0);
        break;
      case 'horzopen': clipB(() => ctx.rect(0, H / 2 * (1 - q), W, H * q)); break;
      case 'vertopen': clipB(() => ctx.rect(W / 2 * (1 - q), 0, W * q, H)); break;
      case 'radial': {
        const R = Math.hypot(W, H);
        clipB(() => { ctx.moveTo(W / 2, H / 2); ctx.arc(W / 2, H / 2, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * q); ctx.closePath(); });
        break;
      }
      case 'smoothleft': {
        // 柔邊：B 從右邊進來，邊緣 20% 寬的漸層
        ctx.drawImage(A, 0, 0);
        const m = SL._mask || (SL._mask = document.createElement('canvas'));
        if (m.width !== W || m.height !== H) { m.width = W; m.height = H; }
        const mc = m.getContext('2d');
        mc.globalCompositeOperation = 'copy'; mc.drawImage(B, 0, 0);
        mc.globalCompositeOperation = 'destination-in';
        const e = 0.2, x0 = W * (1 - q * (1 + e)), g = mc.createLinearGradient(x0, 0, x0 + W * e, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
        mc.fillStyle = g; mc.fillRect(0, 0, W, H);
        mc.globalCompositeOperation = 'source-over';
        ctx.drawImage(m, 0, 0);
        break;
      }
      case 'zoomin': {
        ctx.drawImage(B, 0, 0);
        const z = 1 + 0.6 * q;
        ctx.globalAlpha = 1 - q;
        ctx.drawImage(A, W / 2 - W * z / 2, H / 2 - H * z / 2, W * z, H * z);
        break;
      }
      default: ctx.drawImage(A, 0, 0); ctx.globalAlpha = q; ctx.drawImage(B, 0, 0);       // fade
    }
    ctx.restore();
  }
  // 字幕看得清楚：整張調暗 12%，下方 40% 再漸層加暗到 45%（ly/slides.py 同樣做法）
  function dim(ctx, W, H) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, H * 0.6, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g; ctx.fillRect(0, H * 0.6, W, H * 0.4);
    ctx.restore();
  }
  const bufA = document.createElement('canvas'), bufB = document.createElement('canvas');
  // 畫出時間 t（毫秒）的背景到 ctx（W×H）。回傳 false＝沒有照片可畫。
  // 預覽用的時間軸：字幕沒改就不重算（以前每一格畫面都重算，手機會變鈍）
  let tlCache = null;
  function liveTimeline() {
    const dur = S.proj ? S.proj.duration * 1000 : 0;
    if (!tlCache || tlCache.doc !== S.doc || tlCache.ver !== ver || tlCache.dur !== dur) tlCache = { doc: S.doc, ver, dur, tl: SL.timeline(S.doc, dur) };
    return tlCache.tl;
  }
  SL.draw = function (ctx, t, W, H, tl) {
    const live = !tl;
    if (!live) pinnedAt = Date.now();
    tl = tl || liveTimeline();
    if (!tl.length) return false;
    const td = tl.td;
    let i = 0;
    while (i + 1 < tl.length && t >= tl[i + 1].a - td) i++;
    if (live) {
      // 預先讀：目前這張和後面兩張；記憶體只留前一張到後三張
      const want = new Set();
      for (let k = i - 1; k <= i + 3; k++) if (k >= 0 && k < tl.length) want.add(tl[k].photo);
      keepOnly(want);
      for (let k = i; k <= i + 2 && k < tl.length; k++) SL.image(tl[k].photo);
      // 這張還沒讀好：先繼續顯示上一張（不要閃黑畫面）
      if (!ready(tl, i) && ready(tl, i - 1)) { slideFrame(ctx, tl, i - 1, t, W, H); dim(ctx, W, H); return true; }
    }
    for (const c of [bufA, bufB]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    if (i === 0 && t < tl[0].a) {                                        // 歌曲開頭：從黑色淡入第一張
      slideFrame(bufB.getContext('2d'), tl, 0, t, W, H);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.globalAlpha = ease((t - (tl[0].a - td)) / td); ctx.drawImage(bufB, 0, 0); ctx.restore();
      dim(ctx, W, H);
      return true;
    }
    if (i > 0 && t < tl[i].a) {                                          // 轉場中：上一張 → 這一張
      slideFrame(bufA.getContext('2d'), tl, i - 1, t, W, H);
      slideFrame(bufB.getContext('2d'), tl, i, t, W, H);
      transition(ctx, tl[i].trans, bufA, bufB, (t - (tl[i].a - td)) / td, W, H);
      dim(ctx, W, H);
      return true;
    }
    slideFrame(ctx, tl, i, t, W, H);
    dim(ctx, W, H);
    return true;
  };

  // ------------------------------------------------------------ 預覽：字幕下面一層 canvas
  let cv = null, lastKey = '', ver = 0;
  function ensureCanvas() {
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.id = 'pv-slides'; cv.className = 'pv-slides';
    const bg = document.getElementById('pv-bg');
    bg.parentNode.insertBefore(cv, bg.nextSibling);
    return cv;
  }
  SL.redraw = () => { lastKey = ''; ver++; };
  let qbtn = null;
  function tick() {
    if (!qbtn && document.getElementById('pv-stage')) {
      qbtn = h('button', { class: 'pv-slbtn', id: 'pv-slbtn', type: 'button', title: '編輯目前這一段的風景照片、動畫和轉場', style: { display: 'none' } }, '🖼 這段照片');
      ['mousedown', 'pointerdown', 'dblclick'].forEach((n) => qbtn.addEventListener(n, (e) => e.stopPropagation()));
      qbtn.addEventListener('click', (e) => { e.stopPropagation(); SL.quick(); });
      document.getElementById('pv-stage').append(qbtn);
    }
    if (qbtn) qbtn.style.display = SL.enabled() && S.proj && S.proj.editable ? '' : 'none';
    if (SL.enabled() && S.proj) {
      const c = ensureCanvas(), bg = document.getElementById('pv-bg');
      c.style.display = '';
      for (const k of ['left', 'top', 'width', 'height']) c.style[k] = bg.style[k];
      const z = LY.Z(), dpr = window.devicePixelRatio || 1;
      // 照片本身 1600 寬：畫布再大也不會更清楚，只會更慢（iPhone 的 dpr＝3）→ 最寬 1600
      const cw = parseFloat(bg.style.width || '0') * z * dpr, ch = parseFloat(bg.style.height || '0') * z * dpr, sc = cw > 1600 ? 1600 / cw : 1;
      const W = Math.max(2, Math.round(cw * sc)), H = Math.max(2, Math.round(ch * sc));
      const t = LY.Preview.time();
      const key = t + '|' + W + 'x' + H + '|' + ver;
      if (key !== lastKey) {
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        lastKey = key;
        if (!SL.draw(c.getContext('2d'), t, W, H)) c.style.display = 'none';
      }
    } else if (cv) cv.style.display = 'none';
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  // 字幕改了：重畫；歌詞整個換掉（段落對應的句子都不見了）→ 用同一組照片順序自動重新分段
  let rebuilding = false;
  LY.on('doc', () => {
    SL.redraw();
    if (rebuilding || !SL.enabled() || !S.proj || !S.proj.editable) return;
    if (SL.timeline(S.doc).length || !lines(S.doc).length) return;
    rebuilding = true;
    SL.build().then((sd) => LY.edit(() => { S.doc.slides = sd; }, 'slides')).catch(() => 0).finally(() => { rebuilding = false; });
  });

  // ------------------------------------------------------------ 設定畫面
  SL.enable = async function (on) {
    if (!S.doc) return;
    if (on) {
      const sd = S.doc.slides && S.doc.slides.paras && S.doc.slides.paras.length ? S.doc.slides : await SL.build();
      LY.edit(() => { S.doc.slides = sd; S.doc.preview = Object.assign({}, S.doc.preview || {}, { bg: 'slides' }); }, 'slides');
      SL.preload(sd.paras.slice(0, 3).map((p) => p.photo)).then(SL.redraw);
    } else LY.edit(() => { S.doc.preview = Object.assign({}, S.doc.preview || {}, { bg: 'auto' }); }, 'slides');
  };
  SL.dialog = async function () {
    if (!S.doc) return;
    const g = await SL.gallery();
    if (!S.doc.slides || !S.doc.slides.paras || !S.doc.slides.paras.length) {
      const sd = await SL.build();
      LY.edit(() => { S.doc.slides = sd; }, 'slides');
    }
    const sd = S.doc.slides;
    const on = h('input', { type: 'checkbox', checked: SL.enabled() });
    const trans = LY.selectEl(['random', '每段隨機'], ...SL.TRANS, sd.trans || 'random', () => 0);
    const motion = LY.selectEl(['random', '每段隨機'], ...SL.MOTIONS, sd.motion || 'random', () => 0);
    const td = LY.selectEl(['800', '0.8 秒（快）'], ['1200', '1.2 秒'], ['1800', '1.8 秒'], ['2500', '2.5 秒（慢）'], String(sd.td || 1200), () => 0);
    const per = LY.selectEl(...SL.PER, String(sd.per !== undefined ? sd.per : 2), async (v) => {
      const n = await SL.build({ per: +v, keep: true, trans: trans.value, motion: motion.value, td: +td.value });
      LY.edit(() => { S.doc.slides = n; Object.assign(sd, n); }, 'slides'); draw();
      LY.toast('改成' + (SL.PER.find((x) => x[0] === v) || ['', ''])[1] + '換一張：共 ' + n.paras.length + ' 張照片', 'ok');
    });
    const list = h('div', { class: 'sl-list' });
    const draw = () => {
      list.innerHTML = '';
      const tl = SL.timeline(S.doc, S.proj ? S.proj.duration * 1000 : 0);
      const ls = lines(S.doc), byId = new Map(ls.map((e) => [e.id, e]));
      sd.paras.forEach((p, i) => {
        const e = p.first ? byId.get(p.first) : null;
        if (p.first && !e) return;
        const at = (tl.find((x) => x.photo === p.photo) || {}).a;
        const ph = g.byId[p.photo] || { name: p.photo };
        list.append(h('div', { class: 'sl-row' },
          h('img', { src: SL.thumbURL(p.photo), class: 'sl-thumb', title: ph.name, onclick: () => { LY.Preview.seek(at || 0); } }),
          h('div', { class: 'sl-info' },
            h('b', {}, '第 ' + (i + 1) + ' 段　' + (at !== undefined ? A.fmtShort(at) : '')),
            h('div', { class: 'hint', style: { padding: 0 } }, ph.name + (ph.region ? '（' + ph.region + '）' : '')),
            h('div', { class: 'hint sl-lyric', style: { padding: 0 } }, e ? A.strip(e.text).slice(0, 24) : '（前奏）')),
          h('div', { class: 'sl-btns' },
            h('button', { class: 'mini', onclick: () => { change(i, null); } }, '🎲 換一張'),
            h('button', { class: 'mini', onclick: () => pick(i) }, '🖼 選照片…'),
            LY.selectEl(...SL.TRANS, p.trans || 'fade', (v) => { LY.edit(() => { p.trans = v; }, 'slides'); }),
            LY.selectEl(...SL.MOTIONS, p.motion || 'in', (v) => { LY.edit(() => { p.motion = v; }, 'slides'); }))));
      });
    };
    const used = () => new Set(sd.paras.map((p) => p.photo));
    const change = (i, id) => {
      if (!id) { const free = g.photos.map((x) => x.id).filter((x) => !used().has(x)); const pool = free.length ? free : g.photos.map((x) => x.id); id = pool[Math.floor(Math.random() * pool.length)]; }
      LY.edit(() => { sd.paras[i].photo = id; }, 'slides');
      draw();
    };
    const pick = async (i) => {
      let chosen = null;
      const u = used();
      const grid = h('div', { class: 'sl-grid' }, g.photos.map((p) => h('div', { class: 'sl-cell' + (u.has(p.id) ? ' used' : ''), onclick: (ev) => { chosen = p.id; grid.querySelectorAll('.sl-cell').forEach((c) => c.classList.remove('on')); ev.currentTarget.classList.add('on'); } },
        h('img', { src: SL.thumbURL(p.id), loading: 'lazy' }), h('span', {}, p.name))));
      const ok = await LY.dialog({ title: '從圖庫選照片（第 ' + (i + 1) + ' 段）', width: '820px', body: h('div', {}, h('p', { class: 'hint', style: { padding: 0 } }, '灰色的照片已經用在別的段落。'), grid),
        buttons: [{ label: '取消', value: false }, { label: '使用這張', primary: true, value: true }] });
      if (ok && chosen) change(i, chosen);
    };
    draw();
    const ok = await LY.dialog({ title: '🏞 段落風景照片', width: '760px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '依歌曲段落（句與句之間停比較久的地方）自動換一張台灣風景照片，同一首歌不重複；照片會慢慢推近或平移，段落之間有轉場動畫。預覽和輸出 KTV 影片都會用。'),
      h('label', { class: 'inline' }, on, ' 使用段落風景照片當背景'),
      h('div', { class: 'fld' }, '轉場　', trans, '　時間　', td, '　照片動態　', motion),
      h('div', { class: 'fld' }, '換照片　', per, h('span', { class: 'hint', style: { padding: '0 0 0 8px' } }, '（重新分段時，原本挑好的照片會保留）')),
      h('div', { class: 'row', style: { gap: '6px', margin: '6px 0' } },
        h('button', { class: 'btn sm', onclick: async () => { const n = await SL.build({ reseed: true, per: +per.value, trans: trans.value, motion: motion.value, td: +td.value }); LY.edit(() => { S.doc.slides = n; Object.assign(sd, n); }, 'slides'); draw(); } }, '🎲 全部重新隨機挑選'),
        h('button', { class: 'btn sm', onclick: async () => { const n = await SL.build({ per: +per.value, trans: trans.value, motion: motion.value, td: +td.value }); LY.edit(() => { S.doc.slides = n; Object.assign(sd, n); }, 'slides'); draw(); } }, '↻ 依目前歌詞重新分段'),
        h('button', { class: 'btn sm', onclick: () => SL.credits() }, 'ⓒ 照片來源與授權')),
      list),
    buttons: [{ label: '關閉', value: false }, { label: '套用', primary: true, value: true }] });
    if (!ok) { SL.redraw(); return; }
    LY.edit(() => {
      sd.trans = trans.value; sd.motion = motion.value; sd.td = +td.value;
      if (trans.value !== 'random') for (const p of sd.paras) p.trans = trans.value;
      if (motion.value !== 'random') for (const p of sd.paras) p.motion = motion.value;
      S.doc.preview = Object.assign({}, S.doc.preview || {}, { bg: on.checked ? 'slides' : (S.doc.preview && S.doc.preview.bg === 'slides' ? 'auto' : (S.doc.preview || {}).bg || 'auto') });
    }, 'slides');
    SL.redraw();
    if (on.checked) LY.toast('已套用段落風景照片（' + sd.paras.length + ' 段）。按 ▶ 播放看看。', 'ok');
  };
  // ------------------------------------------------------------ 預覽上的「🖼 這段照片」：臨時改目前這一段的照片、動畫、轉場（不用開完整設定）
  // 小面板不擋住預覽：每改一項馬上套用、預覽跳到這一段給你看；◀ ▶ 換上一段／下一段。
  let qp = null, qi = -1;
  const paraAt = (t) => {
    const tl = SL.timeline(S.doc, S.proj ? S.proj.duration * 1000 : 0);
    let k = 0;
    while (k + 1 < tl.length && t >= tl[k + 1].a - tl.td) k++;
    return { tl, k };
  };
  SL.pickPhoto = async function (pi) {
    const g = await SL.gallery(), sd = S.doc.slides;
    const u = new Set(sd.paras.map((p) => p.photo));
    let chosen = null;
    const grid = h('div', { class: 'sl-grid' }, g.photos.map((p) => h('div', { class: 'sl-cell' + (u.has(p.id) ? ' used' : '') + (p.id === sd.paras[pi].photo ? ' on' : ''), onclick: (ev) => { chosen = p.id; grid.querySelectorAll('.sl-cell').forEach((c) => c.classList.remove('on')); ev.currentTarget.classList.add('on'); } },
      h('img', { src: SL.thumbURL(p.id), loading: 'lazy' }), h('span', {}, p.name))));
    const ok = await LY.dialog({ title: '從圖庫選照片（第 ' + (pi + 1) + ' 段）', width: '820px', body: h('div', {}, h('p', { class: 'hint', style: { padding: 0 } }, '灰色的照片已經用在別的段落。'), grid),
      buttons: [{ label: '取消', value: false }, { label: '使用這張', primary: true, value: true }] });
    return ok && chosen ? chosen : null;
  };
  function randomFree() {
    const sd = S.doc.slides, u = new Set(sd.paras.map((p) => p.photo));
    const all = gal.photos.map((x) => x.id), free = all.filter((x) => !u.has(x)), pool = free.length ? free : all;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  SL.quick = async function (k) {
    if (!SL.enabled()) return;
    await SL.gallery();
    const st = paraAt(LY.Preview.time());
    if (!st.tl.length) return;
    qi = k === undefined ? st.k : Math.max(0, Math.min(st.tl.length - 1, k));
    if (!qp) {
      qp = h('div', { class: 'sl-quick', id: 'sl-quick' });
      document.body.append(qp);
    }
    renderQuick(true);
  };
  SL.quickClose = () => { if (qp) { qp.remove(); qp = null; } };
  function placeQuick() {
    const r = LY.rect(document.getElementById('pv-stage'));
    const narrow = document.documentElement.classList.contains('narrow');
    const w = Math.min(narrow ? window.innerWidth - 16 : 440, Math.max(320, r.width));
    Object.assign(qp.style, narrow
      ? { left: '8px', right: '8px', width: 'auto', top: Math.min(window.innerHeight - 330, Math.max(8, r.bottom + 6)) + 'px' }
      : { left: Math.max(8, Math.min(window.innerWidth - w - 8, r.left + 8)) + 'px', width: w + 'px', top: Math.max(8, r.bottom - 8) + 'px', right: 'auto' });
  }
  function renderQuick(seek) {
    const sd = S.doc && S.doc.slides;
    const tl = SL.timeline(S.doc, S.proj ? S.proj.duration * 1000 : 0);
    if (!qp || !sd || !tl.length) return SL.quickClose();
    qi = Math.max(0, Math.min(tl.length - 1, qi));
    const it = tl[qi], p = sd.paras[it.pi], ph = gal.byId[p.photo] || { name: p.photo };
    const next = tl[qi + 1];
    const ls = lines(S.doc), e = p.first ? ls.find((x) => x.id === p.first) : null;
    if (seek) LY.Preview.seek(it.a);
    const set = (fn) => { LY.edit(fn, 'slides'); SL.redraw(); renderQuick(true); };
    qp.innerHTML = '';
    qp.append(
      h('div', { class: 'slq-head' },
        h('b', {}, '🏞 第 ' + (qi + 1) + '／' + tl.length + ' 段　' + A.fmtShort(it.a)),
        h('button', { class: 'mini', type: 'button', title: '關閉', onclick: SL.quickClose }, '✕')),
      h('div', { class: 'slq-main' },
        h('img', { class: 'slq-thumb', src: SL.thumbURL(p.photo), title: '播放這一段', onclick: () => LY.Preview.play(Math.max(0, it.a - tl.td), next ? next.a : it.a + 8000) }),
        h('div', { class: 'slq-info' },
          h('div', { class: 'slq-name' }, ph.name + (ph.region ? '（' + ph.region + '）' : '')),
          h('div', { class: 'hint', style: { padding: 0 } }, e ? A.strip(e.text).slice(0, 22) : '（前奏）'),
          h('div', { class: 'slq-btns' },
            h('button', { class: 'mini', type: 'button', onclick: () => set(() => { p.photo = randomFree(); }) }, '🎲 換一張'),
            h('button', { class: 'mini', type: 'button', onclick: async () => { const id = await SL.pickPhoto(it.pi); if (id) set(() => { p.photo = id; }); } }, '🖼 選照片…')))),
      h('div', { class: 'slq-row' }, h('span', {}, '照片動畫'),
        LY.selectEl(...SL.MOTIONS, p.motion || 'in', (v) => set(() => { p.motion = v; })),
        h('button', { class: 'mini', type: 'button', title: '隨機換一種動畫', onclick: () => set(() => { const o = SL.MOTIONS.map((m) => m[0]).filter((m) => m !== p.motion); p.motion = o[Math.floor(Math.random() * o.length)]; }) }, '🎲')),
      h('div', { class: 'slq-row' }, h('span', {}, qi ? '進場轉場' : '開頭淡入'),
        LY.selectEl(...SL.TRANS, p.trans || 'fade', (v) => set(() => { p.trans = v; })),
        h('button', { class: 'mini', type: 'button', title: '隨機換一種轉場', onclick: () => set(() => { const o = SL.TRANS.map((m) => m[0]).filter((m) => m !== p.trans); p.trans = o[Math.floor(Math.random() * o.length)]; }) }, '🎲')),
      h('div', { class: 'slq-nav' },
        h('button', { class: 'mini', type: 'button', disabled: qi === 0, onclick: () => { qi--; renderQuick(true); } }, '◀ 上一段'),
        h('button', { class: 'mini slq-play', type: 'button', onclick: () => { if (LY.Preview.playing()) LY.Preview.pause(); else LY.Preview.play(Math.max(0, it.a - tl.td), next ? next.a : it.a + 8000); } }, '▶ 播放這段'),
        h('button', { class: 'mini', type: 'button', disabled: !next, onclick: () => { qi++; renderQuick(true); } }, '下一段 ▶')),
      h('div', { class: 'slq-foot' },
        h('button', { class: 'mini', type: 'button', onclick: () => { SL.quickClose(); SL.dialog(); } }, '⚙ 全部段落設定（每幾句換一張…）')));
    placeQuick();
  }
  LY.on('close', SL.quickClose);
  LY.on('resize', () => { if (qp) placeQuick(); });
  LY.on('doc', (w) => { if (qp && w === 'undo') renderQuick(false); });
  // 舊作品（還沒有「每幾句換一張」設定）：打開時自動改成每 2 句一張，原本挑好的照片保留
  LY.on('open', () => setTimeout(async () => {
    const sd = S.doc && S.doc.slides;
    if (!sd || !sd.paras || !sd.paras.length || sd.per !== undefined || !S.proj || !S.proj.editable || !lines(S.doc).length) return;
    const before = sd.paras.length;
    const n = await SL.build({ per: 2, keep: true }).catch(() => null);
    if (!n || !S.doc || S.doc.slides !== sd) return;
    LY.edit(() => { S.doc.slides = n; }, 'slides');
    if (SL.enabled() && n.paras.length !== before) LY.toast('段落風景照片改成每 2 句換一張：' + before + ' → ' + n.paras.length + ' 張（原本挑好的照片保留；可在「🖼 這段照片 → 全部段落設定」調整）', 'ok');
  }, 800));

  SL.credits = async function () {
    const g = await SL.gallery();
    await LY.dialog({ title: 'ⓒ 內建圖庫：照片來源與授權', width: '760px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '「台灣著名風景區」60 張照片都來自 Wikimedia Commons（維基共享資源），作者以自由授權（CC BY／CC BY-SA／CC0／公眾領域）分享，已裁成 16:9。公開發表輸出的影片時，建議在說明欄附上照片作者與授權。'),
      h('div', { class: 'sl-credits' }, g.photos.map((p) => h('div', {}, h('b', {}, p.id + ' ' + p.name), '　', p.artist || '（作者不詳）', '｜', p.license_url ? h('a', { href: p.license_url, target: '_blank', rel: 'noopener' }, p.license) : p.license, '｜', h('a', { href: p.source, target: '_blank', rel: 'noopener' }, '來源'))))),
    buttons: [{ label: '關閉', value: true }] });
  };

  // 輸出影片用：目前的時間軸（電腦版交給 ly/slides.py）
  SL.exportInput = function () {
    const tl = SL.timeline(S.doc, S.proj ? S.proj.duration * 1000 : 0);
    return { td: tl.td, end: tl.end, slides: tl.map((x) => ({ a: x.a, photo: x.photo, trans: x.trans, motion: x.motion })) };
  };
})();
