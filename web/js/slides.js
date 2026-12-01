/* 段落風景照片：內建圖庫（台灣著名風景區 60 張），依歌曲段落自動配一張（同一首歌不重複），
 * 照片以 Ken Burns 動態（慢慢推近、拉遠、平移）出現，段落與段落之間有轉場動畫。
 * 預覽、線上版／手機版錄影都用這裡的 Canvas 繪製；電腦版輸出由 ly/slides.py 用同一套規則逐格畫（PIL＋numpy），兩邊看起來一樣。
 * 資料：doc.slides = { seed, trans, motion, td, paras:[{ first:行id 或 at:毫秒, photo, trans, motion }] }；啟用＝doc.preview.bg === 'slides'。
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
  const imgs = new Map();                  // id → { img, ok }
  SL.image = function (id) {
    let r = imgs.get(id);
    if (!r) {
      r = { img: new Image(), ok: false };
      r.img.decoding = 'async';
      r.img.onload = () => { r.ok = true; SL.redraw(); };
      r.img.src = SL.photoURL(id);
      imgs.set(id, r);
    }
    return r.ok ? r.img : null;
  };
  SL.preload = (ids) => Promise.all(ids.map((id) => new Promise((res) => { const r = imgs.get(id); if (r && r.ok) return res(); SL.image(id); const x = imgs.get(id); x.img.addEventListener('load', res, { once: true }); x.img.addEventListener('error', res, { once: true }); })));

  // ------------------------------------------------------------ 亂數（固定種子：同一首歌每次打開都一樣）
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ------------------------------------------------------------ 分段
  // 主要樣式的歌詞行，依時間排；句與句之間空了 2.5 秒以上（間奏、換段）＝新段落；一段最多 8 句，唱滿 4 句後遇到 1.2 秒以上的空檔也換段。
  const sungEnd = (e) => { if (!A.hasKaraoke(e.text)) return e.end; let t = e.start; for (const s of LY.Kara.parseSyls(e)) t += s.dur; return Math.max(t, e.start); };   // 卡拉OK動畫完成的時間
  function lines(doc) {
    const st = LY.FX.mainStyle(doc);
    return doc.events.filter((e) => LY.isLyric(e) && e.style === st && A.strip(e.text).trim()).sort((a, b) => a.start - b.start);
  }
  SL.segment = function (doc) {
    const ls = lines(doc), groups = [];
    let cur = null;
    for (let i = 0; i < ls.length; i++) {
      const e = ls[i], gap = i ? e.start - sungEnd(ls[i - 1]) : Infinity;
      const len = cur ? cur.length : 0, span = cur ? e.start - cur[0].start : 0;
      if (!cur || gap >= 2500 || len >= 8 || (len >= 4 && gap >= 1200 && span >= 15000)) { cur = []; groups.push(cur); }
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
    const rnd = rng(seed);
    const groups = SL.segment(S.doc);
    let paras;
    if (groups.length) paras = groups.map((gr) => ({ first: gr[0].id }));
    else {                                       // 還沒有歌詞：每 20 秒換一張
      const dur = (S.proj && S.proj.duration ? S.proj.duration * 1000 : 0) || 60000;
      paras = []; for (let t = 0; t < dur - 5000; t += 20000) paras.push({ at: t });
    }
    // 照片：整個圖庫洗牌後依序取（不重複）；段落比照片多時再洗一輪，並避開和前一張相同
    let deck = [], prev = null;
    for (const p of paras) {
      if (!deck.length) { deck = shuffle(g.photos.map((x) => x.id), rnd); if (deck[0] === prev && deck.length > 1) deck.push(deck.shift()); }
      p.photo = deck.shift(); prev = p.photo;
      let tr = trans === 'random' ? TRANS_IDS[Math.floor(rnd() * TRANS_IDS.length)] : trans;
      p.trans = tr;
      p.motion = motion === 'random' ? MOTION_IDS[Math.floor(rnd() * MOTION_IDS.length)] : motion;
    }
    return { seed, trans, motion, td, paras };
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
    for (const p of sd.paras) {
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
      out.push({ a: Math.max(0, Math.round(a)), photo: p.photo, trans: p.trans || 'fade', motion: p.motion || 'in' });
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
  function slideFrame(ctx, tl, i, t, W, H) {
    const sl = tl[i], img = SL.image(sl.photo);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (!img) return;
    const t0 = sl.a - tl.td, t1 = i + 1 < tl.length ? tl[i + 1].a : tl.end;
    drawPhoto(ctx, img, kb(sl.motion, (t - t0) / Math.max(1, t1 - t0)), W, H);
  }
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
  SL.draw = function (ctx, t, W, H, tl) {
    tl = tl || SL.timeline(S.doc, S.proj ? S.proj.duration * 1000 : 0);
    if (!tl.length) return false;
    const td = tl.td;
    let i = 0;
    while (i + 1 < tl.length && t >= tl[i + 1].a - td) i++;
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
  function tick() {
    if (SL.enabled() && S.proj) {
      const c = ensureCanvas(), bg = document.getElementById('pv-bg');
      c.style.display = '';
      for (const k of ['left', 'top', 'width', 'height']) c.style[k] = bg.style[k];
      const z = LY.Z(), dpr = window.devicePixelRatio || 1;
      const W = Math.max(2, Math.round(parseFloat(bg.style.width || '0') * z * dpr)), H = Math.max(2, Math.round(parseFloat(bg.style.height || '0') * z * dpr));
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
            LY.selectEl(...SL.TRANS, p.trans || 'fade', (v) => { LY.edit(() => { p.trans = v; }, 'slides'); }))));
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
      h('div', { class: 'row', style: { gap: '6px', margin: '6px 0' } },
        h('button', { class: 'btn sm', onclick: async () => { const n = await SL.build({ reseed: true, trans: trans.value, motion: motion.value, td: +td.value }); LY.edit(() => { S.doc.slides = n; Object.assign(sd, n); }, 'slides'); draw(); } }, '🎲 全部重新隨機挑選'),
        h('button', { class: 'btn sm', onclick: async () => { const n = await SL.build({ trans: trans.value, motion: motion.value, td: +td.value }); LY.edit(() => { S.doc.slides = n; Object.assign(sd, n); }, 'slides'); draw(); } }, '↻ 依目前歌詞重新分段'),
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
