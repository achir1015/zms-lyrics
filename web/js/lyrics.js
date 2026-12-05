/* 歌詞與時間：語音轉字幕（本機 faster-whisper，可貼正確歌詞自動對時）、貼上歌詞、跟著音樂打拍子對時。 */
(function () {
  const LY = window.LY;
  const { $, h } = LY;
  const A = LY.ASS, K = LY.Kara, S = LY.S;
  const L = (LY.Lyrics = {});

  L.renderPane = function () {
    const pane = $('#pane-lyrics');
    pane.innerHTML = '';
    if (!S.doc) return;
    const n = LY.lyricLines().length, ro = !S.proj.editable;
    const big = (icon, title, desc, fn, dis) => h('button', { class: 'btn', disabled: !!dis || ro, style: { display: 'block', width: '100%', textAlign: 'left', margin: '6px 0', whiteSpace: 'normal' }, onclick: fn },
      h('b', {}, icon + ' ' + title), h('div', { class: 'hint', style: { padding: '2px 0 0' } }, desc));
    pane.append(h('p', { class: 'hint', style: { padding: 0 } }, '目前 ' + n + ' 句歌詞。建議流程：① 語音轉字幕（有正確歌詞就一起貼上）→ ② 依波形細調 → ③ 到「✨ 特效」選一個卡拉OK特效。'),
      big('🎙', '語音轉字幕（本機 AI）', LY.LOCAL ? '在這台裝置的瀏覽器裡用免費的 Whisper 模型聽歌聲（第一次要下載模型），產生每個字都有時間的卡拉OK字幕。電腦版更快更準。' : '用電腦上的免費語音辨識模型聽歌聲，產生每個字都有時間的卡拉OK字幕。貼上正確歌詞的話，會把時間對齊到正確的字。', () => L.asrDialog(), !S.proj.audio),
      big('📝', '貼上歌詞', '把歌詞（每行一句）貼進來，可以選擇：用語音辨識對時、跟著音樂打拍子、或平均分配時間。', () => L.pasteDialog()),
      big('👆', '跟著音樂打拍子對時', '播放歌曲，每句開始唱的時候點一下小白球（電腦可按空白鍵），簡單又準。', () => L.tapDialog(), !S.proj.media),
      big('🎯', '依波形細調時間（AI）', '用歌聲的起音點把每個字自動對準，句尾對到聲音結束的地方。', () => LY.Wave.tuneDialog(), !S.proj.audio),
      big('🎤', 'AI 分離人聲（純人聲音軌）' + (LY.Vocal.has() ? ' ✓' : ''), LY.Vocal.has() ? '已經有純人聲音軌。波形工具列按「人聲」可以切換顯示；要重新分離再按一次。' : '伴奏太大聲、蓋過人聲時用：AI 把歌聲分離出來（同 UVR5 的 Kim_Vocal_2），看得出每一句真正唱完的地方。只用處理器，第一次要下載約 67 MB。', () => LY.Vocal.dialog(), !(S.proj.audio || S.proj.media)),
      big('🏁', '句尾對齊人聲（動畫在人聲停時完成）', '每一句的卡拉OK動畫在歌手唱完的那一刻完成，不會跟著後面的音樂繼續跑。有純人聲音軌最準。可用 D／W 聽句尾前後 0.5 秒確認。', () => LY.Vocal.alignDialog(), !n),
      big('✂', '拆字（一字一音節）', '沒有卡拉OK時間的句子，一個字一個音節平均分配。', () => LY.runCommand('拆字()').catch(LY.err)),
      big('⏱', '時間平移', '整首歌字幕太早或太晚：全部往前或往後移。', () => LY.Side.toolDialog('時間平移')),
      big('🌐', '雙語字幕', '複製時間軸做第二語言（例如中英對照），獨立樣式放上方或下方。', () => LY.Side.toolDialog('雙語字幕')));
  };

  // 新增歌曲後：問要不要馬上語音轉字幕
  L.afterNewSong = async function () {
    if (!S.proj || !S.proj.audio) return L.pasteDialog();
    let close;
    const r = await LY.dialog({ title: '歌曲已載入 🎵', body: h('div', {}, h('p', {}, '下一步要怎麼建立歌詞字幕？'),
      h('div', { class: 'opt-grid' },
        h('div', { class: 'opt', onclick: () => close('asr') }, h('b', {}, '🎙 語音轉字幕'), h('small', {}, '電腦自動聽歌聲寫出歌詞與時間（可以再貼正確歌詞對齊）')),
        h('div', { class: 'opt', onclick: () => close('paste') }, h('b', {}, '📝 我有歌詞'), h('small', {}, '貼上歌詞，再自動對時或打拍子對時')))),
    buttons: [{ label: '稍後再說', value: null }], onOpen: (b, c) => (close = c) });
    if (r === 'asr') L.asrDialog(); else if (r === 'paste') L.pasteDialog();
  };

  // ------------------------------------------------------------ 語音轉字幕
  L.asrDialog = async function (lyricsText) {
    if (!S.proj || !S.proj.audio) return LY.toast('請先載入歌曲', 'err');
    let models = [];
    try { models = await LY.get('asr_models'); } catch (e) { return LY.err(e); }
    let model = S.pref.asrModel || (LY.LOCAL ? 'base' : 'small');
    if (models.length && !models.some((m) => m.id === model)) model = models[0].id;
    const opts = h('div', { class: 'opt-grid' });
    const drawOpts = () => { opts.innerHTML = ''; for (const m of models) opts.append(h('div', { class: 'opt' + (m.id === model ? ' on' : ''), onclick: () => { model = m.id; drawOpts(); } }, h('b', {}, m.name + (m.ready ? ' ✓' : '')), h('small', {}, m.desc + (m.ready ? '（已下載）' : '（第一次要下載）')))); };
    drawOpts();
    const lang = LY.selectEl(['zh', '中文（國語，輸出繁體）'], ['yue', '粵語'], ['en', '英文'], ['ja', '日文'], ['ko', '韓文'], ['auto', '自動判斷'], S.pref.asrLang || 'zh', () => 0);
    const lyr = h('textarea', { class: 'lyr-box', placeholder: '（選填）貼上正確歌詞，每行一句。\n有歌詞的話，辨識出來的時間會對齊到這些字，錯字也沒關係。', value: lyricsText || '' });
    const vad = h('input', { type: 'checkbox', checked: true });
    const replace = LY.selectEl(['replace', '取代目前的歌詞'], ['append', '加在後面'], LY.lyricLines().length ? 'replace' : 'replace', () => 0);
    const ok = await LY.dialog({ title: '🎙 語音轉字幕（本機 AI，免費）', width: '640px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, LY.LOCAL ? '在這台裝置的瀏覽器裡辨識（transformers.js＋Whisper），歌曲不會上傳。第一次使用要下載模型（約 80～250 MB），之後會留在瀏覽器裡。手機比較慢，一首 4 分鐘的歌可能要好幾分鐘；要更快請用電腦版。' : '在您的電腦上用 faster-whisper 辨識（只用處理器，不會讓顯示卡過熱當機），不會上傳歌曲。一首 4 分鐘的歌，「標準」大約需要 1～4 分鐘。'),
      h('div', { class: 'sec-h' }, '辨識模型'), opts, h('label', { class: 'fld' }, '語言　', lang), h('div', { class: 'sec-h' }, '正確歌詞（建議）'), lyr,
      h('label', { class: 'inline' }, vad, '略過間奏（只辨識有人聲的地方）'), '　', h('label', { class: 'inline' }, '辨識結果：', replace)),
    buttons: [{ label: '取消', value: false }, { label: '開始辨識', primary: true, value: true }] });
    if (!ok) return;
    LY.savePref({ asrModel: model, asrLang: lang.value });
    return L.runAsr({ model, lang: lang.value, lyrics: lyr.value, vad: vad.checked, mode: replace.value });
  };
  L.runAsr = async function (o) {
    let job;
    try { job = (await LY.api('asr_start', { audio: S.proj.audio, model: o.model || 'small', lang: o.lang || 'zh', lyrics: o.lyrics || '', vad: o.vad !== false })).job; } catch (e) { return LY.err(e); }
    const bar = h('div', { class: 'progress' }, h('div')), msg = h('p', {}, '準備中…');
    let done = false, close = null;
    const dlg = LY.dialog({ title: '🎙 語音轉字幕中…', body: h('div', {}, msg, bar, h('p', { class: 'hint', style: { padding: '6px 0 0' } }, '可以先去做別的事，完成後會自動放進字幕。')),
      buttons: [{ label: '取消辨識', value: 'cancel' }], esc: false, onOpen: (b, c) => (close = c) });
    dlg.then((v) => { if (v === 'cancel' && !done) LY.api('asr_cancel', { id: job }).catch(() => 0); });
    let jr;
    for (;;) {
      await new Promise((r) => setTimeout(r, 800));
      try { jr = await LY.get('asr_job', { id: job }); } catch (e) { done = true; close && close(null); return LY.err(e); }
      msg.textContent = jr.msg; bar.firstChild.style.width = jr.pct + '%';
      if (jr.state !== 'run') break;
    }
    done = true;
    close && close(null);
    if (jr.state === 'cancel') return LY.toast('已取消辨識');
    if (jr.state === 'error') return LY.err(new Error('語音辨識失敗：' + jr.error));
    L.putLines(jr.lines, o.mode || 'replace');
    LY.toast('語音轉字幕完成：' + jr.lines.length + ' 句。建議接著做「依波形細調時間」，再選卡拉OK特效。', 'ok');
    LY.emit('asrdone', jr);
    return jr;
  };
  // 辨識／對時結果 → 字幕行（每個字一個 \k 音節）
  L.putLines = function (lines, mode) {
    const style = LY.FX.mainStyle(S.doc);
    const evs = lines.map((ln) => {
      const start = Math.round(ln.start * 1000), syls = ln.syls || [];
      let text = '';
      let t = start;
      syls.forEach((s, i) => {
        const a = Math.round(s.t0 * 1000), b = Math.round((i + 1 < syls.length ? syls[i + 1].t0 : s.t1) * 1000);
        if (a > t + 30) text += '{\\k' + Math.round((a - t) / 10) + '}';
        text += '{\\k' + Math.max(1, Math.round((b - Math.max(a, t)) / 10)) + '}' + s.text;
        t = b;
      });
      const end = Math.max(t, Math.round(ln.end * 1000));
      return A.newEvent({ start, end, style, text: text || ln.text || '' });
    });
    LY.edit(() => {
      if (mode !== 'append') S.doc.events = S.doc.events.filter((e) => !LY.isLyric(e) || e.style !== style).filter((e) => !LY.isFx(e));
      S.doc.events = S.doc.events.concat(evs);
      if (evs[0]) { S.cur = evs[0].id; S.sel = new Set([evs[0].id]); }
    }, 'asr');
    LY.Vocal.run(evs).catch(LY.err);          // 句尾對齊人聲（也會重新套用卡拉OK模板）
  };

  // ------------------------------------------------------------ 貼上歌詞
  L.pasteDialog = async function (preferAsr) {
    if (!S.doc) return;
    const ta = h('textarea', { class: 'lyr-box', style: { height: '260px' }, placeholder: '把歌詞貼在這裡，每行一句。空白行會被略過。' });
    ta.value = LY.lyricLines().map((e) => A.strip(e.text).replace(/\\N/g, ' ')).join('\n');
    let how = preferAsr && S.proj.audio ? 'asr' : S.proj.media ? 'tap' : 'even';
    const opts = h('div', { class: 'opt-grid', style: { gridTemplateColumns: '1fr 1fr 1fr' } });
    const drawOpts = () => {
      opts.innerHTML = '';
      const o = (id, t, d, dis) => h('div', { class: 'opt' + (how === id ? ' on' : ''), style: dis ? { opacity: 0.4, pointerEvents: 'none' } : null, onclick: () => { how = id; drawOpts(); } }, h('b', {}, t), h('small', {}, d));
      opts.append(o('asr', '🎙 語音辨識對時', '電腦聽歌聲，對到每個字（最省事）', !S.proj.audio), o('tap', '👆 打拍子對時', '播放時每句開始點一下小白球（或按空白鍵）', !S.proj.media), o('even', '⚖ 平均分配', '先平均放，之後再細調'));
    };
    drawOpts();
    const ok = await LY.dialog({ title: '📝 貼上歌詞', width: '620px', body: h('div', {}, ta, h('div', { class: 'sec-h' }, '時間要怎麼對？'), opts),
      buttons: [{ label: '取消', value: false }, { label: '下一步', primary: true, value: true }] });
    if (!ok) return;
    const lines = ta.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (!lines.length) return LY.toast('沒有歌詞', 'err');
    if (how === 'asr') return L.runAsr({ model: S.pref.asrModel || 'small', lang: S.pref.asrLang || 'zh', lyrics: lines.join('\n'), mode: 'replace' });
    if (how === 'tap') return L.tapDialog(lines);
    const total = (S.proj.duration || 0) * 1000 || lines.length * 4000;
    const start = Math.min(10000, total * 0.06), per = (total - start) / lines.length;
    const style = LY.FX.mainStyle(S.doc);
    LY.edit(() => {
      S.doc.events = S.doc.events.filter((e) => !(LY.isLyric(e) && e.style === style) && !LY.isFx(e));
      lines.forEach((t, i) => { const e = A.newEvent({ start: Math.round(start + i * per), end: Math.round(start + (i + 0.92) * per), style, text: t }); K.autoSplit(e, 'char'); S.doc.events.push(e); });
      const f = LY.lyricLines()[0]; if (f) { S.cur = f.id; S.sel = new Set([f.id]); }
    }, 'lyrics');
    LY.toast('已平均分配 ' + lines.length + ' 句，請用「依波形細調」或拖曳波形調整', 'ok');
  };

  // ------------------------------------------------------------ 打拍子對時
  L.tapDialog = async function (lines) {
    if (!S.proj.media) return LY.toast('請先載入歌曲', 'err');
    lines = lines || LY.lyricLines().map((e) => A.strip(e.text).replace(/\\N/g, ' '));
    if (!lines.length) return L.pasteDialog();
    const taps = [];
    const list = h('div', { style: { maxHeight: '300px', overflow: 'auto', fontSize: '18px', lineHeight: '1.9' } });
    const count = h('span', { class: 'tap-count' });
    const draw = () => {
      count.textContent = Math.min(taps.length, lines.length) + '／' + lines.length + ' 句';
      list.innerHTML = '';
      lines.forEach((t, i) => list.append(h('div', { style: { padding: '0 8px', borderRadius: '6px', background: i === taps.length ? 'rgba(255,79,154,.25)' : '', color: i < taps.length ? '#3cc8ff' : '' } }, (taps[i] !== undefined ? A.fmtShort(taps[i]) + '　' : '　　　　　　') + t)));
      const cur = list.children[taps.length];
      if (cur) cur.scrollIntoView({ block: 'center' });
    };
    draw();
    let close;
    const finish = () => close && close(true);
    // 記下一句的開始時間（空白鍵、Enter、點小白球都走這裡）
    const tap = () => {
      if (taps.length < lines.length) { taps.push(LY.Preview.time()); draw(); }
      if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* */ }
      ball.classList.remove('hit'); void ball.offsetWidth; ball.classList.add('hit');
      if (taps.length === lines.length) finish();
    };
    const undo = () => { taps.pop(); draw(); };
    const onKey = (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) tap(); }
      else if (e.key === 'Backspace' || e.key === 'ArrowUp') { e.preventDefault(); undo(); }
    };
    // 手機、平板沒有空白鍵：點小白球。用 pointerdown（手指一碰到就算），比 click 少了放開的延遲，時間比較準
    const ball = h('button', { class: 'tap-ball', type: 'button', title: '點一下＝按空白鍵', 'aria-label': '這一句開始唱了',
      onpointerdown: (e) => { e.preventDefault(); tap(); }, onclick: (e) => e.preventDefault() }, h('span', {}, '點'));
    const back = h('button', { class: 'btn sm', type: 'button', onclick: undo }, '↶ 上一句');
    // 小白球下方：捲動的人聲波形。紅線＝現在，右邊是馬上要唱的聲音；波形碰到紅線的瞬間就是開始唱
    const wcv = h('canvas', { class: 'tap-wave', 'aria-hidden': 'true' });
    const wlbl = h('div', { class: 'tap-wlbl' }, '讀取人聲波形…');
    let env = null, raf = 0;
    (async () => {
      try { if (LY.Vocal && LY.Vocal.has()) { const a = await LY.Vocal.activity(); if (a) env = { v: a.rms, hopMs: 10, vocal: true }; } } catch (e) { /* 改用原音 */ }
      if (!env && LY.Wave.envelope) env = LY.Wave.envelope();
      if (env) {
        const s = Array.from(env.v).filter((x) => x > 0).sort((a, b) => a - b);
        env.max = s[Math.floor(s.length * 0.985)] || 1;
        // 原音一直有伴奏：扣掉底噪（30% 分位）再放大，才看得出人聲進來時變大；純人聲安靜時本來就接近 0
        env.lo = env.vocal ? 0 : (s[Math.floor(s.length * 0.3)] || 0);
        if (env.max <= env.lo) env.max = env.lo + 1e-6;
      }
      wlbl.textContent = !env ? '沒有讀到聲音波形' : env.vocal
        ? '藍色＝人聲（AI 分離的純人聲）。波形碰到紅線的瞬間就是開始唱，那時點小白球。'
        : '灰色＝原音波形，突然變大的地方通常是開始唱。先在「波形」做「AI 分離人聲」，這裡就只剩人聲，更好認。';
    })();
    const BEFORE = 1500, AFTER = 4500;
    const drawWave = () => {
      raf = requestAnimationFrame(drawWave);
      const w = wcv.clientWidth, hh = wcv.clientHeight;
      if (!w || !hh) return;
      const dpr = window.devicePixelRatio || 1;
      if (wcv.width !== Math.round(w * dpr) || wcv.height !== Math.round(hh * dpr)) { wcv.width = Math.round(w * dpr); wcv.height = Math.round(hh * dpr); }
      const c = wcv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, hh);
      const now = LY.Preview.time(), msPx = (BEFORE + AFTER) / w, t0 = now - BEFORE, px = BEFORE / msPx, mid = hh / 2;
      if (env) {
        c.fillStyle = env.vocal ? '#3cc8ff' : '#9fb0c8';
        for (let x = 0; x < w; x += 2) {
          const k0 = Math.floor((t0 + x * msPx) / env.hopMs), k1 = Math.ceil((t0 + (x + 2) * msPx) / env.hopMs);
          let m = 0;
          for (let k = Math.max(0, k0); k < k1 && k < env.v.length; k++) if (env.v[k] > m) m = env.v[k];
          const r = Math.max(0, Math.min(1, (m - env.lo) / (env.max - env.lo)));
          const a = (env.vocal ? Math.sqrt(r) : Math.pow(r, 1.3)) * (mid - 3);
          if (a > 0.6) c.fillRect(x, mid - a, 1.5, a * 2);
        }
      }
      c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, px, hh);          // 已經過去的部分暗一點
      c.font = 'bold 12px sans-serif';
      taps.forEach((t, i) => {                                            // 已點的每一句：粉紅線＋句號
        const x = (t - t0) / msPx;
        if (x < -30 || x > w) return;
        c.fillStyle = '#ff4f9a'; c.fillRect(x - 1, 0, 2, hh); c.fillText(String(i + 1), x + 4, 14);
      });
      c.fillStyle = '#ff3b30'; c.fillRect(px - 1.5, 0, 3, hh);              // 紅線＝現在
    };
    document.addEventListener('keydown', onKey, true);
    LY.Preview.play(0);
    const ok = await LY.dialog({ title: '👆 打拍子對時：每句開始唱的時候點小白球（或按空白鍵）', width: '620px',
      body: h('div', {}, h('p', { class: 'hint', style: { padding: 0 } }, '歌曲已開始播放。粉紅色那一句開始唱的瞬間，點一下下面的小白球（電腦也可以按空白鍵或 Enter）；按錯了點「上一句」（或按 Backspace）。全部點完會自動結束。'), list,
        h('div', { class: 'tap-row' }, back, ball, count), wcv, wlbl),
      buttons: [{ label: '取消', value: false }, { label: '完成', primary: true, value: true }], esc: false,
      onOpen: (b, c) => { close = c; raf = requestAnimationFrame(drawWave); } });
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey, true);
    LY.Preview.pause();
    if (!ok || !taps.length) return;
    const style = LY.FX.mainStyle(S.doc);
    const dur = (S.proj.duration || 0) * 1000 || taps[taps.length - 1] + 5000;
    LY.edit(() => {
      S.doc.events = S.doc.events.filter((e) => !(LY.isLyric(e) && e.style === style) && !LY.isFx(e));
      taps.forEach((t, i) => {
        const next = taps[i + 1] !== undefined ? taps[i + 1] : Math.min(dur, t + 6000);
        const e = A.newEvent({ start: Math.max(0, t - 80), end: Math.max(t + 500, next - 150), style, text: lines[i] });
        K.autoSplit(e, 'char');
        S.doc.events.push(e);
      });
      const f = LY.lyricLines()[0]; if (f) { S.cur = f.id; S.sel = new Set([f.id]); }
    }, 'lyrics');
    LY.toast('已對好 ' + taps.length + ' 句的時間。接著建議「依波形細調時間」，讓每個字更準。', 'ok');
    // 每句結束＝下一句開始前，動畫會一路拖到下一句 → 句尾對齊人聲（動畫在人聲停時完成）
    setTimeout(() => LY.Vocal.run(LY.lyricLines()).catch(LY.err), 1200);
  };

  LY.on('doc', (w) => { if (w !== 'text' && w !== 'drag' && $('#pane-lyrics').classList.contains('on')) L.renderPane(); });
})();
