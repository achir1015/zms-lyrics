/* 輸出：字幕檔（ASS／SRT／LRC／VTT／TXT）與 KTV 影片（FFmpeg＋libass 把特效燒進影片）、輸出紀錄。 */
(function () {
  const LY = window.LY;
  const { h } = LY;
  const A = LY.ASS, S = LY.S;
  const E = (LY.Export = {});
  const FORMATS = [
    ['ass', 'ASS 進階字幕（含卡拉OK特效，Aegisub／PotPlayer／VLC／小丸工具箱可用）'],
    ['srt', 'SRT 一般字幕（純文字，剪輯軟體最通用：威力導演、會聲會影、Premiere）'],
    ['lrc', 'LRC 歌詞（逐字時間的加強版，音樂播放器可以逐字顯示）'],
    ['vtt', 'WebVTT（網頁影片字幕）'],
    ['txt', '純文字歌詞'],
  ];
  E.content = function (fmt, opt) {
    opt = opt || {};
    if (fmt === 'ass') return A.serialize(S.doc, { noTemplates: !!opt.noTemplates });
    if (fmt === 'srt') return A.toSRT(S.doc);
    if (fmt === 'vtt') return A.toVTT(S.doc);
    if (fmt === 'lrc') return A.toLRC(S.doc, opt.enhanced !== false, { title: S.proj.name, artist: S.proj.artist });
    return A.toText(S.doc);
  };
  E.saveFile = async function (fmt, opt) {
    opt = opt || {};
    const content = E.content(fmt, opt), name = opt.name || S.proj.name;
    if (LY.LOCAL) { LY.LOCAL.download(name + '.' + fmt, content); return { path: name + '.' + fmt }; }
    return LY.api('export_file', { pid: S.proj.id, fmt, name, content, folder: opt.folder || '' });
  };
  E.fileDialog = async function () {
    if (!S.doc) return;
    if (!LY.can('OUT', 1)) return LY.toast('您沒有輸出的權限', 'err');
    let fmt = S.pref.exportFmt || 'ass';
    const opts = h('div', {});
    const draw = () => { opts.innerHTML = ''; for (const [k, d] of FORMATS) opts.append(h('div', { class: 'opt' + (k === fmt ? ' on' : ''), style: { margin: '4px 0' }, onclick: () => { fmt = k; draw(); } }, h('b', {}, '.' + k), h('small', {}, d))); };
    draw();
    const name = h('input', { class: 'inp', value: S.proj.name });
    const noTpl = h('input', { type: 'checkbox' }), enh = h('input', { type: 'checkbox', checked: true });
    let folder = '';
    const fbtn = h('button', { class: 'btn sm', onclick: async () => { await LY.nativeReady; if (!LY.native) return; const f = await LY.native.pick_folder(''); if (f) { folder = f; fbtn.textContent = '📁 ' + f; } } }, '📁 預設資料夾（文件\\歌詞字幕）');
    const ok = await LY.dialog({ title: '📤 輸出字幕檔', width: '620px', body: h('div', {}, opts, h('label', { class: 'fld' }, '檔名', name), LY.LOCAL ? null : h('div', { class: 'fld' }, '存到　', fbtn),
      h('label', { class: 'inline' }, noTpl, 'ASS 不要包含模板行（只留結果）'), '　', h('label', { class: 'inline' }, enh, 'LRC 用逐字時間')),
    buttons: [{ label: '取消', value: false }, { label: '輸出', primary: true, value: true }] });
    if (!ok) return;
    LY.savePref({ exportFmt: fmt });
    try {
      const r = await E.saveFile(fmt, { name: name.value.trim(), folder, noTemplates: noTpl.checked, enhanced: enh.checked });
      if (LY.LOCAL) return LY.toast('已下載 ' + r.path, 'ok');
      const go = await LY.dialog({ title: '輸出完成', body: h('p', {}, '已存到：', h('br'), h('code', {}, r.path)), buttons: [{ label: '關閉', value: null }, { label: '在檔案總管顯示', primary: true, value: 'reveal' }] });
      if (go === 'reveal') LY.api('reveal', { path: r.path }).catch(LY.err);
    } catch (e) { LY.err(e); }
  };

  E.videoDialog = async function () {
    if (!S.doc) return;
    if (LY.LOCAL) return LY.LOCAL.videoDialog ? LY.LOCAL.videoDialog() : LY.toast('線上版請先輸出 ASS，再用電腦版合成影片', 'err');
    if (!LY.can('OUT', 2)) return LY.toast('您沒有輸出影片的權限', 'err');
    if (!S.proj.media) return LY.toast('請先載入歌曲', 'err');
    const isVideo = S.proj.media_info && S.proj.media_info.kind === 'video';
    const pv = S.doc.preview || {};
    let bgMode = pv.bg === 'slides' ? 'slides' : pv.bg === 'image' && pv.image ? 'image' : pv.bg === 'color' || !isVideo ? 'color' : 'video';
    let image = pv.image || null, color = pv.color || '#101820';
    const rx = +S.doc.info.PlayResX, ry = +S.doc.info.PlayResY;
    const sizes = [['1920x1080', '1920×1080 Full HD（橫式）'], ['1280x720', '1280×720 HD'], ['3840x2160', '3840×2160 4K'], ['1080x1920', '1080×1920（直式短影音）'], [rx + 'x' + ry, '和字幕解析度一樣（' + rx + '×' + ry + '）']];
    const size = LY.selectEl(...sizes, S.pref.vsize || (rx + 'x' + ry), () => 0);
    const quality = LY.selectEl(['high', '高畫質（檔案較大）'], ['mid', '一般'], ['small', '小檔案（傳 LINE 用）'], S.pref.vq || 'high', () => 0);
    const bgSel = LY.selectEl(...(isVideo ? [['video', '原本的影片']] : []), ['color', '純色'], ['image', '圖片'], ['slides', '🏞 台灣風景照片（依段落自動換）'], bgMode, (v) => (bgMode = v));
    const col = h('input', { type: 'color', value: color });
    const imgBtn = h('button', { class: 'btn sm', onclick: async () => { const fs = await LY.pickFiles('image'); if (!fs.length) return; try { const a = await LY.importMedia(fs[0], 'image'); image = a.id; bgMode = 'image'; bgSel.value = 'image'; imgBtn.textContent = '✓ ' + fs[0].name; } catch (e) { LY.err(e); } } }, image ? '✓ 已選圖片（換一張）' : '選擇背景圖片…');
    const name = h('input', { class: 'inp', value: S.proj.name + '（KTV）' });
    let folder = '';
    const fbtn = h('button', { class: 'btn sm', onclick: async () => { await LY.nativeReady; if (!LY.native) return; const f = await LY.native.pick_folder(''); if (f) { folder = f; fbtn.textContent = '📁 ' + f; } } }, '📁 預設資料夾（文件\\歌詞字幕）');
    const ok = await LY.dialog({ title: '🎬 輸出 KTV 影片（MP4）', width: '560px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '用內建的 FFmpeg＋libass 把卡拉OK特效直接燒進影片（和預覽看到的一樣），任何播放器、剪輯軟體、YouTube 都能用，不需要另外的合成工具。'),
      h('label', { class: 'fld' }, '背景　', bgSel), h('div', { class: 'fld' }, '純色　', col, '　圖片　', imgBtn), h('label', { class: 'fld' }, '影片大小　', size), h('label', { class: 'fld' }, '畫質　', quality),
      h('label', { class: 'fld' }, '檔名', name), h('div', { class: 'fld' }, '存到　', fbtn)),
    buttons: [{ label: '取消', value: false }, { label: '開始輸出', primary: true, value: true }] });
    if (!ok) return;
    LY.savePref({ vsize: size.value, vq: quality.value });
    if (bgMode === 'slides' && !LY.Slides.enabled()) await LY.Slides.enable(true);      // 還沒設定段落照片：自動配好
    return E.renderVideo({ bg: bgMode, image, color: col.value, size: size.value, quality: quality.value, name: name.value.trim(), folder });
  };
  E.renderVideo = async function (o) {
    await LY.saveNow();
    const inp = LY.Preview.renderInput();
    let r;
    try {
      r = await LY.api('render_start', { pid: S.proj.id, ass: inp.ass, bg: o.bg || inp.bg, image: o.image || inp.image, color: o.color || inp.color, size: o.size || (S.doc.info.PlayResX + 'x' + S.doc.info.PlayResY), quality: o.quality || 'high', name: o.name, folder: o.folder || '', fonts: inp.fonts, duration: S.proj.duration,
        slides: (o.bg || inp.bg) === 'slides' && LY.Slides.enabled() ? LY.Slides.exportInput() : null });
    } catch (e) { return LY.err(e); }
    if (o.background) return r;
    const bar = h('div', { class: 'progress' }, h('div')), msg = h('p', {}, '準備中…');
    let close = null, fin = false;
    LY.dialog({ title: '🎬 輸出影片中…', body: h('div', {}, msg, bar), buttons: [{ label: '取消', value: 'cancel' }], esc: false, onOpen: (b, c) => (close = c) })
      .then((v) => { if (v === 'cancel' && !fin) LY.api('render_cancel', { id: r.job }).catch(() => 0); });
    let j;
    for (;;) {
      await new Promise((res) => setTimeout(res, 700));
      try { j = await LY.get('render_job', { id: r.job }); } catch (e) { fin = true; close && close(null); return LY.err(e); }
      msg.textContent = j.msg; bar.firstChild.style.width = j.pct + '%';
      if (j.state !== 'run') break;
    }
    fin = true;
    close && close(null);
    if (j.state === 'error') return LY.err(new Error('影片輸出失敗：' + j.error));
    if (j.state !== 'done') return LY.toast('已取消');
    const go = await LY.dialog({ title: '影片完成 🎉', body: h('p', {}, '已存到：', h('br'), h('code', {}, r.path), h('br'), '大小 ' + LY.fmtSize(j.size || 0)),
      buttons: [{ label: '關閉', value: null }, { label: '在檔案總管顯示', value: 'reveal' }, { label: '▶ 播放', primary: true, value: 'open' }] });
    if (go === 'reveal') LY.api('reveal', { path: r.path }).catch(LY.err);
    if (go === 'open') LY.api('open_path', { path: r.path }).catch(LY.err);
    return r;
  };
  E.history = async function () {
    if (LY.LOCAL) return LY.toast('線上版的輸出直接下載到「下載」資料夾');
    let rows = [];
    try { rows = await LY.get('exports', S.proj ? { pid: S.proj.id } : {}); } catch (e) { return LY.err(e); }
    LY.dialog({ title: '🗂 輸出紀錄', width: '760px', body: rows.length ? h('table', { class: 'grid' }, h('thead', {}, h('tr', {}, ['時間', '格式', '位置', '大小', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.created_at), h('td', {}, r.fmt), h('td', { style: { wordBreak: 'break-all' } }, r.path), h('td', {}, LY.fmtSize(r.size)),
        h('td', {}, r.exists ? h('button', { class: 'mini', onclick: () => LY.api('reveal', { path: r.path }).catch(LY.err) }, '顯示') : '（已刪除）'))))) : h('p', {}, '還沒有輸出紀錄。'),
    buttons: [{ label: '關閉', primary: true, value: true }] });
  };
})();
