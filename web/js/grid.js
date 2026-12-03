/* 字幕格（對照 Aegisub 字幕格）與編輯框：選取、插入、複製、刪除、合併、拆開、交換、尋找取代、樣式、時間、文字與標籤按鈕。 */
(function () {
  const LY = window.LY;
  const { $, h } = LY;
  const A = LY.ASS, K = LY.Kara, S = LY.S;
  const G = (LY.Grid = {});
  const tbody = $('#sgrid tbody'), wrap = $('#grid-wrap'), box = $('#editbox');
  let anchor = null, rows = [];

  // ------------------------------------------------------------ 字幕格
  function visible() { return S.doc ? S.doc.events.filter((e) => !(S.hideFx && LY.isFx(e))) : []; }
  function cls(e) {
    if (LY.isTpl(e)) return 'tpl';
    if (LY.isFx(e)) return 'fx';
    if (e.comment) return 'cmt';
    return '';
  }
  function cps(e) {
    const n = A.strip(e.text).replace(/\\N|\s/g, '').length, d = (e.end - e.start) / 1000;
    return d > 0 ? Math.round(n / d) : 0;
  }
  function textHtml(t) {
    return LY.esc(t).replace(/\{([^}]*)\}/g, (m, b) => (/\\(k|kf|ko|K)\d/.test(b) ? '<span class="kt">·</span>' : '<span class="tg">✱</span>'));
  }
  // 欄位：[標題, 內容]。手機（窄螢幕）把「文字」移到第二欄，和「#」一起凍結在左邊（像 Excel 凍結窗格），其他欄左右滑動看
  const COLS = [
    ['#', 'n', (e, i) => '' + (i + 1)], ['層', '', (e) => '' + (e.layer || 0)], ['開始', '', (e) => A.fmtTime(e.start)], ['結束', '', (e) => A.fmtTime(e.end)],
    ['長度', '', (e) => ((e.end - e.start) / 1000).toFixed(2)], ['樣式', 'y', (e) => LY.esc(e.style)], ['演員', '', (e) => LY.esc(e.actor || '')], ['特效', '', (e) => LY.esc(e.effect || '')],
    ['字/秒', 's', (e, i, kind, c) => (kind === 'tpl' ? '' : '' + c)], ['文字', 't', (e) => textHtml(e.text)],
  ];
  const narrowNow = () => document.documentElement.classList.contains('narrow');
  let headMode = null;
  // 手機：# 文字（凍結）→ 樣式（緊接在文字旁，點目前這一列的樣式格就能下拉選）→ 時間 → 其他
  function cols() { return narrowNow() ? [COLS[0], COLS[9], COLS[5], COLS[2], COLS[3], COLS[4], COLS[1], COLS[6], COLS[7], COLS[8]] : COLS; }
  // 目前這一列的「樣式」格換成下拉選單：選好列後直接在同一列改樣式，不用看上方編輯框（選了好幾列就一起改）
  function placeStyleSel() {
    for (const old of tbody.querySelectorAll('select.g-style')) { const td = old.parentNode; const ev = LY.ev(td.parentNode.dataset.id); td.textContent = ev ? ev.style : ''; }
    const tr = tbody.querySelector('tr.cur');
    const e = tr && LY.ev(tr.dataset.id);
    if (!e || !S.proj || !S.proj.editable) return;
    const td = cell(tr, 'y');
    const sel = h('select', { class: 'g-style', title: '這一列的樣式（選了好幾列會一起改）' }, S.doc.styles.map((s) => h('option', { value: s.Name }, s.Name)));
    if (!S.doc.styles.some((s) => s.Name === e.style)) sel.prepend(h('option', { value: e.style }, e.style));
    sel.value = e.style;
    sel.addEventListener('change', () => {
      const v = sel.value;
      const ids = S.sel.has(e.id) && S.sel.size > 1 ? [...S.sel] : [e.id];
      LY.edit(() => { for (const id of ids) { const x = LY.ev(id); if (x) x.style = v; } }, 'meta');
      if (ids.length > 1) LY.toast(ids.length + ' 列都改成「' + v + '」樣式', 'ok');
    });
    td.textContent = '';
    td.append(sel);
  }
  function tdCls(k, narrow) { return k === 'n' ? (narrow ? 'c-n fz' : '') : k === 't' ? (narrow ? 'w c-t fz' : 'w') : ''; }
  function head() {
    const nw = narrowNow();
    if (headMode === nw) return;
    headMode = nw;
    $('#sgrid thead').innerHTML = '<tr>' + cols().map(([t, k]) => '<th' + (tdCls(k, nw) ? ' class="' + tdCls(k, nw) + '"' : '') + '>' + t + '</th>').join('') + '</tr>';
  }
  G.render = function () {
    head();
    rows = visible();
    const nw = narrowNow(), cs = cols();
    const html = [];
    rows.forEach((e, i) => {
      const c = cps(e);
      const kind = cls(e);
      html.push('<tr data-id="' + e.id + '" class="' + kind + (S.sel.has(e.id) ? ' sel' : '') + (e.id === S.cur ? ' cur' : '') + '">' +
        cs.map(([, k, f]) => { const cl = (k === 's' && c > 18 && !kind ? 'cps-hi' : tdCls(k, nw)); return '<td' + (cl ? ' class="' + cl + '"' : '') + '>' + f(e, i, kind, c) + '</td>'; }).join('') + '</tr>');
    });
    tbody.innerHTML = html.join('');
    if (S.hideFx && S.doc && S.doc.events.some(LY.isFx)) tbody.insertAdjacentHTML('beforeend', '<tr class="fx"><td' + (nw ? ' class="c-n fz"' : '') + '></td><td colspan="9">（已隱藏 ' + S.doc.events.filter(LY.isFx).length + ' 行特效產生的 fx 行，「檢視」選單可以顯示）</td></tr>');
    placeStyleSel();
  };
  LY.on('resize', () => { if (headMode !== null && headMode !== narrowNow() && S.doc) G.render(); });
  function markSel() {
    for (const tr of tbody.children) { const id = tr.dataset.id; tr.classList.toggle('sel', S.sel.has(id)); tr.classList.toggle('cur', id === S.cur); }
    const cur = tbody.querySelector('tr.cur');
    if (!(cur && cur.querySelector('select.g-style'))) placeStyleSel();     // 換了目前列才搬下拉選單（正在選的時候不要重建）
  }
  function scrollToCur() {
    const tr = tbody.querySelector('tr.cur');
    if (!tr) return;
    const r = tr.offsetTop, hh = wrap.clientHeight;
    if (r < wrap.scrollTop + 24 || r > wrap.scrollTop + hh - 30) wrap.scrollTop = r - hh / 3;
  }
  // 手機：手指是在「滑動」字幕列（或按住讓正在滑行的列表停下來）時，不要當成點選某一列（以前會選到別列、畫面跳回目前列）
  let touch = null, lastScroll = 0;
  const onScroll = () => { lastScroll = performance.now(); };
  wrap.addEventListener('scroll', onScroll, { passive: true });
  const main = document.querySelector('.ed-main');
  if (main) main.addEventListener('scroll', onScroll, { passive: true });
  tbody.addEventListener('touchstart', (e) => { const t = e.touches[0]; touch = { x: t.clientX, y: t.clientY, at: performance.now(), moved: e.touches.length > 1 || performance.now() - lastScroll < 150 }; }, { passive: true });
  tbody.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (touch && Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > 10) touch.moved = true; }, { passive: true });
  tbody.addEventListener('mousedown', (e) => {
    if (touch && performance.now() - touch.at < 1500) { const bad = touch.moved; touch = null; if (bad) return; }
    if (e.target.closest('select')) return;                               // 點的是這一列的樣式下拉選單
    const tr = e.target.closest('tr');
    if (!tr || !tr.dataset.id) return;
    const id = tr.dataset.id;
    if (e.shiftKey && anchor) {
      const ids = rows.map((r) => r.id), a = ids.indexOf(anchor), b = ids.indexOf(id);
      S.sel = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      S.cur = id;
      LY.emit('cur', id);
    } else if (e.ctrlKey) { LY.select(id, 'toggle'); anchor = id; }
    else if (e.button === 2 && S.sel.has(id)) { S.cur = id; LY.emit('cur', id); }
    else { LY.select(id); anchor = id; }
  });
  tbody.addEventListener('dblclick', (e) => {
    if (e.target.closest('select')) return;
    const tr = e.target.closest('tr');
    if (!tr || !tr.dataset.id) return;
    const ev = LY.ev(tr.dataset.id);
    if (ev && !LY.isTpl(ev)) LY.Preview.seek(ev.start);
    const ta = box.querySelector('.eb-text');
    if (ta) ta.focus();
  });
  tbody.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    LY.menu({ left: LY.cx(e), top: LY.cy(e), bottom: LY.cy(e) }, [
      ['＋ 在前面插入', () => G.insert(-1)], ['＋ 在後面插入', () => G.insert(1)], ['＋ 在播放位置插入', () => G.insertAtPlayhead()], ['⧉ 複製這一行', () => G.duplicate()], null,
      ['⤵ 合併選取的行', () => G.join(), '', S.sel.size < 2], ['⇅ 與下一行交換', () => G.swap()], ['✂ 拆字（一字一音節）', () => LY.runCommand('拆字()', { selectedOnly: true }).catch(LY.err)], null,
      ['⧉ 複製', () => G.copy(), 'Ctrl+C'], ['✂ 剪下', () => G.cut(), 'Ctrl+X'], ['📋 貼上', () => G.paste(), 'Ctrl+V'], null,
      [S.sel.size && [...S.sel].every((id) => (LY.ev(id) || {}).comment) ? '💬 取消註解' : '💬 設為註解', () => G.toggleComment()],
      ['🗑 刪除', () => G.del(), 'Del'],
    ]);
  });

  // ------------------------------------------------------------ 編輯框
  let typing = null;           // 打字時的復原點
  function buildBox() {
    box.innerHTML = '';
    const e = LY.curEv();
    if (!S.doc) return;
    if (!e) { box.append(h('div', { class: 'hint' }, '沒有字幕行。按「字幕 → 插入」或「音訊 → 語音轉字幕」開始。')); return; }
    const ro = !S.proj.editable;
    const set = (k, v, what) => LY.edit(() => { e[k] = v; }, what || 'meta');
    const tm = (k) => {
      const inp = h('input', { class: 'tm', value: A.fmtTime(e[k]), disabled: ro, title: k === 'start' ? '開始時間（也可以打秒數，例如 12.5）' : '結束時間' });
      inp.addEventListener('change', () => {
        const v = /^\d+(\.\d+)?$/.test(inp.value.trim()) ? Math.round(+inp.value * 1000) : A.parseTime(inp.value);
        LY.edit(() => { e[k] = v; if (e.end < e.start) e.end = e.start; }, 'timing');
      });
      return inp;
    };
    const dur = h('input', { class: 'tm', value: ((e.end - e.start) / 1000).toFixed(2), disabled: ro, title: '長度（秒）', style: { width: '62px' } });
    dur.addEventListener('change', () => LY.edit(() => { e.end = e.start + Math.round(+dur.value * 1000); }, 'timing'));
    const styleSel = h('select', { disabled: ro, title: '樣式' }, S.doc.styles.map((s) => h('option', { value: s.Name }, s.Name)));
    styleSel.value = e.style;
    styleSel.addEventListener('change', () => set('style', styleSel.value));
    const num = (k, title) => { const i = h('input', { class: 'num', type: 'number', value: e[k] || 0, disabled: ro, title }); i.addEventListener('change', () => set(k, +i.value || 0)); return i; };
    const txt = (k, ph, w) => { const i = h('input', { class: 'inp', value: e[k] || '', placeholder: ph, disabled: ro, style: { width: w, padding: '3px 6px' } }); i.addEventListener('change', () => set(k, i.value)); return i; };
    const cmt = h('input', { type: 'checkbox', checked: !!e.comment, disabled: ro });
    cmt.addEventListener('change', () => set('comment', cmt.checked));
    box.append(h('div', { class: 'eb-row' },
      h('label', { class: 'inline', title: '註解行不會顯示（卡拉OK模板行也是註解）' }, cmt, '註解'),
      h('span', { class: 'hint', style: { padding: 0 } }, '層'), num('layer', '圖層（數字大的蓋在上面）'),
      h('span', { class: 'hint', style: { padding: 0 } }, '開始'), tm('start'), h('span', { class: 'hint', style: { padding: 0 } }, '結束'), tm('end'), h('span', { class: 'hint', style: { padding: 0 } }, '長度'), dur,
      styleSel, txt('actor', '演員／說話人', '96px'), txt('effect', '特效欄', '150px'),
      h('span', { class: 'hint', style: { padding: 0 } }, '邊距 左右上下'), num('ml', '左邊距（0＝用樣式的）'), num('mr', '右邊距'), num('mv', '上下邊距')));
    const ta = h('textarea', { class: 'eb-text', disabled: ro, spellcheck: 'false', placeholder: '歌詞文字（{\\k20} 是卡拉OK時間；Enter＝完成並到下一句；Ctrl+Enter＝換行 \\N）' });
    ta.value = e.text;
    ta.addEventListener('focus', () => { typing = JSON.stringify(S.doc); });
    // 手機：文字框依內容自動長高，不在框裡捲動（不然手指往上滑會被框吃掉，整頁像凍住）
    const grow = () => { if (!narrowNow()) return; ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 2) + 'px'; };
    requestAnimationFrame(grow);
    ta.addEventListener('input', () => { e.text = ta.value.replace(/\r?\n/g, '\\N'); LY.changed('text'); updateRow(e); grow(); });
    ta.addEventListener('blur', commitTyping);
    ta.addEventListener('keydown', (k) => {
      if (k.key === 'Enter' && k.ctrlKey) { k.preventDefault(); insertAt(ta, '\\N'); }
      else if (k.key === 'Enter') { k.preventDefault(); commitTyping(); const n = LY.step(1); if (n) setTimeout(() => { const t2 = box.querySelector('.eb-text'); if (t2) t2.focus(); }, 0); }
    });
    const tag = (label, title, fn) => h('button', { class: 'tagbtn', title, disabled: ro, onclick: fn }, label);
    const wrapSel = (a, b) => () => { const s = ta.selectionStart, en = ta.selectionEnd; ta.value = ta.value.slice(0, s) + a + ta.value.slice(s, en) + b + ta.value.slice(en); typing = typing || JSON.stringify(S.doc); e.text = ta.value; commitTyping(); };
    box.append(h('div', { class: 'eb-row' },
      tag('粗', '粗體 \\b1', wrapSel('{\\b1}', '{\\b0}')), tag('斜', '斜體 \\i1', wrapSel('{\\i1}', '{\\i0}')), tag('底線', '底線 \\u1', wrapSel('{\\u1}', '{\\u0}')),
      tag('🎨 顏色', '文字顏色 \\1c', async () => { const c = await pickColor('#FFD24A'); if (c) wrapSel('{\\1c' + A.tagColor(c) + '}', '{\\r}')(); }),
      tag('淡入淡出', '\\fad(200,200)', () => { typing = JSON.stringify(S.doc); e.text = '{\\fad(200,200)}' + e.text; commitTyping(); }),
      tag('↵ 換行', '插入 \\N', () => insertAt(ta, '\\N')),
      tag('✂ 拆字', '把這一句拆成一字一音節', () => LY.edit(() => { if (!K.autoSplit(e, 'char')) { e.text = A.strip(e.text); K.autoSplit(e, 'char'); } }, 'kara')),
      tag('🧹 清除標籤', '刪除這一句所有 {…}（保留卡拉OK時間）', () => LY.edit(() => { e.text = e.text.replace(/\{([^}]*)\}/g, (m, b) => { const k = b.match(/\\(kf|ko|k|K)\d+/g); return k ? '{' + k.join('') + '}' : ''; }); }, 'text')),
      h('span', { class: 'spacer' }),
      h('span', { class: 'hint', style: { padding: 0 } }, '純文字：' + A.strip(e.text).replace(/\\N/g, ' ').slice(0, 40))), ta);
  }
  function insertAt(ta, s) { const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + s + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = p + s.length; ta.dispatchEvent(new Event('input')); }
  function commitTyping() {
    if (typing === null) return;
    const before = typing;
    typing = null;
    if (before !== JSON.stringify(S.doc)) { S.undo.push(before); S.redo = []; LY.changed('text-commit'); }
  }
  function pickColor(def) {
    return new Promise((res) => { const i = h('input', { type: 'color', value: def }); i.style.position = 'fixed'; i.style.left = '-100px'; document.body.append(i); i.addEventListener('change', () => { res(i.value); i.remove(); }); i.addEventListener('blur', () => setTimeout(() => { i.remove(); res(null); }, 300)); i.click(); });
  }
  function updateRow(e) {
    const tr = tbody.querySelector('tr[data-id="' + e.id + '"]');
    if (tr) cell(tr, 't').innerHTML = textHtml(e.text);
  }
  // 依欄位種類找格子（手機版欄位順序不同）
  function cell(tr, key) { const i = cols().findIndex((c) => c[1] === key || c[0] === key); return tr.children[i] || tr.lastElementChild; }

  // ------------------------------------------------------------ 操作
  const selected = () => S.doc.events.filter((e) => S.sel.has(e.id));
  G.insert = (dir) => {
    const c = LY.curEv();
    const n = A.newEvent({ style: c ? c.style : (S.doc.styles[0] || {}).Name, start: c ? (dir < 0 ? Math.max(0, c.start - 2000) : c.end) : LY.Preview.time(), text: '' });
    n.end = n.start + 2000;
    LY.edit(() => { const i = c ? S.doc.events.indexOf(c) : S.doc.events.length - 1; S.doc.events.splice(dir < 0 ? Math.max(0, i) : i + 1, 0, n); S.cur = n.id; S.sel = new Set([n.id]); }, 'insert');
  };
  G.insertAtPlayhead = () => {
    const t = LY.Preview.time(), c = LY.curEv();
    const n = A.newEvent({ style: c ? c.style : 'Default', start: t, end: t + 2500 });
    LY.edit(() => { const i = S.doc.events.findIndex((e) => LY.isLyric(e) && e.start > t); S.doc.events.splice(i < 0 ? S.doc.events.length : i, 0, n); S.cur = n.id; S.sel = new Set([n.id]); }, 'insert');
    setTimeout(() => { const ta = box.querySelector('.eb-text'); if (ta) ta.focus(); }, 30);
  };
  G.duplicate = () => {
    const sel = selected(); if (!sel.length) return;
    LY.edit(() => { const last = S.doc.events.indexOf(sel[sel.length - 1]); const copies = sel.map((e) => Object.assign(A.clone(e), { id: A.newId() })); S.doc.events.splice(last + 1, 0, ...copies); S.sel = new Set(copies.map((c) => c.id)); S.cur = copies[0].id; }, 'insert');
  };
  G.del = () => {
    const sel = selected(); if (!sel.length) return;
    const nextLine = LY.lyricLines().find((e) => !S.sel.has(e.id) && e.start >= sel[0].start);
    LY.edit(() => { S.doc.events = S.doc.events.filter((e) => !S.sel.has(e.id)); S.sel = new Set(nextLine ? [nextLine.id] : []); S.cur = nextLine ? nextLine.id : null; }, 'delete');
  };
  G.join = () => {
    const sel = selected().filter(LY.isLyric).sort((a, b) => a.start - b.start);
    if (sel.length < 2) return LY.toast('請先用 Ctrl 或 Shift 選兩行以上', 'err');
    LY.edit(() => {
      const f = sel[0];
      const kara = sel.every((e) => A.hasKaraoke(e.text));
      if (kara) {
        let txt = '', t = f.start;
        for (const e of sel) { if (e.start > t) txt += '{\\k' + Math.round((e.start - t) / 10) + '}'; txt += e.text; t = e.end; }
        f.text = txt;
      } else f.text = sel.map((e) => e.text).join(' ');
      f.end = Math.max(...sel.map((e) => e.end));
      const drop = new Set(sel.slice(1).map((e) => e.id));
      S.doc.events = S.doc.events.filter((e) => !drop.has(e.id));
      S.sel = new Set([f.id]); S.cur = f.id;
    }, 'join');
  };
  G.splitAtCursor = () => {
    const e = LY.curEv(), ta = box.querySelector('.eb-text');
    if (!e || !ta) return;
    const p = ta.selectionStart;
    if (p <= 0 || p >= ta.value.length) return LY.toast('請先在文字框裡，把游標放在要拆開的位置', 'err');
    const a = ta.value.slice(0, p), b = ta.value.slice(p);
    let mid = e.start + Math.round((e.end - e.start) * A.strip(a).length / Math.max(1, A.strip(ta.value).length));
    if (A.hasKaraoke(a)) mid = e.start + A.syllables(a).reduce((s, x) => s + x.dur, 0);
    LY.edit(() => { const n = Object.assign(A.clone(e), { id: A.newId(), text: b, start: mid }); e.text = a; e.end = mid; S.doc.events.splice(S.doc.events.indexOf(e) + 1, 0, n); }, 'split');
  };
  G.swap = () => {
    const e = LY.curEv(); if (!e) return;
    const i = S.doc.events.indexOf(e), j = S.doc.events.findIndex((x, k) => k > i && LY.isLyric(x));
    if (j < 0) return;
    LY.edit(() => { const a = S.doc.events[i], b = S.doc.events[j]; const ta = a.text, st = a.style; a.text = b.text; a.style = b.style; b.text = ta; b.style = st; }, 'swap');
  };
  G.toggleComment = () => { const sel = selected(); const on = !sel.every((e) => e.comment); LY.edit(() => sel.forEach((e) => { e.comment = on; }), 'meta'); };
  G.selectAll = () => { S.sel = new Set(visible().map((e) => e.id)); markSel(); LY.emit('selection'); };
  G.selectOverlaps = () => {
    const ls = LY.lyricLines(); const ids = new Set();
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length && ls[j].start < ls[i].end; j++) if (ls[j].style === ls[i].style) { ids.add(ls[i].id); ids.add(ls[j].id); }
    S.sel = ids; markSel();
    LY.toast(ids.size ? '找到 ' + ids.size + ' 行時間重疊（同樣式）' : '沒有時間重疊的行', ids.size ? '' : 'ok');
  };
  // 剪貼簿：用 ASS 字幕行文字（可以貼到 Aegisub，也可以從 Aegisub 貼過來）
  G.copy = async () => {
    const sel = selected(); if (!sel.length) return;
    const txt = sel.map((e) => (e.comment ? 'Comment: ' : 'Dialogue: ') + [e.layer, A.fmtTime(e.start), A.fmtTime(e.end), e.style, e.actor, 0, 0, 0, e.effect, e.text].join(',')).join('\n');
    try { await navigator.clipboard.writeText(txt); } catch (err) { G._clip = txt; }
    G._clip = txt;
    LY.toast('已複製 ' + sel.length + ' 行', 'ok');
  };
  G.cut = async () => { await G.copy(); G.del(); };
  G.paste = async () => {
    let txt = '';
    try { txt = await navigator.clipboard.readText(); } catch (e) { txt = G._clip || ''; }
    if (!txt) txt = G._clip || '';
    if (!txt.trim()) return;
    let evs;
    if (/^(Dialogue|Comment):/m.test(txt)) evs = A.parse('[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n' + txt).events;
    else evs = A.fromText(txt, null, { start: LY.curEv() ? LY.curEv().end : 0, style: LY.curEv() ? LY.curEv().style : 'Default' }).events;
    const c = LY.curEv();
    LY.edit(() => { const i = c ? S.doc.events.indexOf(c) + 1 : S.doc.events.length; S.doc.events.splice(i, 0, ...evs); S.sel = new Set(evs.map((e) => e.id)); S.cur = evs[0].id; }, 'paste');
    LY.toast('已貼上 ' + evs.length + ' 行', 'ok');
  };
  G.findReplace = async () => {
    const f = h('input', { class: 'inp' }), r = h('input', { class: 'inp' });
    const re = h('input', { type: 'checkbox' }), onlySel = h('input', { type: 'checkbox', checked: S.sel.size > 1 });
    const res = await LY.dialog({ title: '尋找與取代', body: h('div', {}, h('label', { class: 'fld' }, '尋找', f), h('label', { class: 'fld' }, '取代成', r), h('label', { class: 'inline' }, re, '正規表示式'), ' ', h('label', { class: 'inline' }, onlySel, '只在選取的行')),
      buttons: [{ label: '取消', value: null }, { label: '找下一個', value: 'find' }, { label: '全部取代', primary: true, value: 'all' }] });
    if (!res || !f.value) return;
    const pat = re.checked ? new RegExp(f.value, 'g') : new RegExp(f.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    const pool = S.doc.events.filter((e) => !LY.isFx(e) && !LY.isTpl(e) && (!onlySel.checked || S.sel.has(e.id)));
    if (res === 'find') {
      const i = pool.findIndex((e) => e.id === S.cur);
      const hit = pool.slice(i + 1).concat(pool.slice(0, i + 1)).find((e) => pat.test(A.strip(e.text)));
      if (hit) LY.select(hit.id); else LY.toast('找不到「' + f.value + '」', 'err');
      return;
    }
    let n = 0;
    LY.edit(() => { for (const e of pool) { const t = e.text.replace(/(\{[^}]*\})|([^{]+)/g, (m, tg, tx) => (tg ? tg : tx.replace(pat, () => { n++; return r.value; }))); e.text = t; } }, 'replace');
    LY.toast('取代了 ' + n + ' 處', 'ok');
  };
  G.props = async () => {
    const w = h('input', { class: 'num', type: 'number', value: S.doc.info.PlayResX }), hh = h('input', { class: 'num', type: 'number', value: S.doc.info.PlayResY });
    const title = h('input', { class: 'inp', value: S.doc.info.Title || '' });
    const wrapSel = LY.selectEl(['0', '0：自動換行（上面比較長）'], ['1', '1：行尾換行'], ['2', '2：不自動換行（只有 \\N 才換）'], ['3', '3：自動換行（下面比較長）'], String(S.doc.info.WrapStyle || 0), () => 0);
    const scaleStyles = h('input', { type: 'checkbox', checked: true });
    const ok = await LY.dialog({ title: '字幕屬性', body: h('div', {}, h('label', { class: 'fld' }, '標題', title), h('div', { class: 'row' }, h('label', { class: 'fld' }, '解析度 寬 ', w), h('label', { class: 'fld' }, '高 ', hh)),
      h('p', { class: 'hint', style: { padding: 0 } }, '常用：1920×1080（橫式）、1280×720、1080×1920（直式短影音）'), h('label', { class: 'inline' }, scaleStyles, '同時等比例縮放樣式的字型大小與邊距'), h('label', { class: 'fld' }, '換行方式', wrapSel)),
      buttons: [{ label: '取消', value: false }, { label: '確定', primary: true, value: true }] });
    if (!ok) return;
    LY.edit(() => {
      const k = (+hh.value || 1080) / (+S.doc.info.PlayResY || 1080);
      if (scaleStyles.checked && k !== 1) for (const s of S.doc.styles) { s.Fontsize = Math.round(s.Fontsize * k); s.MarginV = Math.round(s.MarginV * k); s.MarginL = Math.round(s.MarginL * k); s.MarginR = Math.round(s.MarginR * k); s.Outline = Math.round(s.Outline * k * 10) / 10; s.Shadow = Math.round(s.Shadow * k * 10) / 10; }
      Object.assign(S.doc.info, { Title: title.value, PlayResX: +w.value || 1920, PlayResY: +hh.value || 1080, WrapStyle: +wrapSel.value });
    }, 'props');
  };

  // ------------------------------------------------------------ 事件
  let renderT = null;
  LY.on('doc', (what) => {
    if (what === 'text') return;           // 打字時只更新那一列
    if (what === 'drag') { const e = LY.curEv(); if (e) { const tr = tbody.querySelector('tr[data-id="' + e.id + '"]'); if (tr) { cell(tr, '開始').textContent = A.fmtTime(e.start); cell(tr, '結束').textContent = A.fmtTime(e.end); cell(tr, '長度').textContent = ((e.end - e.start) / 1000).toFixed(2); updateRow(e); } } return; }
    clearTimeout(renderT);
    renderT = setTimeout(() => { G.render(); if (document.activeElement.className !== 'eb-text' || what !== 'text-commit') buildBox(); scrollToCur(); }, 20);
  });
  LY.on('cur', () => { commitTyping(); markSel(); buildBox(); scrollToCur(); });
  LY.on('selection', markSel);
  let lastPlaying = '';
  LY.on('time', (t) => {
    const ids = rows.filter((e) => LY.isLyric(e) && t >= e.start && t < e.end).map((e) => e.id).join(',');
    if (ids === lastPlaying) return;
    lastPlaying = ids;
    for (const tr of tbody.children) tr.classList.toggle('playing', ids.includes(tr.dataset.id || '\u0000'));
  });
})();
