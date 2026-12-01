/* 歌名片頭：歌曲前幾秒（預設 5 秒）在畫面中央顯示歌名（字放大到約佔畫面寬度）＋下一行「作詞：登入者姓名」（字型大小 180）。
 * 做成兩行一般字幕（樣式「片頭歌名」「片頭作詞」、特效欄 title），預覽、ASS 檔、KTV 影片都會有；
 * 不是歌詞行（LY.isLyric 不算），卡拉OK模板、段落照片、句尾對齊都不會動到它。設定存在 doc.titleCard。 */
(function () {
  const LY = window.LY;
  const { h } = LY;
  const A = LY.ASS, S = LY.S;
  const TC = (LY.TitleCard = {});
  const ST_T = '片頭歌名', ST_C = '片頭作詞', FX = 'title';
  TC.DEF = { on: true, dur: 5000, size: 'auto', csize: 180 };

  // 作詞者預設：電腦版＝登入者姓名；線上版／手機版沒有登入帳號 → 用上次填的名字
  TC.defaultLyricist = () => (LY.LOCAL ? S.pref.lyricist || '' : (S.user && (S.user.name || S.user.uid)) || '');

  // 用 Canvas 量字寬（和 libass 一樣用 Noto Sans TC 粗體）
  const cv = document.createElement('canvas').getContext('2d');
  async function width100(text) {
    try { await document.fonts.load('700 100px "Noto Sans TC"', text); } catch (e) { /* */ }
    cv.font = '700 100px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    return Math.max(1, cv.measureText(text).width);
  }

  TC.has = (doc) => (doc || S.doc).events.some((e) => e.effect === FX);
  // 依設定產生（或移除）片頭兩行。回傳 doc。
  TC.build = async function (doc, opt) {
    doc = doc || S.doc;
    const o = Object.assign({}, TC.DEF, doc.titleCard || {}, opt || {});
    doc.titleCard = { on: !!o.on, title: o.title || '', lyricist: o.lyricist || '', credit: o.credit !== false, dur: +o.dur || 5000, size: o.size, csize: +o.csize || 180 };
    doc.events = doc.events.filter((e) => e.effect !== FX);
    if (!o.on) return doc;
    const W = +doc.info.PlayResX || 1920, H = +doc.info.PlayResY || 1080;
    const title = (o.title || (S.proj && S.proj.name) || '').trim();
    const who = (o.lyricist || '').trim();
    const k = H / 1080;                                         // 字型大小以 1080 高為準，其他解析度等比例
    // libass 的字型大小＝字型的行高（Noto Sans TC 上升＋下降＝1.448 個字寬），所以一個中文字寬＝大小 ÷ 1.448
    const EM = 1.448;
    // 歌名：自動＝字寬約佔畫面 88%（最大不超過畫面高一半）
    let ts;
    if (o.size === 'auto' || !+o.size) ts = Math.round(Math.min(H * 0.5, (W * 0.88 * EM * 100) / (await width100(title || '歌'))));
    else ts = Math.round(+o.size * k);
    // 作詞：預設 180；太長放不下就縮到畫面寬 92%；也不要比歌名大
    const credit = who && o.credit !== false ? '作詞：' + who : '';      // 作詞這一行可以關掉
    let cs = Math.round((+o.csize || 180) * k);
    if (credit) cs = Math.min(cs, Math.floor((W * 0.92 * EM * 100) / (await width100(credit))), Math.round(ts * 0.85));
    const base = { Fontname: 'Noto Sans TC', Bold: -1, Spacing: 0, PrimaryColour: '&H00FFFFFF', OutlineColour: '&H00301008', BackColour: '&H96000000', MarginL: 20, MarginR: 20, MarginV: 20 };
    const setStyle = (name, o2) => { const i = doc.styles.findIndex((s) => s.Name === name); const st = A.defaultStyle(name, Object.assign({}, base, o2)); if (i >= 0) doc.styles[i] = Object.assign(doc.styles[i], o2, { Fontsize: st.Fontsize }); else doc.styles.push(st); };
    setStyle(ST_T, { Fontsize: ts, Outline: Math.max(3, Math.round(ts / 28)), Shadow: Math.max(2, Math.round(ts / 45)), Alignment: 5, SecondaryColour: '&H00FFFFFF' });
    setStyle(ST_C, { Fontsize: cs, Outline: Math.max(3, Math.round(cs / 28)), Shadow: Math.max(2, Math.round(cs / 45)), Alignment: 8, SecondaryColour: '&H00FFFFFF' });
    const gap = Math.round(30 * k);
    const th = ts / EM, ch = cs / EM;                              // 實際看起來的字高
    const totalH = th + (credit ? gap + ch : 0);
    const ty = Math.round(H / 2 - totalH / 2 + th / 2);           // 兩行一起垂直置中
    const dur = Math.max(1500, +o.dur || 5000);
    const ev = [];
    if (title) ev.push(A.newEvent({ start: 0, end: dur, style: ST_T, layer: 5, effect: FX,
      text: '{\\an5\\pos(' + Math.round(W / 2) + ',' + ty + ')\\fad(450,600)\\fscx86\\fscy86\\t(0,700,\\fscx100\\fscy100)}' + title }));
    if (credit) ev.push(A.newEvent({ start: 0, end: dur, style: ST_C, layer: 5, effect: FX,
      text: '{\\an8\\pos(' + Math.round(W / 2) + ',' + Math.round(ty + th / 2 + gap - (cs - ch) / 2) + ')\\fad(700,600)}' + credit }));
    doc.events = ev.concat(doc.events);
    return doc;
  };

  // 設定視窗
  TC.dialog = async function () {
    if (!S.doc) return;
    const c = Object.assign({}, TC.DEF, S.doc.titleCard || {});
    const on = h('input', { type: 'checkbox', checked: S.doc.titleCard ? !!c.on : true });
    const title = h('input', { class: 'inp', value: c.title || (S.proj && S.proj.name) || '' });
    const who = h('input', { class: 'inp', value: c.lyricist || TC.defaultLyricist(), placeholder: '作詞者姓名' });
    const showCredit = h('input', { type: 'checkbox', checked: c.credit !== false });
    const syncCredit = () => { who.disabled = !showCredit.checked; csize.disabled = !showCredit.checked; };
    showCredit.addEventListener('change', syncCredit);
    const dur = h('input', { class: 'inp', type: 'number', min: 2, max: 30, step: 0.5, value: (c.dur || 5000) / 1000, style: { width: '80px' } });
    const auto = h('input', { type: 'checkbox', checked: c.size === 'auto' || !+c.size });
    const size = h('input', { class: 'inp', type: 'number', min: 40, max: 600, value: +c.size || 240, style: { width: '90px' } });
    const csize = h('input', { class: 'inp', type: 'number', min: 30, max: 400, value: c.csize || 180, style: { width: '90px' } });
    syncCredit();
    const ok = await LY.dialog({ title: '🎬 歌名片頭（歌曲開始時顯示）', width: '560px', body: h('div', {},
      h('p', { class: 'hint', style: { padding: 0 } }, '歌曲一開始在畫面中央顯示歌名（字放大到約佔畫面寬度），下一行顯示「作詞：姓名」。預覽、輸出字幕檔和 KTV 影片都會有。'),
      h('label', { class: 'inline' }, on, ' 顯示歌名片頭'),
      h('label', { class: 'fld' }, '歌名', title),
      h('label', { class: 'inline' }, showCredit, ' 顯示「作詞」這一行'),
      h('label', { class: 'fld' }, '作詞', who),
      h('div', { class: 'fld' }, '顯示秒數　', dur, ' 秒'),
      h('div', { class: 'fld' }, '歌名大小　', h('label', { class: 'inline' }, auto, ' 自動（約畫面寬）'), '　或　', size),
      h('div', { class: 'fld' }, '作詞大小　', csize, '（以 1080 高的畫面為準）')),
    buttons: [{ label: '取消', value: false }, { label: '套用', primary: true, value: true }] });
    if (!ok) return;
    if (LY.LOCAL && who.value.trim()) LY.savePref({ lyricist: who.value.trim() });
    const opt = { on: on.checked, title: title.value.trim(), lyricist: who.value.trim(), credit: showCredit.checked, dur: Math.round(+dur.value * 1000) || 5000, size: auto.checked ? 'auto' : +size.value || 240, csize: +csize.value || 180 };
    const doc = JSON.parse(JSON.stringify(S.doc));
    await TC.build(doc, opt);
    LY.setDoc(doc, 'titlecard');
    LY.toast(on.checked ? '已加上歌名片頭（前 ' + opt.dur / 1000 + ' 秒）' : '已移除歌名片頭', 'ok');
    if (on.checked) LY.Preview.seek(1500);
  };

  // 改了歌名：片頭用的還是舊歌名的話，跟著換
  const nameInp = document.getElementById('song-name');
  let oldName = '';
  if (nameInp) {
    nameInp.addEventListener('focus', () => { oldName = S.proj ? S.proj.name : ''; });
    nameInp.addEventListener('change', () => setTimeout(async () => {
      const tc = S.doc && S.doc.titleCard;
      if (!tc || !tc.on || !S.proj || !S.proj.editable || (tc.title && tc.title !== oldName)) return;
      const doc = JSON.parse(JSON.stringify(S.doc));
      await TC.build(doc, { title: S.proj.name });
      LY.setDoc(doc, 'titlecard');
    }, 300));
  }

  // 打開歌曲：還沒設定過片頭的歌，自動加上（可在「字幕 → 歌名片頭」關掉）
  LY.on('open', () => {
    setTimeout(async () => {
      if (!S.doc || !S.proj || !S.proj.editable || S.doc.titleCard) return;
      const who = TC.defaultLyricist();
      const doc = JSON.parse(JSON.stringify(S.doc));
      await TC.build(doc, { on: true, title: S.proj.name, lyricist: who });
      LY.setDoc(doc, 'titlecard');
      LY.toast('已自動加上歌名片頭（前 5 秒）' + (who ? '' : '；作詞者姓名請到「字幕 → 歌名片頭」填寫') + '。不需要可以在那裡關掉。', 'ok');
    }, 900);
  });
})();
