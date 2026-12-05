/* 波形／頻譜與時間軸：看聲音的起伏來對時間；拖曳句子邊界、拖曳音節分隔線；
 * 「依波形細調」＝用起音點（聲音突然變大、音高改變的地方）自動把每個字對準歌聲（AI 細部調整，全部在本機計算）。 */
(function () {
  const LY = window.LY;
  const { $, h } = LY;
  const A = LY.ASS, K = LY.Kara, S = LY.S;
  const W = (LY.Wave = {});
  const cv = $('#wave'), kbar = $('#kbar');
  const ctx = cv.getContext('2d');
  let audio = null;            // { sr, data:Float32Array, dur(ms), mip:[{min,max}] }
  let source = 'mix', specGain = 1;      // 波形來源：mix＝原音、vocal＝AI 分離的純人聲；頻譜亮度
  let ks = null, chipKey = '';      // 觸控逐字微調：正在調的字 { id, i, … }；字按鈕列的內容（沒變就不重建）
  let view = { start: 0, msPerPx: 12 }, spectrum = false, follow = true, drag = null, hoverX = -1, onsetCache = null, specCache = null;
  const css = () => ({ w: cv.clientWidth, h: cv.clientHeight });

  // ------------------------------------------------------------ 讀聲音
  async function loadAudio(id) {
    audio = null; onsetCache = null; specCache = null;
    draw();
    if (!id) return;
    try {
      const buf = await (await fetch(LY.mediaURL(id))).arrayBuffer();
      const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 2, 44100);
      const ab = await ac.decodeAudioData(buf);
      const n = ab.length, ch = ab.numberOfChannels;
      const data = new Float32Array(n);
      for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) data[i] += d[i] / ch; }
      // 每 256 點一組的最大最小值（畫波形用）
      const B = 256, mip = { B, min: new Float32Array(Math.ceil(n / B)), max: new Float32Array(Math.ceil(n / B)) };
      for (let b = 0; b < mip.min.length; b++) {
        let lo = 1, hi = -1;
        for (let i = b * B, e = Math.min(n, i + B); i < e; i++) { const v = data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
        mip.min[b] = lo; mip.max[b] = hi;
      }
      audio = { sr: ab.sampleRate, data, dur: n / ab.sampleRate * 1000, mip };
      W.focusCurrent();
    } catch (e) { console.warn(e); LY.toast('讀取波形失敗：' + e.message, 'err'); }
    draw();
  }
  W.ready = () => !!audio;
  // 每 10 毫秒一點的音量（打拍子對時畫捲動波形用）；vocal＝目前讀的是 AI 分離的純人聲
  let envCache = null;
  W.envelope = function () {
    if (!audio) return null;
    if (envCache && envCache.src === audio) return envCache;
    const hop = Math.max(1, Math.round(audio.sr / 100)), n = Math.floor(audio.data.length / hop), v = new Float32Array(n);
    for (let t = 0; t < n; t++) { let s = 0; for (let i = t * hop, e = i + hop; i < e; i++) { const x = audio.data[i]; s += x * x; } v[t] = Math.sqrt(s / hop); }
    envCache = { src: audio, v, hopMs: 10, vocal: source === 'vocal' };
    return envCache;
  };

  // ------------------------------------------------------------ 座標
  const t2x = (t) => (t - view.start) / view.msPerPx;
  const x2t = (x) => view.start + x * view.msPerPx;
  W.focusCurrent = function (t) {
    const e = LY.curEv();
    const { w } = css();
    if (e && t === undefined) {
      const len = Math.max(4000, e.end - e.start + 2000);
      view.msPerPx = Math.max(1, Math.min(200, len / Math.max(200, w)));
      view.start = Math.max(0, e.start - 1000);
    } else if (t !== undefined) view.start = Math.max(0, t - w * view.msPerPx * 0.3);
    draw();
  };
  function zoom(f, cx) {
    const { w } = css();
    const anchor = x2t(cx === undefined ? w / 2 : cx);
    view.msPerPx = Math.max(0.5, Math.min(400, view.msPerPx * f));
    view.start = Math.max(0, anchor - (cx === undefined ? w / 2 : cx) * view.msPerPx);
    specCache = null;
    draw();
  }
  $('#wv-zoomin').addEventListener('click', () => zoom(1 / 1.5));
  $('#wv-zoomout').addEventListener('click', () => zoom(1.5));
  $('#wv-follow').addEventListener('click', (e) => { follow = !follow; e.target.textContent = follow ? '跟隨 ✓' : '跟隨'; });
  W.toggleSpectrum = () => { spectrum = !spectrum; specCache = null; $('#wv-spec').textContent = spectrum ? '波形' : '頻譜'; $('#wv-gain').style.display = spectrum ? '' : 'none'; draw(); };
  $('#wv-gain').addEventListener('input', (e) => { specGain = +e.target.value; specCache = null; draw(); });
  // 波形來源：原音／純人聲（有 AI 分離的人聲音軌才顯示按鈕）
  W.source = () => source;
  W.setSource = function (s) {
    source = s === 'vocal' && LY.Vocal && LY.Vocal.has() ? 'vocal' : 'mix';
    W.syncSourceButton();
    loadAudio(source === 'vocal' ? LY.Vocal.id() : (S.proj && (S.proj.audio || S.proj.media)));
  };
  W.syncSourceButton = function () {
    const b = $('#wv-src'), has = LY.Vocal && LY.Vocal.has();
    b.style.display = has ? '' : 'none';
    b.textContent = source === 'vocal' ? '人聲 ✓' : '人聲';
    b.title = source === 'vocal' ? '目前顯示 AI 分離的純人聲；點一下回到原音' : '顯示 AI 分離的純人聲（伴奏太大聲時比較看得出句尾）';
  };
  $('#wv-src').addEventListener('click', () => W.setSource(source === 'vocal' ? 'mix' : 'vocal'));
  // 聽覺驗證（同 Aegisub 的 D／W）：句尾前 0.5 秒應該聽得到最後一個字的尾音；句尾後 0.5 秒應該只剩音樂或安靜
  // 句尾＝卡拉OK動畫完成的時間（有 \k 音節時），沒有音節就用字幕結束時間
  W.lineEnd = function (e) {
    if (!e) return 0;
    if (A.hasKaraoke(e.text)) { let t = e.start; for (const s of K.parseSyls(e)) t += s.dur; return t; }
    return e.end;
  };
  W.playTail = function () { const e = LY.curEv(); if (!e) return; const t = W.lineEnd(e); playRange(Math.max(e.start, t - 500), t); };
  W.playAfter = function () { const e = LY.curEv(); if (!e) return; const t = W.lineEnd(e); playRange(t, t + 500); };
  let vocalEl = null;
  function playRange(a, b) {
    if (source === 'vocal' && LY.Vocal.has()) {            // 純人聲模式：聽純人聲
      if (!vocalEl) vocalEl = new Audio();
      const u = LY.mediaURL(LY.Vocal.id());
      if (vocalEl.src !== u) vocalEl.src = u;
      LY.Preview.pause();
      vocalEl.currentTime = a / 1000; vocalEl.play().catch(() => 0);
      clearTimeout(playRange.t); playRange.t = setTimeout(() => vocalEl.pause(), b - a);
      W.mark(a, b);
    } else { LY.Preview.play(a, b); W.mark(a, b); }
  }
  let markRange = null;
  W.mark = (a, b) => { markRange = [a, b]; draw(); clearTimeout(W.mark.t); W.mark.t = setTimeout(() => { markRange = null; draw(); }, Math.max(600, b - a + 300)); };
  $('#wv-tail').addEventListener('click', () => W.playTail());
  $('#wv-after').addEventListener('click', () => W.playAfter());
  $('#wv-spec').addEventListener('click', W.toggleSpectrum);

  // ------------------------------------------------------------ 畫
  function draw() {
    const { w, h: hh } = css();
    if (!w || !hh) return;
    updateScroll(w);
    const dpr = window.devicePixelRatio || 1, z = LY.Z();
    const pw = Math.round(w * dpr * z), ph = Math.round(hh * dpr * z);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; specCache = null; }
    ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
    ctx.fillStyle = '#0b1017'; ctx.fillRect(0, 0, w, hh);
    const mid = hh / 2 + 6;
    // 聲音
    if (audio) {
      if (spectrum) drawSpectrum(w, hh);
      else {
        ctx.fillStyle = '#1f9f6a';
        const spm = audio.sr / 1000;
        for (let x = 0; x < w; x++) {
          const s0 = Math.floor(x2t(x) * spm / audio.mip.B), s1 = Math.max(s0 + 1, Math.floor(x2t(x + 1) * spm / audio.mip.B));
          let lo = 0, hi = 0;
          for (let b = s0; b < s1 && b < audio.mip.min.length; b++) { if (audio.mip.min[b] < lo) lo = audio.mip.min[b]; if (audio.mip.max[b] > hi) hi = audio.mip.max[b]; }
          const a = (hh - 24) / 2;
          ctx.fillRect(x, mid - hi * a, 1, Math.max(1, (hi - lo) * a));
        }
      }
    } else {
      ctx.fillStyle = '#5a6a80'; ctx.font = '14px "Microsoft JhengHei"';
      ctx.fillText(S.proj && S.proj.audio ? '讀取波形中…' : '還沒有歌曲（檔案 → 新增／替換音樂）', 12, mid);
    }
    // 時間尺
    ctx.fillStyle = '#7d8ea6'; ctx.font = '11px Consolas, monospace';
    const step = [100, 250, 500, 1000, 2000, 5000, 10000, 30000].find((s) => s / view.msPerPx > 70) || 60000;
    for (let t = Math.floor(view.start / step) * step; t2x(t) < w; t += step) {
      const x = t2x(t);
      ctx.fillRect(x, 0, 1, 6);
      ctx.fillText(A.fmtShort(t).replace(/\.00$/, ''), x + 3, 10);
    }
    // 聽覺驗證正在播放的範圍（D／W）
    if (markRange) { ctx.fillStyle = 'rgba(255,200,0,0.22)'; ctx.fillRect(t2x(markRange[0]), 14, Math.max(2, t2x(markRange[1]) - t2x(markRange[0])), hh - 14); }
    if (source === 'vocal') { ctx.fillStyle = '#ffd34d'; ctx.font = 'bold 11px "Microsoft JhengHei", "Noto Sans TC"'; ctx.fillText('純人聲', w - 52, 26); }
    if (!S.doc) return;
    // 字幕行
    const ls = LY.lyricLines();
    const cur = LY.curEv();
    ctx.font = 'bold 13px "Microsoft JhengHei", "Noto Sans TC"';
    for (const e of ls) {
      const x0 = t2x(e.start), x1 = t2x(e.end);
      if (x1 < 0 || x0 > w) continue;
      const isCur = cur && e.id === cur.id;
      ctx.fillStyle = isCur ? 'rgba(43,179,217,0.16)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(x0, 14, x1 - x0, hh - 14);
      if (!isCur) {
        ctx.fillStyle = '#5d6f86';
        ctx.fillText(A.strip(e.text).slice(0, Math.max(1, Math.floor((x1 - x0) / 14))), x0 + 4, 28);
      }
    }
    if (cur && LY.isLyric(cur)) {
      const x0 = t2x(cur.start), x1 = t2x(cur.end);
      // 音節分隔線
      const sy = K.parseSyls(cur);
      let t = cur.start;
      ctx.fillStyle = '#ffd36e';
      for (let i = 0; i < sy.length; i++) {
        const x = t2x(t);
        if (i > 0) { ctx.fillRect(x, 14, 1, hh - 14); }
        const xn = t2x(t + sy[i].dur);
        ctx.fillStyle = '#fff';
        if (xn - x > 10) ctx.fillText(sy[i].stripped.trim().slice(0, 4), x + 3, 28);
        ctx.fillStyle = '#ffd36e';
        t += sy[i].dur;
      }
      // 觸控逐字微調中的字：橘色區塊（看得出寬度）
      if (ks && ks.id === cur.id && sy[ks.i]) {
        let a = cur.start;
        for (let k = 0; k < ks.i; k++) a += sy[k].dur;
        const xa = t2x(a), xb = t2x(a + sy[ks.i].dur);
        ctx.fillStyle = 'rgba(255,140,26,0.30)'; ctx.fillRect(xa, 14, Math.max(2, xb - xa), hh - 14);
        ctx.fillStyle = '#ff8c1a'; ctx.fillRect(xa - 1, 14, 3, hh - 14); ctx.fillRect(xb - 1, 14, 3, hh - 14);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 18px "Microsoft JhengHei", "Noto Sans TC"';
        ctx.fillText(sy[ks.i].stripped.trim().slice(0, 4), xa + 4, hh - 10);
        ctx.font = 'bold 13px "Microsoft JhengHei", "Noto Sans TC"';
      }
      // 開始（紅）與結束（藍）
      ctx.fillStyle = '#ff4f6a'; ctx.fillRect(x0 - 1, 14, 3, hh - 14);
      ctx.fillStyle = '#4fa8ff'; ctx.fillRect(x1 - 1, 14, 3, hh - 14);
    }
    // 播放位置與滑鼠
    const px = t2x(LY.Preview.time());
    ctx.fillStyle = '#ffffff'; ctx.fillRect(px, 0, 1.5, hh);
    if (hoverX >= 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(hoverX, 0, 1, hh);
      ctx.fillStyle = '#cde'; ctx.fillText(A.fmtShort(x2t(hoverX)), Math.min(w - 70, hoverX + 4), hh - 4);
    }
    drawKbar();
  }
  W.draw = draw;

  function drawSpectrum(w, hh) {
    const key = view.start + '|' + view.msPerPx + '|' + w + '|' + hh;
    if (!specCache || specCache.key !== key) {
      const img = ctx.createImageData(Math.ceil(w), Math.ceil(hh));
      const N = 1024, re = new Float32Array(N), im = new Float32Array(N), win = hann(N);
      const spm = audio.sr / 1000, maxBin = Math.floor(5000 / (audio.sr / N));
      for (let x = 0; x < w; x++) {
        const c = Math.floor(x2t(x) * spm);
        for (let i = 0; i < N; i++) { re[i] = (audio.data[c + i - N / 2] || 0) * win[i]; im[i] = 0; }
        fft(re, im);
        for (let y = 0; y < hh; y++) {
          const bin = Math.floor((1 - y / hh) * maxBin);
          const m = Math.log10(1 + 40 * specGain * specGain * Math.hypot(re[bin], im[bin])) / 2.2;
          const v = Math.max(0, Math.min(1, m));
          const o = (y * img.width + x) * 4;
          img.data[o] = 255 * Math.min(1, v * 2.2); img.data[o + 1] = 255 * Math.max(0, v * 1.6 - 0.5); img.data[o + 2] = 120 + 120 * (1 - v); img.data[o + 3] = 255;
        }
      }
      specCache = { key, img };
    }
    const dpr = window.devicePixelRatio || 1, z = LY.Z();
    const tmp = document.createElement('canvas'); tmp.width = specCache.img.width; tmp.height = specCache.img.height;
    tmp.getContext('2d').putImageData(specCache.img, 0, 0);
    ctx.drawImage(tmp, 0, 0, w, hh);
    void dpr; void z;
  }

  // ------------------------------------------------------------ 音節列
  function drawKbar() {
    kbar.innerHTML = '';
    const cur = LY.curEv();
    renderChips(cur);
    if (!cur || !LY.isLyric(cur)) return;
    const sy = K.parseSyls(cur);
    if (!sy.length || !A.hasKaraoke(cur.text)) {
      kbar.append(h('div', { class: 'hint', style: { padding: '8px' } }, '這一句還沒有卡拉OK音節。', h('button', { class: 'mini', style: { marginLeft: '8px' }, onclick: () => LY.edit(() => K.autoSplit(cur, 'char'), 'kara') }, '一字一音節拆開')));
      return;
    }
    let t = cur.start;
    sy.forEach((s, i) => {
      const x0 = t2x(t), x1 = t2x(t + s.dur);
      const seg = h('div', { class: 'kseg' + (ks && ks.id === cur.id && ks.i === i ? ' ksel' : ''), style: { left: x0 + 'px', width: Math.max(2, x1 - x0) + 'px' }, title: s.stripped + '　' + (s.dur / 1000).toFixed(2) + ' 秒（點一下播放，右鍵更多）',
        onclick: ((a, b, k) => () => { if (touchUI() && s.stripped.trim()) begin(k); LY.Preview.play(a, b); })(t, t + s.dur, i),
        oncontextmenu: (e) => { e.preventDefault(); sylMenu(e, cur, i); } }, s.stripped.trim());
      kbar.append(seg);
      if (i > 0) {
        const d = h('div', { class: 'kdiv', style: { left: x0 + 'px' } });
        d.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); startDrag('syl', e, i); });
        kbar.append(d);
      }
      t += s.dur;
    });
  }
  function sylMenu(e, ev, i) {
    const sy = K.parseSyls(ev);
    LY.menu({ left: LY.cx(e), bottom: LY.cy(e), top: LY.cy(e) }, [
      ['▶ 播放這個字', () => { const t0 = ev.start + sy.slice(0, i).reduce((a, s) => a + s.dur, 0); LY.Preview.play(t0, t0 + sy[i].dur); }],
      ['⤵ 和下一個字合併', () => LY.edit(() => { if (i + 1 < sy.length) { sy[i].dur += sy[i + 1].dur; sy[i].text += sy[i + 1].text; sy.splice(i + 1, 1); K.setSyllables(ev, sy); } }, 'kara'), '', i + 1 >= sy.length],
      ['✂ 拆成一字一個', () => LY.edit(() => { const chars = [...sy[i].stripped]; if (chars.length < 2) return; const d = sy[i].dur / chars.length; const ns = chars.map((c) => ({ dur: Math.round(d), text: c, tag: sy[i].tag })); sy.splice(i, 1, ...ns); K.setSyllables(ev, sy); }, 'kara'), '', [...sy[i].stripped].length < 2],
      ['✏ 修改這個音節的文字…', async () => { const v = await LY.prompt('音節文字', sy[i].text); if (v !== null && v !== undefined) LY.edit(() => { sy[i].text = v; K.setSyllables(ev, sy); }, 'kara'); }],
      ['⚖ 這句平均分配時間', () => LY.edit(() => { ev.text = A.strip(ev.text); K.autoSplit(ev, 'char'); }, 'kara')],
    ]);
  }

  // ------------------------------------------------------------ 觸控逐字微調（手機、平板：手指點不準黃色分隔線）
  // 波形下面列出這一句的每個字（大按鈕）→ 點一個字，波形上出現那個字的橘色區塊（看得出寬度），
  // 右下角出現十字鍵：▲ 加寬、▼ 縮短（都是動右邊界）、◀ ▶ 整塊左右移；中間紅色圓鈕＝完成。
  // 每按一下就改到字幕裡、馬上存檔；編輯到一半直接點下一個字，前一個字自動存好、立刻換成編輯新的字。
  function touchUI() {
    return (window.matchMedia && matchMedia('(pointer: coarse)').matches) || document.documentElement.classList.contains('narrow');
  }
  W.touchUI = touchUI;
  const krow = h('div', { class: 'ktouch', id: 'ktouch' });
  kbar.after(krow);
  function renderChips(cur) {
    const on = touchUI() && cur && LY.isLyric(cur) && A.hasKaraoke(cur.text) && S.proj && S.proj.editable;
    const key = on ? cur.id + '|' + cur.text + '|' + (ks && ks.id === cur.id ? ks.i : -1) : '';
    if (key === chipKey) return;              // 播放中每一格都會重畫，按鈕不重建才不會吃掉手指的點擊
    chipKey = key;
    krow.innerHTML = '';
    if (!on) return;
    krow.append(h('span', { class: 'kt-lab' }, '點字微調'));
    K.parseSyls(cur).forEach((s, i) => {
      const txt = s.stripped.trim();
      if (!txt) return;                          // 句首的空白音節不列出來
      const b = h('button', { class: 'kchip' + (ks && ks.id === cur.id && ks.i === i ? ' on' : ''), title: txt + '　' + (s.dur / 1000).toFixed(2) + ' 秒' }, txt);
      b.addEventListener('click', () => begin(i));
      krow.append(b);
    });
  }

  let stepMs = 50;                               // 每按一下改多少（可切換 0.01／0.05／0.1 秒）
  let padSide = localStorage.getItem('ly_kpad_side') || 'right';
  const pad = h('div', { class: 'kpad', id: 'kpad', style: { display: 'none' } });
  document.body.append(pad);
  const info = h('div', { class: 'kp-info' });
  const grid = h('div', { class: 'kp-grid' });
  const lineBtn = h('button', { class: 'kp-line', type: 'button' }, '▶ 播放這一句（檢查對得準不準）');
  const navRow = h('div', { class: 'kp-nav' },
    key('kp-n', '◀ 上一個字', '', () => nav(-1)),
    key('kp-n', '下一個字 ▶', '', () => nav(1)));
  pad.append(info, grid, navRow, lineBtn);
  // 上一個字／下一個字（字被前面的區塊蓋住、很難點的時候用）；到句尾就跳到下一句的第一個字
  function nav(dir) {
    const ev = ks && LY.ev(ks.id);
    if (!ev) return;
    const ok = (e, k) => { const sy = K.parseSyls(e); return sy[k] && sy[k].stripped.trim(); };
    let i = ks.i + dir;
    const n = K.parseSyls(ev).length;
    while (i >= 0 && i < n && !ok(ev, i)) i += dir;
    if (i >= 0 && i < n) return begin(i);
    const ls = LY.lyricLines().filter((e) => A.hasKaraoke(e.text));
    const e2 = ls[ls.findIndex((e) => e.id === ev.id) + dir];
    if (!e2) { if (navigator.vibrate) navigator.vibrate(30); LY.toast(dir > 0 ? '已經是最後一個字' : '已經是第一個字'); return; }
    commit();
    const sy2 = K.parseSyls(e2);
    let j = dir > 0 ? 0 : sy2.length - 1;
    while (j >= 0 && j < sy2.length && !ok(e2, j)) j += dir;
    ks = null;
    LY.select(e2.id);
    if (j >= 0 && j < sy2.length) begin(j);
  }
  function key(cls, label, sub, fn, repeat) {
    const b = h('button', { class: 'kp-b ' + cls, type: 'button' }, h('b', {}, label), sub ? h('small', {}, sub) : null);
    let tmr = null;
    const stop = () => { clearTimeout(tmr); clearInterval(tmr); tmr = null; b.classList.remove('down'); };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.classList.add('down');
      fn();
      if (repeat) tmr = setTimeout(() => { tmr = setInterval(fn, 90); }, 420);    // 按住不放＝連續調整
    });
    b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('pointerleave', stop);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  }
  const stepBtn = key('kp-s', '0.05', '秒／下', () => { stepMs = stepMs === 50 ? 100 : stepMs === 100 ? 10 : 50; stepBtn.firstChild.textContent = (stepMs / 1000).toFixed(2); });
  grid.append(
    key('kp-s', '▶', '播放', () => playSel(0)),
    key('kp-a', '▲', '加寬', () => op('wide'), true),
    key('kp-s', '▶▶', '連前後', () => playSel(1)),
    key('kp-a', '◀', '左移', () => op('left'), true),
    key('kp-ok', '●', '完成', () => finish()),
    key('kp-a', '▶', '右移', () => op('right'), true),
    key('kp-s', '↶', '還原', () => revert()),
    key('kp-a', '▼', '縮短', () => op('narrow'), true),
    stepBtn);

  lineBtn.addEventListener('click', () => {
    const si = selInfo();
    if (!si) return;
    if (LY.Preview.playing()) { LY.Preview.pause(); return; }
    LY.Preview.play(si.ev.start, Math.max(si.ev.end, W.lineEnd(si.ev)));
  });
  function selInfo() {
    const ev = ks && LY.ev(ks.id);
    if (!ev) return null;
    const sy = K.parseSyls(ev);
    if (!sy[ks.i]) return null;
    let a = ev.start;
    for (let k = 0; k < ks.i; k++) a += sy[k].dur;
    return { ev, sy, a, b: a + sy[ks.i].dur };
  }
  function showPad() {
    const si = selInfo();
    pad.style.display = si ? '' : 'none';
    pad.classList.toggle('left', padSide === 'left');
    if (!si) return;
    info.innerHTML = '';
    info.append(h('span', { class: 'kp-ch' }, si.sy[ks.i].stripped.trim()),
      h('span', {}, '開始 ' + A.fmtShort(si.a) + '　長 ' + ((si.b - si.a) / 1000).toFixed(2) + ' 秒'),
      h('button', { class: 'kp-side', type: 'button', title: '十字鍵換到另一邊', onclick: () => { padSide = padSide === 'left' ? 'right' : 'left'; localStorage.setItem('ly_kpad_side', padSide); showPad(); } }, '⇆'));
  }
  // 把選到的字放大到波形中間（手機上一個字常常只有幾個像素寬）
  function zoomToSel(force) {
    const si = selInfo();
    if (!si) return;
    const { w } = css();
    if (!w) return;
    const xa = t2x(si.a), xb = t2x(si.b);
    if (force || xb - xa < 36) view.msPerPx = Math.max(0.5, Math.min(400, Math.max(1500, (si.b - si.a) * 6) / w));
    if (force || t2x(si.a) < 8 || t2x(si.b) > w - 8) view.start = Math.max(0, (si.a + si.b) / 2 - w * view.msPerPx / 2);
    specCache = null;
  }
  function begin(i) {
    const ev = LY.curEv();
    if (!ev || !S.proj || !S.proj.editable) return;
    if (ks && ks.id === ev.id && ks.i === i) { showPad(); return; }
    if (ks) commit();                            // 編輯到一半點了下一個字：前一個字先存好
    ks = { id: ev.id, i, orig: JSON.stringify(S.doc), dirty: false, t: null };
    zoomToSel(true);
    showPad();
    draw();
  }
  W.touchEdit = begin;
  function commit() {
    if (!ks) return;
    clearTimeout(ks.t);
    if (ks.dirty) { ks.dirty = false; LY.changed('timing'); clearTimeout(LY._saveT); LY.saveNow(); }
  }
  function finish() {
    if (!ks) return;
    commit();
    ks = null;
    showPad();
    draw();
  }
  W.touchFinish = finish;
  function revert() {
    const si = selInfo();
    if (!si || !ks.origSyl) return;
    const ev = si.ev, o = ks.origSyl;
    ev.start = o.start; ev.end = o.end; ev.text = o.text;
    afterOp();
  }
  function playSel(around) {
    const si = selInfo();
    if (!si) return;
    if (!around) return LY.Preview.play(si.a, si.b);
    const pre = ks.i > 0 ? si.sy[ks.i - 1].dur : 300, post = si.sy[ks.i + 1] ? si.sy[ks.i + 1].dur : 300;
    LY.Preview.play(Math.max(0, si.a - pre), si.b + post);
  }
  // 依界線來改：b[k]＝第 k 個字的開始，b[n]＝最後一個字的結束
  function op(kind) {
    const si = selInfo();
    if (!si) return;
    const { ev, sy } = si, i = ks.i, n = sy.length;
    const b = [ev.start];
    for (const s of sy) b.push(b[b.length - 1] + s.dur);
    const minW = (k) => (sy[k] && sy[k].stripped.trim() ? 10 : 0);     // 空白音節可以縮到 0
    let d = 0;
    if (kind === 'wide') d = i + 1 < n ? Math.min(stepMs, b[i + 2] - minW(i + 1) - b[i + 1]) : stepMs;
    else if (kind === 'narrow') d = -Math.min(stepMs, b[i + 1] - b[i] - minW(i));
    else if (kind === 'left') d = -Math.min(stepMs, i > 0 ? b[i] - minW(i - 1) - b[i - 1] : b[0]);
    else if (kind === 'right') d = i + 1 < n ? Math.min(stepMs, b[i + 2] - minW(i + 1) - b[i + 1]) : stepMs;
    if (d === 0) { if (navigator.vibrate) navigator.vibrate(30); return; }
    if (!ks.origSyl) ks.origSyl = { start: ev.start, end: ev.end, text: ev.text };
    if (!ks.dirty && !ks.pushed) { S.undo.push(ks.orig); if (S.undo.length > 80) S.undo.shift(); S.redo = []; ks.pushed = true; }
    if (kind === 'left' || kind === 'right') b[i] += d;
    b[i + 1] += d;
    ev.start = b[0];
    for (let k = 0; k < n; k++) sy[k].dur = b[k + 1] - b[k];
    if (b[n] > ev.end) ev.end = b[n];          // 最後一個字超出句尾：句尾跟著延長
    K.setSyllables(ev, sy);
    afterOp();
  }
  function afterOp() {
    ks.dirty = true;
    LY.emit('doc', 'drag');
    zoomToSel(false);
    showPad();
    draw();
    clearTimeout(ks.t);
    ks.t = setTimeout(commit, 800);            // 停手 0.8 秒就存檔（不用等按完成）
  }

  // ------------------------------------------------------------ 捲軸（波形下方）：拖曳滑塊左右移動、點空白處跳一頁
  const total = () => Math.max(audio ? audio.dur : 0, (S.proj && S.proj.duration ? S.proj.duration * 1000 : 0), 1000);
  function setStart(v) {
    const { w } = css();
    view.start = Math.max(0, Math.min(v, total() - w * view.msPerPx * 0.5));     // 最後可以多看半個畫面的空白
    specCache = null;
    draw();
  }
  W.setStart = setStart;
  const sbar = h('div', { class: 'wscroll', title: '拖曳這條捲軸左右移動波形（也可以用滑鼠滾輪，或在波形空白處按住拖曳）' });
  const thumb = h('div', { class: 'wthumb' });
  sbar.append(thumb);
  cv.after(sbar);
  function updateScroll(w) {
    const T = total(), vis = w * view.msPerPx;
    const tw = Math.max(0.03, Math.min(1, vis / T));
    thumb.style.width = (tw * 100).toFixed(3) + '%';
    thumb.style.left = (Math.min(1 - tw, view.start / T) * 100).toFixed(3) + '%';
    sbar.classList.toggle('full', tw >= 1);
  }
  thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    thumb.setPointerCapture(e.pointerId);
    const x0 = e.clientX, s0 = view.start, bw = sbar.getBoundingClientRect().width || 1;
    thumb.classList.add('on');
    const move = (ev) => setStart(s0 + (ev.clientX - x0) / bw * total());
    const up = () => { thumb.removeEventListener('pointermove', move); thumb.removeEventListener('pointerup', up); thumb.removeEventListener('pointercancel', up); thumb.classList.remove('on'); };
    thumb.addEventListener('pointermove', move); thumb.addEventListener('pointerup', up); thumb.addEventListener('pointercancel', up);
  });
  sbar.addEventListener('pointerdown', (e) => {
    if (e.target !== sbar) return;
    const r = sbar.getBoundingClientRect(), { w } = css();
    const t = (e.clientX - r.left) / (r.width || 1) * total();
    setStart(t - w * view.msPerPx / 2);                                          // 點哪裡就把那裡移到畫面中間
  });

  // 在波形空白處按住拖曳＝左右平移（像拖地圖）；只點一下（沒有移動）＝跳到那個時間、選那一句
  function startPan(e, onClick) {
    const x0 = LY.cx(e), s0 = view.start;
    let moved = false;
    const move = (ev) => {
      const dx = LY.cx(ev) - x0;
      if (!moved && Math.abs(dx) < 4) return;
      moved = true;
      cv.style.cursor = 'grabbing';
      setStart(s0 - dx * view.msPerPx);
    };
    const up = () => {
      document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
      cv.style.cursor = '';
      if (!moved) onClick();
    };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  }
  // 觸控：一根手指左右滑＝平移
  let touch = null;
  cv.addEventListener('touchstart', (e) => { if (e.touches.length === 1) touch = { x: e.touches[0].clientX, s: view.start, moved: false }; }, { passive: true });
  cv.addEventListener('touchmove', (e) => {
    if (!touch || e.touches.length !== 1) return;
    const dx = (e.touches[0].clientX - touch.x) / LY.Z();
    if (!touch.moved && Math.abs(dx) < 6) return;
    touch.moved = true; e.preventDefault();
    setStart(touch.s - dx * view.msPerPx);
  }, { passive: false });
  cv.addEventListener('touchend', () => { touch = null; });

  // ------------------------------------------------------------ 滑鼠
  function localX(e) { return LY.cx(e) - LY.rect(cv).left; }
  function startDrag(kind, e, idx) {
    const cur = LY.curEv();
    if (!cur || !S.proj.editable) return;
    drag = { kind, idx, id: cur.id, orig: JSON.stringify(S.doc), moved: false };
    const move = (ev) => {
      const x = LY.cx(ev) - LY.rect(cv).left;
      const t = Math.max(0, Math.round(x2t(x) / 10) * 10);
      const e2 = LY.ev(drag.id);
      if (!e2) return;
      drag.moved = true;
      if (drag.kind === 'start') { if (A.hasKaraoke(e2.text)) shiftStartKeepSyls(e2, Math.min(t, e2.end - 50)); else e2.start = Math.min(t, e2.end - 50); }
      else if (drag.kind === 'end') { e2.end = Math.max(t, e2.start + 50); }
      else if (drag.kind === 'syl') {
        const sy = K.parseSyls(e2);
        let t0 = e2.start;
        for (let k = 0; k < drag.idx - 1; k++) t0 += sy[k].dur;
        const total = sy[drag.idx - 1].dur + sy[drag.idx].dur;
        const a = Math.max(10, Math.min(total - 10, t - t0));
        sy[drag.idx - 1].dur = a; sy[drag.idx].dur = total - a;
        K.setSyllables(e2, sy);
      }
      LY.emit('doc', 'drag');
      draw();
    };
    const up = () => {
      document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
      if (drag && drag.moved) { S.undo.push(drag.orig); S.redo = []; LY.changed('timing'); }
      drag = null;
    };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  }
  // 移動開始時間但每個字的絕對時間不變（第一個音節吸收差距）
  function shiftStartKeepSyls(ev, t) {
    const sy = K.parseSyls(ev);
    const d = ev.start - t;
    if (sy.length) sy[0].dur = Math.max(0, sy[0].dur + d);
    ev.start = t;
    K.setSyllables(ev, sy);
  }
  cv.addEventListener('mousedown', (e) => {
    if (!S.doc) return;
    const x = localX(e), t = x2t(x);
    const cur = LY.curEv();
    if (cur && LY.isLyric(cur) && S.proj.editable) {
      if (Math.abs(x - t2x(cur.start)) < 6) return startDrag('start', e);
      if (Math.abs(x - t2x(cur.end)) < 6) return startDrag('end', e);
      // 音節分隔線
      const sy = K.parseSyls(cur);
      let tt = cur.start;
      for (let i = 0; i < sy.length; i++) { if (i > 0 && Math.abs(x - t2x(tt)) < 5) return startDrag('syl', e, i); tt += sy[i].dur; }
    }
    // 點到別的句子＝選那一句；點空白＝跳到那個時間；按住拖曳＝左右平移
    if (e.button !== 0) return;
    if (e.detail === 2) { LY.Preview.seek(t); LY.Preview.play(t); return; }
    const offY = e.offsetY;
    startPan(e, () => {
      if (touchUI() && cur && LY.isLyric(cur) && A.hasKaraoke(cur.text) && t >= cur.start && t <= cur.end) {
        const sy = K.parseSyls(cur);
        let a = cur.start;
        for (let i = 0; i < sy.length; i++) { if (t < a + sy[i].dur && sy[i].stripped.trim()) { begin(i); break; } a += sy[i].dur; }
      }
      const hit = LY.lyricLines().find((l) => t >= l.start && t <= l.end && (!cur || l.id !== cur.id));
      if (hit && offY > 14 && !(cur && t >= cur.start && t <= cur.end)) LY.select(hit.id);
      LY.Preview.seek(t);
    });
  });
  cv.addEventListener('mousemove', (e) => {
    hoverX = localX(e);
    const cur = LY.curEv();
    let cursor = 'crosshair';
    if (cur && LY.isLyric(cur)) {
      if (Math.abs(hoverX - t2x(cur.start)) < 6 || Math.abs(hoverX - t2x(cur.end)) < 6) cursor = 'ew-resize';
      else { const sy = K.parseSyls(cur); let tt = cur.start; for (let i = 0; i < sy.length; i++) { if (i > 0 && Math.abs(hoverX - t2x(tt)) < 5) cursor = 'ew-resize'; tt += sy[i].dur; } }
    }
    cv.style.cursor = cursor;
    if (!drag) draw();
  });
  cv.addEventListener('mouseleave', () => { hoverX = -1; draw(); });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey) zoom(e.deltaY > 0 ? 1.25 : 0.8, localX(e));
    else setStart(view.start + (e.deltaY + e.deltaX) * view.msPerPx * 0.8);
  }, { passive: false });

  // 設定開始／結束＝播放位置（快捷鍵 [ ]）
  W.setStartAtPlayhead = () => { const e = LY.curEv(); if (!e) return; const t = LY.Preview.time(); LY.edit(() => { if (A.hasKaraoke(e.text)) shiftStartKeepSyls(e, Math.min(t, e.end - 50)); else e.start = Math.min(t, e.end - 50); }, 'timing'); };
  W.setEndAtPlayhead = () => { const e = LY.curEv(); if (!e) return; const t = LY.Preview.time(); LY.edit(() => { e.end = Math.max(t, e.start + 50); }, 'timing'); };

  // ------------------------------------------------------------ 起音點偵測（細調時間用）
  function hann(N) { const w = new Float32Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); return w; }
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2;
          const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  W.fft = fft;
  // 回傳每 10 毫秒一點的「起音強度」與「音量」（只看人聲頻帶 150～4000 Hz）
  W.analyze = function () {
    if (onsetCache) return onsetCache;
    if (!audio) throw new Error('還沒有讀到歌曲的聲音');
    const target = 11025, f = Math.max(1, Math.round(audio.sr / target)), sr = audio.sr / f;
    const n = Math.floor(audio.data.length / f), x = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < f; k++) s += audio.data[i * f + k]; x[i] = s / f; }
    const N = 512, hop = Math.round(sr / 100), win = hann(N);
    const lo = Math.floor(150 / (sr / N)), hi = Math.floor(4000 / (sr / N));
    const frames = Math.floor((n - N) / hop);
    const flux = new Float32Array(frames), rms = new Float32Array(frames);
    let prev = new Float32Array(hi - lo);
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let t = 0; t < frames; t++) {
      let e = 0;
      for (let i = 0; i < N; i++) { const v = x[t * hop + i]; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      rms[t] = Math.sqrt(e / N);
      fft(re, im);
      const cur = new Float32Array(hi - lo);
      let fl = 0;
      for (let b = lo; b < hi; b++) { const m = Math.log1p(100 * Math.hypot(re[b], im[b])); cur[b - lo] = m; const d = m - prev[b - lo]; if (d > 0) fl += d; }
      flux[t] = fl; prev = cur;
    }
    // 平滑＋正規化
    const sm = new Float32Array(frames);
    for (let t = 0; t < frames; t++) { let s = 0, c = 0; for (let k = -2; k <= 2; k++) { const v = flux[t + k]; if (v !== undefined) { s += v; c++; } } sm[t] = s / c; }
    let mean = 0; for (const v of sm) mean += v; mean /= frames || 1;
    let sd = 0; for (const v of sm) sd += (v - mean) ** 2; sd = Math.sqrt(sd / (frames || 1)) || 1;
    const peaks = [];
    for (let t = 2; t < frames - 2; t++) if (sm[t] > sm[t - 1] && sm[t] >= sm[t + 1] && sm[t] > mean + 0.35 * sd) peaks.push({ t: t * 10, s: (sm[t] - mean) / sd });
    let rmax = 0; for (const v of rms) rmax = Math.max(rmax, v);
    onsetCache = { peaks, rms, rmax: rmax || 1, hopMs: 10 };
    return onsetCache;
  };
  // 細調：每個字的開始往附近最強的起音點靠；句子結束對到聲音變小的地方
  W.tune = function (evs, strength, opt) {
    opt = opt || {};
    const an = W.analyze();
    const win = 60 + 160 * strength;          // 搜尋範圍（毫秒）
    let moved = 0;
    for (const ev of evs) {
      if (!A.hasKaraoke(ev.text)) K.autoSplit(ev, 'char');
      const sy = K.parseSyls(ev);
      if (!sy.length) continue;
      const abs = [];
      let t = ev.start;
      for (const s of sy) { abs.push(t); t += s.dur; }
      const end0 = t;                           // 卡拉OK動畫結束（可能比字幕顯示的結束早）
      const out = abs.slice();
      for (let i = 0; i < abs.length; i++) {
        if (i === 0 && opt.keepStart) continue;
        const lo = i > 0 ? out[i - 1] + 40 : abs[i] - win, hi2 = i + 1 < abs.length ? abs[i + 1] + win * 0.5 : abs[i] + win;
        let best = null, bestScore = 0;
        for (const p of an.peaks) {
          if (p.t < Math.max(lo, abs[i] - win) || p.t > Math.min(hi2, abs[i] + win)) continue;
          const score = p.s * (1 - Math.abs(p.t - abs[i]) / (win * 1.6));
          if (score > bestScore) { bestScore = score; best = p.t; }
        }
        if (best !== null) out[i] = Math.round(abs[i] + (best - abs[i]) * (0.35 + 0.65 * strength));
        if (i > 0 && out[i] < out[i - 1] + 40) out[i] = out[i - 1] + 40;
      }
      // 句尾：最後一個字開始後，聲音降到這句最大音量 25% 以下的地方
      let newEnd = end0;
      if (opt.fixEnd !== false) {
        const i0 = Math.floor(out[out.length - 1] / an.hopMs);
        let peak = 0;
        for (let k = Math.floor(out[0] / an.hopMs); k < Math.floor(end0 / an.hopMs) && k < an.rms.length; k++) peak = Math.max(peak, an.rms[k]);
        for (let k = i0 + 15; k < Math.min(an.rms.length, Math.floor((end0 + 900) / an.hopMs)); k++) {
          if (an.rms[k] < peak * 0.25) { newEnd = Math.round(k * an.hopMs + 80); break; }
        }
        newEnd = Math.round(end0 + (newEnd - end0) * strength);
        newEnd = Math.max(newEnd, out[out.length - 1] + 120);
      }
      const ns = sy.map((s, i) => Object.assign({}, s, { dur: (i + 1 < out.length ? out[i + 1] : newEnd) - out[i] }));
      if (out[0] !== ev.start || newEnd !== end0 || ns.some((s, i) => s.dur !== sy[i].dur)) moved++;
      ev.start = out[0]; ev.end = Math.max(newEnd, ev.end);
      K.setSyllables(ev, ns);
    }
    return moved;
  };
  W.tuneDialog = async function () {
    if (!S.doc) return;
    if (!audio) return LY.toast('還沒有讀到歌曲的聲音，請稍等或先載入歌曲', 'err');
    const sl = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: S.pref.tune || 0.7 });
    const lbl = h('span', { class: 'v' }, sl.value);
    sl.oninput = () => (lbl.textContent = sl.value);
    const scope = LY.selectEl(['all', '全部歌詞'], ['sel', '選取的行（' + S.sel.size + ' 行）'], S.sel.size > 1 ? 'sel' : 'all', () => 0);
    const keepStart = h('input', { type: 'checkbox' }), fixEnd = h('input', { type: 'checkbox', checked: true });
    const ok = await LY.dialog({ title: '🎯 依波形細調時間（AI）', width: '480px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '分析歌聲的「起音點」（每個字開始唱時，人聲頻帶的能量突然增加），把每個字的開始時間往最接近的起音點靠，句尾對到聲音變小的地方。全部在電腦上計算，不需要網路。'),
      h('div', { class: 'prm' }, h('label', {}, '調整強度'), sl, lbl), h('label', { class: 'fld' }, '範圍　', scope),
      h('label', { class: 'inline' }, keepStart, '不要動每句的第一個字'), h('br'), h('label', { class: 'inline' }, fixEnd, '同時調整句尾')),
    buttons: [{ label: '取消', value: false }, { label: '開始細調', primary: true, value: true }] });
    if (!ok) return;
    LY.savePref({ tune: +sl.value });
    const b = LY.busy('分析歌聲…');
    await new Promise((r) => setTimeout(r, 30));
    try {
      let n = 0;
      const act = fixEnd.checked && LY.Vocal ? await LY.Vocal.activity().catch(() => null) : null;
      LY.edit(() => {
        const evs = scope.value === 'sel' ? S.doc.events.filter((e) => S.sel.has(e.id) && LY.isLyric(e)) : LY.lyricLines();
        n = W.tune(evs, +sl.value, { keepStart: keepStart.checked, fixEnd: fixEnd.checked });
        // 句尾：動畫在人聲停下來時完成（有純人聲音軌最準；沒有就限制最後一個字的長度）
        if (fixEnd.checked && LY.Vocal) LY.Vocal.alignEndsSync(evs, act);
      }, 'tune');
      b.close();
      LY.toast('已細調 ' + n + ' 句。按 R 播放目前這一句聽聽看，不滿意可以按 Ctrl+Z 復原。', 'ok');
      if (S.doc.events.some(LY.isTpl)) LY.runCommand('套用卡拉OK模板()', { quiet: true }).catch(LY.err);
    } catch (e) { b.close(); LY.err(e); }
  };

  // ------------------------------------------------------------ 事件
  LY.on('open', (p) => { view = { start: 0, msPerPx: 12 }; source = 'mix'; W.syncSourceButton(); loadAudio(p.audio || p.media); });
  LY.on('vocal', () => W.syncSourceButton());
  LY.on('close', () => { audio = null; });
  LY.on('cur', () => { if (ks && ks.id !== S.cur) finish(); });
  LY.on('close', () => finish());
  LY.on('doc', (what) => { if (ks && (what === 'undo' || !LY.ev(ks.id) || !K.parseSyls(LY.ev(ks.id))[ks.i])) { clearTimeout(ks.t); ks = null; showPad(); } });
  LY.on('resize', () => { chipKey = ''; draw(); });
  LY.on('cur', () => { const e = LY.curEv(); const { w } = css(); if (e && (t2x(e.start) < 0 || t2x(e.end) > w)) W.focusCurrent(); else draw(); });
  LY.on('doc', () => draw());
  LY.on('resize', () => { specCache = null; draw(); });
  new ResizeObserver(() => draw()).observe(cv);
  LY.on('time', (t) => {
    const { w } = css();
    if (follow && LY.Preview.playing() && !drag) { const x = t2x(t); if (x > w * 0.85 || x < 0) { view.start = Math.max(0, t - w * view.msPerPx * 0.15); specCache = null; } }
    draw();
  });
})();
