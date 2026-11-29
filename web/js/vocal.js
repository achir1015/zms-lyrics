/* 人聲：①AI 分離人聲（UVR5 MDX-Net Kim_Vocal_2，背景執行緒 vocal-worker.js）→ 純人聲音軌
 *       ②句尾對齊人聲：每一句的卡拉OK動畫在「人聲停下來」的那一刻完成，不會跟著後面的音樂繼續跑
 * 純人聲音軌存成一般的聲音素材，記在字幕資料 doc.vocal（{ id, name }）。 */
(function () {
  const LY = window.LY;
  const { h } = LY;
  const A = LY.ASS, K = LY.Kara, S = LY.S;
  const V = (LY.Vocal = {});
  const HOP_MS = 10;
  let actCache = null;          // { id, rms:Float32Array（每 10ms 一點）}
  let worker = null;

  V.has = () => !!(S.doc && S.doc.vocal && S.doc.vocal.id);
  V.id = () => (V.has() ? S.doc.vocal.id : null);

  // ------------------------------------------------------------ ① AI 分離人聲
  V.dialog = async function () {
    if (!S.proj || !(S.proj.audio || S.proj.media)) return LY.toast('請先載入歌曲', 'err');
    const dur = S.proj.duration || 0;
    const coi = !!window.crossOriginIsolated;
    const mobile = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    const perChunk = coi ? (mobile ? 20 : 8) : (mobile ? 70 : 30);
    const est = Math.max(1, Math.round((Math.ceil(dur / 5.75) * perChunk) / 60));
    const ok = await LY.dialog({ title: '🎤 AI 分離人聲（純人聲音軌）', width: '560px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '伴奏太大聲、蓋過人聲時，先用 AI 把歌聲分離出來（和 UVR5 的 Kim_Vocal_2 模型相同），波形與頻譜就只剩人聲，看得出每一句真正唱完的地方；「句尾對齊人聲」也會用它判斷。'),
      h('ul', { class: 'hint', style: { padding: '0 0 0 18px', margin: '6px 0' } },
        h('li', {}, '全部在這台裝置上計算，只用處理器（不用顯示卡，不會過熱），歌曲不會上傳。'),
        h('li', {}, '第一次要下載模型約 67 MB，之後會留在裝置裡。'),
        h('li', {}, '這首歌大約需要 ' + est + ' 分鐘' + (coi ? '' : '（這個環境不能多執行緒，會比較慢）') + '；可以先去做別的事，畫面請保持開著。'))),
    buttons: [{ label: '取消', value: false }, { label: '開始分離', primary: true, value: true }] });
    if (!ok) return;
    return V.separate();
  };

  V.separate = async function () {
    const id = S.proj.audio || S.proj.media;
    const msg = h('p', {}, '讀取歌曲…'), bar = h('div', { class: 'progress' }, h('div')), sub = h('p', { class: 'hint', style: { padding: '6px 0 0' } }, '');
    let close = null, done = false;
    const dlg = LY.dialog({ title: '🎤 AI 分離人聲中…', body: h('div', {}, msg, bar, sub), buttons: [{ label: '取消', value: 'cancel' }], esc: false, onOpen: (b, c) => (close = c) });
    dlg.then((v) => { if (v === 'cancel' && !done && worker) { worker.postMessage({ type: 'cancel' }); } });
    const set = (t, pct, s) => { msg.textContent = t; if (pct !== undefined) bar.firstChild.style.width = pct.toFixed(1) + '%'; if (s !== undefined) sub.textContent = s; };
    try {
      // 解碼成 44.1kHz 左右聲道（瀏覽器自動轉取樣率）
      const buf = await (await fetch(LY.mediaURL(id))).arrayBuffer();
      const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 2, 44100);
      const ab = await new Promise((res, rej) => { const p = ac.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
      const left = new Float32Array(ab.getChannelData(0));
      const right = ab.numberOfChannels > 1 ? new Float32Array(ab.getChannelData(1)) : null;
      const total = ab.length / 44100;
      set('準備模型…', 0);
      if (!worker) worker = new Worker(new URL('js/vocal-worker.js', location.href), { type: 'module' });
      const result = await new Promise((resolve, reject) => {
        worker.onmessage = (e) => {
          const m = e.data;
          if (m.type === 'download') set(m.pct < 100 ? '第一次使用：下載人聲分離模型…' : '模型已就緒', m.pct, m.pct < 100 ? Math.round(m.pct) + '%（約 67 MB）' : '');
          else if (m.type === 'stage') set(m.text, undefined, m.threads ? '使用 ' + m.threads + ' 個處理器執行緒' : '');
          else if (m.type === 'progress') set('分離人聲中… 第 ' + m.done + '／' + m.total + ' 段', m.pct, '大約還要 ' + fmtSec(m.eta) + '（歌曲長 ' + fmtSec(total) + '）');
          else if (m.type === 'done') resolve(m);
          else if (m.type === 'error') reject(new Error(m.error));
        };
        worker.onerror = (e) => reject(new Error(e.message || '背景執行緒錯誤'));
        worker.postMessage({ type: 'run', left, right }, [left.buffer].concat(right ? [right.buffer] : []));
      });
      set('儲存純人聲音軌…', 100, '');
      const name = (S.proj.name || '歌曲') + '（純人聲）.wav';
      const file = new File([wav16(result.data, result.sr)], name, { type: 'audio/wav' });
      const asset = await LY.upload(file, 'audio');
      LY.edit(() => { S.doc.vocal = { id: asset.id, name, model: 'Kim_Vocal_2' }; }, 'vocal');
      await LY.saveNow();
      actCache = null;
      done = true; close && close(null);
      LY.toast('純人聲音軌完成（' + fmtSec(result.sec) + '）。波形已切換成「人聲」；按「句尾對齊人聲」讓每句動畫在人聲停的地方完成。', 'ok');
      if (LY.Wave && LY.Wave.setSource) LY.Wave.setSource('vocal');
      LY.emit('vocal', S.doc.vocal);
      return S.doc.vocal;
    } catch (e) {
      done = true; close && close(null);
      if (/cancelled/.test(e.message)) { worker && worker.terminate(); worker = null; return LY.toast('已取消分離人聲'); }
      worker && worker.terminate(); worker = null;
      LY.err(new Error('分離人聲失敗：' + e.message));
    }
  };
  const fmtSec = (s) => { s = Math.max(0, Math.round(s || 0)); return s >= 60 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒'; };
  function wav16(data, sr) {
    let peak = 0; for (let i = 0; i < data.length; i++) { const a = Math.abs(data[i]); if (a > peak) peak = a; }
    const g = peak > 0.98 ? 0.98 / peak : 1;
    const b = new DataView(new ArrayBuffer(44 + data.length * 2));
    const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); b.setUint32(4, 36 + data.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i] * g)) * 32767, true);
    return b.buffer;
  }

  // ------------------------------------------------------------ 人聲音量（每 10ms，從純人聲音軌算）
  V.activity = async function () {
    const id = V.id();
    if (!id) return null;
    if (actCache && actCache.id === id) return actCache;
    const buf = await (await fetch(LY.mediaURL(id))).arrayBuffer();
    const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 2, 22050);
    const ab = await new Promise((res, rej) => { const p = ac.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
    const d = ab.getChannelData(0), hop = Math.round(ab.sampleRate * HOP_MS / 1000);
    const n = Math.floor(d.length / hop), rms = new Float32Array(n);
    for (let t = 0; t < n; t++) { let s = 0; for (let i = t * hop, e = i + hop; i < e; i++) s += d[i] * d[i]; rms[t] = Math.sqrt(s / hop); }
    // 稍微平滑（50ms），避免子音之間的小縫被當成停頓
    const sm = new Float32Array(n);
    for (let t = 0; t < n; t++) { let s = 0, c = 0; for (let k = -2; k <= 2; k++) { const v = rms[t + k]; if (v !== undefined) { s += v; c++; } } sm[t] = s / c; }
    actCache = { id, rms: sm };
    return actCache;
  };

  // ------------------------------------------------------------ ② 句尾對齊人聲
  // 有純人聲音軌：從這一句開始往後看，人聲（≥ 這句最大聲的 12%）停下來超過 0.5 秒＝這句唱完了。
  //   ‧動畫結束（卡拉OK音節總長）改成剛好在那裡；字幕本身可以繼續顯示。
  //   ‧如果整句的字都被拉過頭（例如打拍子時把間奏也算進來），整句的音節按比例壓回唱的範圍。
  // 沒有純人聲音軌：用整首歌的平均字長估計這句該唱多久，超過太多就壓回來；最後一個字最多中位字長 ×2.5。
  const GAP_MS = 500;
  V.alignEndsSync = function (evs, act, doc) {
    doc = doc || S.doc;
    const all = (doc ? doc.events : []).filter(LY.isLyric).sort((a, b) => a.start - b.start);
    const info = (ev) => {
      if (!A.hasKaraoke(ev.text)) K.autoSplit(ev, 'char');
      const sy = K.parseSyls(ev), abs = [];
      let t = ev.start;
      for (const s of sy) { abs.push(t); t += s.dur; }
      let li = sy.length - 1;                                   // 最後一個「有字」的音節（後面的空白 \k 不算）
      while (li > 0 && !String(sy[li].stripped || '').trim()) li--;
      const chars = sy.filter((s) => String(s.stripped || '').trim()).length;
      return { sy, abs, karaEnd: t, li, chars };
    };
    // 整首歌一個字平均唱多久（中位數，沒有純人聲時用）
    const per = all.map((e) => { if (!A.strip(e.text).trim()) return 0; const f = info(e); return f.chars ? (f.karaEnd - e.start) / f.chars : 0; }).filter((x) => x > 0).sort((a, b) => a - b);
    const perChar = per.length ? per[Math.floor(per.length / 2)] : 450;
    let changed = 0, byVocal = 0, squeezed = 0;
    for (const ev of evs) {
      if (!LY.isLyric(ev) || !A.strip(ev.text).trim()) continue;
      const { sy, abs, karaEnd, li, chars } = info(ev);
      if (!sy.length || !chars) continue;
      const lastStart = abs[li];
      const next = all.find((e) => e !== ev && e.style === ev.style && e.start > ev.start + 50);
      const limit = next ? next.start : Math.max(ev.end, karaEnd) + 1500;
      let vEnd = null;
      if (act) {
        const r = act.rms;
        const k0 = Math.max(0, Math.floor(ev.start / HOP_MS)), kEnd = Math.min(r.length, Math.floor(Math.min(limit, Math.max(karaEnd, ev.end) + 800) / HOP_MS));
        let peak = 0;
        for (let k = k0, e = Math.min(kEnd, k0 + 800); k < e; k++) if (r[k] > peak) peak = r[k];
        if (peak > 1e-4) {
          const thr = peak * 0.12, need = Math.max(3, Math.round((chars * 120) / HOP_MS));   // 至少唱了「字數 × 0.12 秒」才算數，避免把換氣當成唱完
          let last = -1, voiced = 0, stop = false;
          for (let k = k0; k < kEnd; k++) {
            if (r[k] >= thr) { last = k; voiced++; }
            else if (last >= 0 && voiced >= need && (k - last) * HOP_MS >= GAP_MS) { stop = true; break; }
          }
          if (stop) { vEnd = last * HOP_MS + 40; byVocal++; }
          else vEnd = Math.min(Math.max(karaEnd, lastStart + 120), limit);                 // 一直唱到下一句
        }
      }
      if (vEnd === null) {
        const expect = chars * perChar * 1.3;
        if (karaEnd - ev.start > expect * 1.8 && chars >= 2) vEnd = ev.start + expect;     // 整句被拉太長（間奏也算進來）
        else {
          const durs = sy.slice(0, li).filter((s) => String(s.stripped || '').trim() && s.dur > 0).map((s) => s.dur).sort((a, b) => a - b);
          const med = durs.length ? durs[Math.floor(durs.length / 2)] : perChar;
          vEnd = Math.min(karaEnd, lastStart + Math.max(700, med * 2.5));
        }
      }
      vEnd = Math.round(Math.max(ev.start + 120 * chars, vEnd) / 10) * 10;
      if (Math.abs(vEnd - karaEnd) < 20) continue;
      let ns;
      if (vEnd < lastStart + 150) {
        // 整句按比例壓回 [開始, vEnd]
        const f = (vEnd - ev.start) / Math.max(1, abs[li] + sy[li].dur - ev.start);
        let acc = 0;
        ns = sy.slice(0, li + 1).map((s, i) => { const d = i < li ? Math.round(s.dur * f / 10) * 10 : 0; acc += d; return Object.assign({}, s, { dur: d }); });
        ns[li].dur = Math.max(10, vEnd - ev.start - acc);
      } else ns = sy.slice(0, li + 1).map((s, i) => Object.assign({}, s, { dur: i < li ? s.dur : vEnd - lastStart }));
      K.setSyllables(ev, ns);                                   // 後面的空白音節拿掉：動畫完成後整句維持唱過的顏色
      if (ev.end < vEnd + 150) ev.end = vEnd + 150;
      else if (ev.end - vEnd > 3000) ev.end = vEnd + 1500;     // 後面是長間奏：唱完 1.5 秒後字幕就收起來（像 KTV）
      if (vEnd < lastStart + 150) squeezed++;
      changed++;
    }
    return { changed, byVocal, squeezed, vocal: !!act };
  };
  V.alignEnds = async function (evs, opt) {
    const act = opt && opt.noVocal ? null : await V.activity().catch(() => null);
    return V.alignEndsSync(evs, act);
  };

  // 對話框：選範圍後執行
  V.alignDialog = async function () {
    if (!S.doc) return;
    const ls = LY.lyricLines();
    if (!ls.length) return LY.toast('還沒有歌詞', 'err');
    const scope = LY.selectEl(['all', '全部歌詞（' + ls.length + ' 句）'], ['sel', '選取的行（' + S.sel.size + ' 行）'], S.sel.size > 1 ? 'sel' : 'all', () => 0);
    const ok = await LY.dialog({ title: '🎯 句尾對齊人聲（動畫在人聲停時完成）', width: '540px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '每一句的卡拉OK動畫（填色、掃光、彈跳…）會在歌手唱完這一句的那一刻剛好完成，不會跟著後面的音樂繼續跑；字幕可以繼續顯示到下一句。'),
      h('p', { class: 'hint', style: { padding: '6px 0 0' } }, V.has() ? '✓ 已有純人聲音軌，會用人聲的音量找出每一句唱完的地方（最準）。' : '還沒有純人聲音軌：先按「先分離人聲」最準；直接對齊的話，會把每句最後一個字的長度限制在合理範圍（不讓動畫拖過間奏）。'),
      h('label', { class: 'fld' }, '範圍　', scope)),
    buttons: [{ label: '取消', value: false }].concat(V.has() ? [] : [{ label: '🎤 先分離人聲', value: 'sep' }]).concat([{ label: '開始對齊', primary: true, value: true }]) });
    if (ok === 'sep') { const r = await V.separate(); return r ? V.alignDialog() : undefined; }
    if (!ok) return;
    return V.run(scope.value === 'sel' ? ls.filter((e) => S.sel.has(e.id)) : ls);
  };
  V.run = async function (evs) {
    const b = LY.busy(V.has() ? '分析人聲、對齊句尾…' : '對齊句尾…');
    try {
      const act = await V.activity().catch(() => null);
      b.close();
      let res = null;
      LY.edit(() => { res = V.alignEndsSync(evs || LY.lyricLines(), act); }, 'vocal-align');
      if (!res) return;
      if (S.doc.events.some(LY.isTpl)) await LY.runCommand('套用卡拉OK模板()', { quiet: true }).catch(LY.err);
      LY.toast('句尾對齊完成：調整了 ' + res.changed + ' 句' + (res.vocal ? '（其中 ' + res.byVocal + ' 句依人聲停頓）' : '（沒有純人聲音軌，依字長估計）') +
        (res.squeezed ? '。有 ' + res.squeezed + ' 句整句被拉太長，已壓回唱的範圍，建議接著「依波形細調時間」讓每個字對準。' : '。可以按 D／W 聽句尾前後 0.5 秒確認。'), 'ok');
      return res;
    } catch (e) { b.close(); LY.err(e); }
  };

  // 換歌或純人聲音軌變了 → 清快取
  LY.on && LY.on('open', () => { actCache = null; });
})();
