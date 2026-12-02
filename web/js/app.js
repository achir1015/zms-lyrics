/* 主程式：啟動、登入、歌曲清單、編輯畫面的共用狀態（目前的歌、字幕、選取、復原、自動儲存）、選單、快捷鍵。 */
(function () {
  const LY = window.LY;
  const { $, $$, h } = LY;
  const A = LY.ASS;
  const S = (LY.S = { state: null, user: null, pref: {}, proj: null, doc: null, cur: null, sel: new Set(), undo: [], redo: [], dirty: false, hideFx: true });

  // ================================================================ 啟動
  LY.boot = async function () {
    if (!LY.key && !LY.LOCAL) { $('#splash-msg').textContent = '請從程式開啟（缺少連線金鑰）'; return; }
    for (let i = 0; i < 240; i++) {
      try {
        const st = await LY.get('state');
        S.state = st;
        $('#credit').textContent = st.credit + '　版本 ' + st.version;
        if (st.error) { $('#splash-msg').textContent = st.error; return; }
        if (st.ready) break;
      } catch (e) { $('#splash-msg').textContent = e.message; }
      await new Promise((r) => setTimeout(r, 500));
    }
    if (S.state.user) { S.user = S.state.user; await afterLogin(); return LY.gotoHome(); }
    LY.showLogin();
  };
  async function afterLogin() {
    try { S.pref = await LY.get('pref'); } catch (e) { S.pref = {}; }
    S.hideFx = S.pref.hideFx !== false;
    await LY.loadCustomFx();
    LY.emit('login');
  }
  LY.loadCustomFx = async function () {
    try {
      const rows = LY.can('FX', 1) ? await LY.get('effects') : [];
      LY.FX.custom = rows.map((r) => Object.assign({ id: r.id, name: r.name, base: r.base, params: r.params || {}, mine: r.mine, owner_name: r.owner_name },
        r.base === 'lua' ? safeJson(r.template) : { template: r.template || '' }));
    } catch (e) { LY.FX.custom = []; }
    LY.emit('customfx');
  };
  const safeJson = (s) => { try { return JSON.parse(s); } catch (e) { return {}; } };
  LY.savePref = (p) => { Object.assign(S.pref, p); LY.api('pref', p).catch(() => 0); };
  function fitZoom() {
    // 手機（窄螢幕）：不縮放，改用直式排版（預覽在上、面板與字幕往下捲）
    const narrow = window.innerWidth < 820;
    document.documentElement.classList.toggle('narrow', narrow);
    const z = narrow ? 1 : Math.min(1, window.innerWidth / 1360, window.innerHeight / 800);
    document.documentElement.style.zoom = z < 0.98 ? Math.max(0.62, z).toFixed(3) : '';
    LY.emit('resize');
  }
  window.addEventListener('resize', fitZoom);
  fitZoom();
  LY.screen = (id) => { $$('.screen').forEach((s) => s.classList.toggle('show', s.id === id)); LY.emit('screen', id); };
  LY.onLoggedOut = () => { LY.setSession(''); S.user = null; LY.showLogin(); };
  LY.can = (f, lvl) => !!S.user && (S.user.is_admin || (S.user.perms[f] || 0) >= (lvl || 1));

  // ================================================================ 登入
  LY.showLogin = async function () {
    LY.screen('login');
    const f = $('#login-form');
    f.innerHTML = '';
    const first = !S.state.has_users;
    $('#login-sub').textContent = first ? '第一次使用：請建立系統管理員帳號' : '請登入';
    const uid = h('input', { class: 'inp', id: 'lg-uid', autocomplete: 'username' });
    const name = h('input', { class: 'inp', id: 'lg-name' });
    const pw = h('input', { class: 'inp', type: 'password', id: 'lg-pw', autocomplete: first ? 'new-password' : 'current-password' });
    const pw2 = h('input', { class: 'inp', type: 'password', id: 'lg-pw2' });
    const go = async () => {
      try {
        let r;
        if (first) {
          if (pw.value !== pw2.value) throw new Error('兩次輸入的密碼不一樣');
          r = await LY.api('setup', { uid: uid.value.trim(), name: name.value.trim() || uid.value.trim(), pw: pw.value });
        } else r = await LY.api('login', { uid: uid.value.trim(), pw: pw.value });
        LY.setSession(r.session);
        S.state = await LY.get('state');
        S.user = S.state.user;
        await afterLogin();
        LY.gotoHome(true);
      } catch (e) { LY.err(e); }
    };
    [uid, name, pw, pw2].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }));
    f.append(h('label', { class: 'fld' }, '帳號', uid));
    if (first) f.append(h('label', { class: 'fld' }, '姓名', name));
    f.append(h('label', { class: 'fld' }, '密碼' + (first ? '（至少 6 個字）' : ''), pw));
    if (first) f.append(h('label', { class: 'fld' }, '再輸入一次密碼', pw2));
    f.append(h('button', { class: 'btn primary', id: 'lg-go', onclick: go }, first ? '建立並開始使用' : '登入'));
    try { const lu = await LY.get('last_user'); if (lu.uid && !first) { uid.value = lu.uid; pw.focus(); } else uid.focus(); } catch (e) { uid.focus(); }
  };

  // ================================================================ 使用者選單
  function userMenu(btn) {
    const items = [['🔊 語音動態教學', () => LY.Guide.menu()]];
    if (!LY.LOCAL) items.push(['🔑 變更密碼', changePw]);
    if (LY.can('SYS', 1) && !LY.LOCAL) items.push(null, ['👥 使用者與權限', () => LY.Admin.users()], ['🏢 公司設定', () => LY.Admin.company()], ['📜 操作紀錄', () => LY.Admin.audit()], ['🤖 AI 助理（MCP）設定', () => LY.MCP.configDialog()]);
    if (LY.can('SYS', 2) && !LY.LOCAL) items.push(['💾 備份與還原', () => LY.Admin.backup()]);
    items.push(null, ['⬆ 檢查更新', () => LY.Admin.update()]);
    if (!LY.LOCAL) items.push(['🖥 建立桌面捷徑', () => LY.Admin.shortcut()]);
    items.push(['ℹ 關於', () => LY.Admin.about()]);
    if (!LY.LOCAL) items.push(null, ['🚪 登出', logout]);
    LY.menu(btn, items);
  }
  // LY.menu(錨點, [[文字, 動作, 快捷鍵?, 停用?] | null | '標題']) → 下拉選單
  LY.menu = function (anchor, items, opt) {
    $$('.menu').forEach((m) => m.remove());
    const m = h('div', { class: 'menu' }, items.map((it) => !it ? h('hr') : typeof it === 'string' ? h('div', { class: 'sub-h' }, it)
      : h('button', { disabled: !!it[3], onclick: () => { m.remove(); anchor.classList && anchor.classList.remove('open'); it[1](); } }, h('span', {}, it[0]), it[2] ? h('span', { class: 'k' }, it[2]) : null)));
    document.body.append(m);
    const r = anchor.getBoundingClientRect ? LY.rect(anchor) : anchor;
    m.style.top = Math.min(r.bottom + 2, window.innerHeight / LY.Z() - m.offsetHeight - 6) + 'px';
    m.style.left = Math.max(4, Math.min(window.innerWidth / LY.Z() - m.offsetWidth - 8, r.left)) + 'px';
    setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); anchor.classList && anchor.classList.remove('open'); document.removeEventListener('mousedown', off); } }), 0);
    return m;
  };
  async function changePw() {
    const o = h('input', { class: 'inp', type: 'password' }), n = h('input', { class: 'inp', type: 'password' }), n2 = h('input', { class: 'inp', type: 'password' });
    await LY.dialog({ title: '變更密碼', body: h('div', {}, h('label', { class: 'fld' }, '舊密碼', o), h('label', { class: 'fld' }, '新密碼（至少 6 個字）', n), h('label', { class: 'fld' }, '再輸入一次', n2)),
      buttons: [{ label: '取消', value: null }, { label: '變更', primary: true, onClick: async () => { if (n.value !== n2.value) throw new Error('兩次新密碼不一樣'); await LY.api('password', { old: o.value, new: n.value }); LY.toast('密碼已變更', 'ok'); } }] });
  }
  async function logout() {
    if (S.proj) await LY.saveNow();
    await LY.api('logout').catch(() => 0);
    LY.setSession(''); S.user = null; S.proj = null; S.doc = null;
    S.state = await LY.get('state');
    LY.showLogin();
  }
  $('#home-user').addEventListener('click', (e) => userMenu(e.currentTarget));
  $('#ed-user').addEventListener('click', (e) => userMenu(e.currentTarget));
  $('#home-guide').addEventListener('click', () => LY.Guide.menu());
  $('#btn-guide').addEventListener('click', () => LY.Guide.menu());
  $('#home-mcp').addEventListener('click', () => LY.MCP.configDialog());

  // ================================================================ 歌曲清單
  LY.gotoHome = async function (fromLogin) {
    if (S.proj) { await LY.saveNow(); LY.emit('close'); S.proj = null; S.doc = null; }
    LY.screen('home');
    $$('.uname').forEach((e) => (e.textContent = S.user.name));
    $('#btn-new').disabled = !LY.can('SONG', 2);
    $('#btn-sample').disabled = !LY.can('SONG', 2);
    $('#btn-import-sub').disabled = !LY.can('SONG', 2);
    $('#home-mcp').style.display = LY.LOCAL ? 'none' : '';
    const grid = $('#song-grid');
    grid.innerHTML = '';
    let rows = [];
    try { rows = await LY.get('projects'); } catch (e) { LY.err(e); }
    if (!rows.length) grid.append(h('div', { class: 'empty' }, LY.can('SONG', 2) ? ['還沒有歌曲。按右上角「＋ 新增歌曲」載入 MP3 或 MP4，接著用語音轉字幕、套用卡拉OK特效！', h('br'), h('br'),
      h('button', { class: 'btn big', onclick: () => LY.makeSample() }, '🎵 先建立一首示範歌曲看看')] : '目前沒有可以開啟的歌曲。'));
    for (const p of rows) {
      const acts = h('div', { class: 'acts' });
      acts.append(h('button', { class: 'mini', onclick: (e) => { e.stopPropagation(); LY.openSong(p.id); } }, '✎ 開啟'));
      if (p.mine && LY.can('SONG', 2)) {
        acts.append(h('button', { class: 'mini', title: '更多', onclick: (e) => { e.stopPropagation(); LY.menu(e.currentTarget, [
          ['✏ 改名', async () => { const n = await LY.prompt('歌曲改名', p.name, '歌名'); if (n) { await LY.api('project_meta', { id: p.id, name: n }).catch(LY.err); LY.gotoHome(); } }],
          ['⧉ 複製一份', async () => { await LY.api('project_copy', { id: p.id }).catch(LY.err); LY.gotoHome(); }],
          [p.shared ? '🔒 取消分享' : '👥 分享給同事', async () => { await LY.api('project_meta', { id: p.id, shared: !p.shared }).catch(LY.err); LY.gotoHome(); }],
          null,
          ['🗑 刪除', async () => { if (await LY.confirm('確定要刪除歌曲「' + p.name + '」與它的字幕嗎？', '刪除', true)) { await LY.api('project_delete', { id: p.id }).catch(LY.err); LY.gotoHome(); } }]]); } }, '⋯'));
      }
      const first = (p.name || '').slice(0, 6);
      grid.append(h('div', { class: 'scard', onclick: () => LY.openSong(p.id) },
        h('div', { class: 'cover' }, p.media_kind === 'video' ? '🎬' : '🎵', h('div', { class: 'kline' }, h('i', {}, first.slice(0, 3)), first.slice(3))),
        h('div', { class: 'info' }, h('div', { class: 'name' }, p.name), h('div', { class: 'meta' }, p.artist ? h('span', {}, '🎤 ' + p.artist) : null,
          h('span', {}, A.fmtShort(p.duration * 1000).slice(0, 5)), h('span', {}, p.lines + ' 句'), h('span', {}, p.updated_at),
          p.shared ? h('span', { class: 'badge' }, '已分享') : null, !p.mine ? h('span', { class: 'badge' }, p.owner_name || p.owner) : null)),
        acts));
    }
    if (fromLogin) LY.Guide.autoStart();
  };
  $('#btn-new').addEventListener('click', () => LY.newSong());
  $('#btn-sample').addEventListener('click', () => LY.makeSample());
  $('#btn-import-sub').addEventListener('click', () => LY.openSubFile(true));

  // ---------------------------------------------------------------- 選檔（電腦版用系統視窗，網頁版用 <input type=file>）
  LY.pickFiles = async function (kind, multiple) {
    await LY.nativeReady;
    if (LY.native && !LY.LOCAL) {
      const paths = await LY.native.pick_files(kind, !!multiple);
      return paths.map((p) => ({ path: p, name: p.split(/[\\/]/).pop() }));
    }
    return new Promise((res) => {
      const inp = $('#file-input');
      inp.value = '';
      inp.multiple = !!multiple;
      inp.accept = { song: 'audio/*,video/*,.mp3,.mp4,.m4a,.wav,.mkv,.mov', image: 'image/*', sub: '.ass,.ssa,.srt,.lrc,.txt,.vtt' }[kind] || '';
      inp.onchange = () => res(Array.from(inp.files).map((f) => ({ file: f, name: f.name })));
      inp.click();
    });
  };
  // 把選到的檔案放進素材庫
  LY.importMedia = async function (f, kind) {
    if (f.path) {
      const r = await LY.api('import_paths', { paths: [f.path], kind: kind || '' });
      if (r.errors.length) throw new Error(r.errors.join('\n'));
      return r.items[0];
    }
    return LY.upload(f.file, kind || '');
  };
  LY.readTextFile = async function (f) {
    if (f.path) return (await LY.api('read_text', { path: f.path })).text;
    const buf = await f.file.arrayBuffer();
    for (const enc of ['utf-8', 'big5', 'gb18030']) {
      try { return new TextDecoder(enc, { fatal: true }).decode(buf).replace(/^﻿/, ''); } catch (e) { /* 換下一種 */ }
    }
    return new TextDecoder().decode(buf);
  };
  // 載入歌曲 → 建立專案（或替換目前專案的音樂）
  LY.newSong = async function (replace) {
    const fs = await LY.pickFiles('song');
    if (!fs.length) return;
    const b = LY.busy('匯入歌曲…（影片會先取出聲音給波形與語音辨識用）');
    try {
      const m = await LY.importMedia(fs[0]);
      if (m.kind !== 'audio' && m.kind !== 'video') throw new Error('請選擇聲音或影片檔');
      let audio = m;
      if (m.kind === 'video') { b.set('從影片取出聲音…'); audio = await LY.api('audio_of', { id: m.id }); }
      const name = fs[0].name.replace(/\.[^.]+$/, '');
      if (replace && S.proj) {
        S.proj.media = m.id; S.proj.audio = audio.id; S.proj.duration = m.dur || audio.dur;
        await LY.api('project_save', { id: S.proj.id, media: m.id, audio: audio.id, duration: S.proj.duration });
        b.close();
        return LY.openSong(S.proj.id);
      }
      const doc = A.newDoc({ title: name, w: m.kind === 'video' && m.w ? m.w : 1920, h: m.kind === 'video' && m.h ? m.h : 1080 });
      if (doc.info.PlayResY !== 1080) { const k = doc.info.PlayResY / 1080; Object.assign(doc.styles[0], { Fontsize: Math.round(72 * k), MarginV: Math.round(70 * k), MarginL: Math.round(60 * k), MarginR: Math.round(60 * k), Outline: Math.max(2, Math.round(4 * k)) }); }
      const r = await LY.api('project_save', { name, media: m.id, audio: audio.id, duration: m.dur || audio.dur || 0, data: doc });
      b.close();
      await LY.openSong(r.id);
      if (LY.Lyrics) LY.Lyrics.afterNewSong();
    } catch (e) { b.close(); LY.err(e); }
  };
  // 開啟字幕檔：在首頁＝建立新歌曲；在編輯畫面＝取代或合併到目前字幕
  LY.openSubFile = async function (asNew) {
    const fs = await LY.pickFiles('sub');
    if (!fs.length) return;
    try {
      const text = await LY.readTextFile(fs[0]);
      const doc = A.load(text, fs[0].name);
      if (!doc.events.length && !doc.styles.length) throw new Error('檔案裡沒有字幕');
      if (asNew || !S.proj) {
        const r = await LY.api('project_save', { name: fs[0].name.replace(/\.[^.]+$/, ''), data: doc, duration: Math.max(0, ...doc.events.map((e) => e.end)) / 1000 });
        await LY.openSong(r.id);
        LY.toast('已開啟字幕檔，請再用「檔案 → 載入歌曲」放入音樂', 'ok');
        return;
      }
      const how = await LY.dialog({ title: '開啟字幕檔', body: h('p', {}, '「' + fs[0].name + '」有 ' + doc.events.length + ' 行。要取代目前的字幕，還是加在後面？'),
        buttons: [{ label: '取消', value: null }, { label: '加在後面', value: 'append' }, { label: '取代目前字幕', primary: true, value: 'replace' }] });
      if (!how) return;
      LY.edit(() => {
        if (how === 'replace') { S.doc.events = doc.events; S.doc.styles = doc.styles; Object.assign(S.doc.info, { PlayResX: doc.info.PlayResX, PlayResY: doc.info.PlayResY }); }
        else { S.doc.events = S.doc.events.concat(doc.events); for (const st of doc.styles) if (!S.doc.styles.find((x) => x.Name === st.Name)) S.doc.styles.push(st); }
      }, 'import');
      LY.toast('已匯入 ' + doc.events.length + ' 行', 'ok');
    } catch (e) { LY.err(e); }
  };

  // ================================================================ 編輯
  LY.openSong = async function (id) {
    let p;
    try { p = await LY.get('project', { id }); } catch (e) { return LY.err(e); }
    let doc = p.data && p.data.events ? p.data : A.newDoc({ title: p.name });
    doc = Object.assign(A.newDoc(), doc);
    // 其他程式（例如 Suno歌詞產生器）免登入匯入時，字幕先存成「待讀入」：第一次打開才用這裡的字幕引擎讀進來並存檔
    const pending = p.data && !p.data.events && (p.data.pendingAss || p.data.pendingLyrics);
    if (pending && p.data.pendingAss) {
      const d = A.parse(p.data.pendingAss);
      doc.events = d.events; doc.styles = d.styles;
      Object.assign(doc.info, { PlayResX: d.info.PlayResX || doc.info.PlayResX, PlayResY: d.info.PlayResY || doc.info.PlayResY });
    } else if (pending) {
      const lines = String(p.data.pendingLyrics).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      const total = (p.duration || 0) * 1000 || lines.length * 4000, per = total / Math.max(1, lines.length);
      const style = (doc.styles[0] && doc.styles[0].Name) || 'Default';
      doc.events = lines.map((t, i) => { const e = A.newEvent({ start: Math.round(i * per), end: Math.round((i + 0.92) * per), style, text: t }); LY.Kara.autoSplit(e, 'char'); return e; });
    }
    doc.events.forEach((e) => { if (!e.id) e.id = A.newId(); });
    // 修復舊版的錯誤：新歌只有片頭時，貼上／語音轉字幕／打拍子產生的歌詞被放進「片頭歌名」樣式
    const TS = ['片頭歌名', '片頭作詞'];
    const wrong = doc.events.filter((e) => e.effect !== 'title' && TS.includes(e.style));
    if (wrong.length) {
      if (!doc.styles.some((s) => s.Name === 'Default')) doc.styles.unshift(A.defaultStyle('Default'));
      const to = LY.FX ? LY.FX.mainStyle(doc) : 'Default';
      wrong.forEach((e) => { e.style = to; });
    }
    S.proj = p; S.doc = doc; S.undo = []; S.redo = []; S.dirty = false; S.sel = new Set();
    const first = doc.events.find(LY.isLyric) || doc.events.find((e) => !e.comment && e.effect !== 'fx' && e.effect !== 'title') || doc.events[0];
    S.cur = first ? first.id : null;
    if (S.cur) S.sel.add(S.cur);
    LY.screen('editor');
    $$('.uname').forEach((e) => (e.textContent = S.user.name));
    $('#song-name').value = p.name; $('#song-name').readOnly = !p.editable;
    $('#song-artist').value = p.artist || ''; $('#song-artist').readOnly = !p.editable;
    setSaveState(p.editable ? '' : '（唯讀：別人分享的歌曲）');
    LY.emit('open', p);
    LY.emit('doc', 'open');
    if (wrong.length && !pending && p.editable) {
      await LY.api('project_save', { id: p.id, data: doc }).catch(LY.err);
      LY.toast('已把 ' + (wrong.filter(LY.isLyric).length || wrong.length) + ' 行誤設成「片頭」樣式的歌詞改回「' + wrong[0].style + '」。如果之前套過特效，請到「✨ 特效」按「重新套用」。', 'ok');
    }
    if (pending && p.editable) {
      await LY.api('project_save', { id: p.id, data: doc }).catch(LY.err);
      LY.toast(p.data.pendingAss ? '已讀入送來的卡拉OK字幕（' + doc.events.length + ' 句）' : '已放入送來的歌詞（時間先平均分配，可用「語音轉字幕」對時）', 'ok');
    }
  };
  $('#btn-back').addEventListener('click', () => LY.gotoHome());
  $('#song-name').addEventListener('change', async (e) => { if (!S.proj) return; S.proj.name = e.target.value.trim() || '未命名歌曲'; await LY.api('project_save', { id: S.proj.id, name: S.proj.name }).catch(LY.err); });
  $('#song-artist').addEventListener('change', async (e) => { if (!S.proj) return; S.proj.artist = e.target.value.trim(); await LY.api('project_save', { id: S.proj.id, artist: S.proj.artist }).catch(LY.err); });

  // ---------------------------------------------------------------- 目前的行、選取
  LY.ev = (id) => (S.doc ? S.doc.events.find((e) => e.id === id) : null);
  LY.curEv = () => LY.ev(S.cur);
  LY.isFx = (e) => e.effect === 'fx' && !e.comment;
  LY.isTpl = (e) => e.comment && /^(template|code)\b/.test(e.effect);
  LY.isLyric = (e) => (!e.comment || e.effect === 'karaoke') && (!e.effect || e.effect === 'karaoke');
  LY.lyricLines = () => (S.doc ? S.doc.events.filter(LY.isLyric).sort((a, b) => a.start - b.start) : []);
  LY.select = function (id, mode) {
    if (!id) return;
    if (mode === 'toggle') { if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); }
    else if (mode === 'add') S.sel.add(id);
    else S.sel = new Set([id]);
    S.cur = id;
    LY.emit('cur', id);
  };
  LY.step = function (dir) {
    const ls = LY.lyricLines();
    const i = ls.findIndex((e) => e.id === S.cur);
    const n = ls[Math.max(0, Math.min(ls.length - 1, (i < 0 ? 0 : i + dir)))];
    if (n) LY.select(n.id);
    return n;
  };

  // ---------------------------------------------------------------- 修改、復原、自動儲存
  LY.edit = function (fn, what) {
    if (!S.proj || !S.proj.editable) { if (S.proj) LY.toast('這首歌是唯讀的', 'err'); return false; }
    S.undo.push(JSON.stringify(S.doc));
    if (S.undo.length > 80) S.undo.shift();
    S.redo = [];
    fn();
    LY.changed(what || 'edit');
    return true;
  };
  LY.setDoc = function (doc, what) { return LY.edit(() => { S.doc = doc; if (!LY.ev(S.cur)) { const f = LY.lyricLines()[0]; S.cur = f ? f.id : null; } }, what || 'doc'); };
  LY.changed = function (what) {
    if (!S.proj) return;
    S.dirty = true;
    setSaveState('尚未儲存…');
    clearTimeout(LY._saveT);
    LY._saveT = setTimeout(() => LY.saveNow(), 1500);
    LY.emit('doc', what);
  };
  function undoRedo(from, to) {
    if (!S.proj || !from.length) return;
    to.push(JSON.stringify(S.doc));
    S.doc = JSON.parse(from.pop());
    if (!LY.ev(S.cur)) { const f = LY.lyricLines()[0]; S.cur = f ? f.id : null; }
    LY.changed('undo');
  }
  LY.undo = () => undoRedo(S.undo, S.redo);
  LY.redo = () => undoRedo(S.redo, S.undo);
  $('#btn-undo').addEventListener('click', LY.undo);
  $('#btn-redo').addEventListener('click', LY.redo);
  function setSaveState(t) { $('#save-state').textContent = t; }
  LY.saveNow = async function () {
    clearTimeout(LY._saveT);
    if (!S.proj || !S.dirty || !S.proj.editable) return;
    S.dirty = false;
    try {
      await LY.api('project_save', { id: S.proj.id, data: S.doc });
      setSaveState('已自動儲存 ' + new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) { S.dirty = true; setSaveState('儲存失敗'); LY.err(e); }
  };
  window.addEventListener('beforeunload', () => { if (S.dirty) LY.saveNow(); });

  // ---------------------------------------------------------------- 函數指令（特效與工具）
  LY.runCommand = async function (cmd, opt) {
    opt = opt || {};
    if (!S.doc) throw new Error('請先開啟一首歌');
    const b = opt.quiet ? null : LY.busy('執行「' + cmd + '」…');
    try {
      const ctx = { selected: opt.selectedOnly ? new Set(S.sel) : null, style: opt.style };
      const r = await LY.FX.run(S.doc, cmd, ctx);
      LY.setDoc(r.doc, 'fx');
      if (!opt.quiet) LY.toast(r.msg || '完成', 'ok');
      LY.emit('fxapplied', r);
      return r;
    } finally { if (b) b.close(); }
  };
  const cmdInput = $('#cmd-input');
  async function runCmdBox() {
    const v = cmdInput.value.trim();
    if (!v) return;
    try { await LY.runCommand(v); LY.savePref({ lastCmd: v }); } catch (e) { LY.err(e); }
  }
  $('#cmd-run').addEventListener('click', runCmdBox);
  cmdInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runCmdBox(); } });
  LY.fillCmdList = function () {
    const dl = $('#cmd-list');
    dl.innerHTML = '';
    for (const f of LY.FX.LIST) dl.append(h('option', { value: f.name + '()' }, f.cat + '：' + f.desc));
    for (const c of LY.FX.custom) dl.append(h('option', { value: c.name + '()' }, '我的特效'));
    for (const t of LY.FX.toolList()) dl.append(h('option', { value: t.名稱 + '()' }, '工具：' + t.說明));
  };
  LY.on('customfx', LY.fillCmdList);

  // ================================================================ 選單列（對照 Aegisub 3.5.1 的選單，全部繁體中文）
  const MENUS = [
    ['檔案', () => [
      ['🎵 新增歌曲（MP3／MP4）…', () => LY.newSong()],
      ['🔁 替換這首歌的音樂…', () => LY.newSong(true), '', !LY.can('SONG', 2)],
      ['📄 開啟字幕檔（ASS／SRT／LRC／TXT）…', () => LY.openSubFile(false)],
      ['📝 貼上歌詞…', () => LY.Lyrics.pasteDialog()],
      null,
      ['💾 立即儲存', () => LY.saveNow(), 'Ctrl+S'],
      ['📤 輸出字幕檔…', () => LY.Export.fileDialog(), 'Ctrl+E'],
      ['🎬 輸出 KTV 影片（MP4）…', () => LY.Export.videoDialog(), '', !LY.can('OUT', 2)],
      ['🗂 輸出紀錄', () => LY.Export.history()],
      null,
      ['◀ 回到歌曲清單', () => LY.gotoHome()],
    ]],
    ['編輯', () => [
      ['↶ 復原', LY.undo, 'Ctrl+Z', !S.undo.length], ['↷ 重做', LY.redo, 'Ctrl+Y', !S.redo.length], null,
      ['✂ 剪下字幕行', () => LY.Grid.cut(), 'Ctrl+X'], ['⧉ 複製字幕行', () => LY.Grid.copy(), 'Ctrl+C'], ['📋 貼上字幕行', () => LY.Grid.paste(), 'Ctrl+V'], null,
      ['🔍 尋找與取代…', () => LY.Grid.findReplace(), 'Ctrl+H'], ['☑ 全選', () => LY.Grid.selectAll(), 'Ctrl+A'],
    ]],
    ['字幕', () => [
      ['＋ 在前面插入一行', () => LY.Grid.insert(-1)], ['＋ 在後面插入一行', () => LY.Grid.insert(1)], ['＋ 在播放位置插入一行', () => LY.Grid.insertAtPlayhead(), 'Ins'],
      ['⧉ 複製這一行', () => LY.Grid.duplicate(), 'Ctrl+D'], ['🗑 刪除選取的行', () => LY.Grid.del(), 'Del'], null,
      ['⤵ 合併選取的行', () => LY.Grid.join()], ['✂ 在游標處拆成兩行', () => LY.Grid.splitAtCursor()], ['⇅ 與下一行交換', () => LY.Grid.swap()], null,
      ['🅰 樣式管理員…', () => LY.Side.tab('style')], ['📐 字幕屬性（解析度）…', () => LY.Grid.props()],
      ['🌐 雙語字幕…', () => LY.Side.toolDialog('雙語字幕')], ['🎤 KTV 雙行交錯', () => LY.runCommand('KTV雙行()').catch(LY.err)], null,
      ['🎬 歌名片頭（前 5 秒顯示歌名、作詞）…', () => LY.TitleCard.dialog()],
    ]],
    ['時間', () => [
      ['⏱ 時間平移…', () => LY.Side.toolDialog('時間平移')], ['⇤ 開始時間＝播放位置', () => LY.Wave.setStartAtPlayhead(), '['], ['⇥ 結束時間＝播放位置', () => LY.Wave.setEndAtPlayhead(), ']'], null,
      ['🎯 依波形細調時間（AI）…', () => LY.Wave.tuneDialog()], ['⟷ 自動前導（卡拉OK）', () => LY.runCommand('自動前導()', { selectedOnly: S.sel.size > 1 }).catch(LY.err)],
      ['⛓ 連接相鄰（補齊空隙）', () => LY.runCommand('連接相鄰()').catch(LY.err)], ['⏩ 延長顯示 0.3 秒', () => LY.runCommand('延長顯示(毫秒=300)').catch(LY.err)],
      ['✂ 拆字（一字一音節）', () => LY.runCommand('拆字()', { selectedOnly: S.sel.size > 1 }).catch(LY.err)],
    ]],
    ['預覽', () => [
      ['🖼 預覽背景（純色／圖片／風景照片）…', () => LY.Preview.bgDialog()], ['🏞 段落風景照片（依段落換台灣風景）…', () => LY.Slides.dialog()], ['⛶ 全螢幕預覽', () => LY.Preview.fullscreen()], null,
      ['▶ 播放／暫停', () => LY.Preview.toggle(), '空白鍵'], ['⟲ 播放目前這一句', () => LY.Preview.playLine(), 'R'],
    ]],
    ['音訊', () => [
      ['🎙 語音轉字幕（本機 AI）…', () => LY.Lyrics.asrDialog()], ['📝 貼上歌詞並自動對時…', () => LY.Lyrics.pasteDialog(true)], null,
      ['〰 波形／頻譜切換', () => LY.Wave.toggleSpectrum()], ['🎯 依波形細調時間…', () => LY.Wave.tuneDialog()], null,
      ['🎤 AI 分離人聲（純人聲音軌）…', () => LY.Vocal.dialog()], ['🎯 句尾對齊人聲（動畫在人聲停時完成）…', () => LY.Vocal.alignDialog()],
      ['👂 聽句尾前 0.5 秒', () => LY.Wave.playTail(), 'D'], ['👂 聽句尾後 0.5 秒', () => LY.Wave.playAfter(), 'W'],
    ]],
    ['自動化', () => [
      '卡拉OK特效（函數名稱啟動）',
      ['✨ 特效函數庫', () => LY.Side.tab('fx')], ['▶ 套用卡拉OK模板', () => LY.runCommand('套用卡拉OK模板()').catch(LY.err)], ['🧹 清除特效', () => LY.runCommand('清除特效()').catch(LY.err)], null,
      ['📥 匯入特效範本檔（.ass）…', () => LY.Side.importTemplate()], ['⭐ 我的特效與範本', () => LY.Side.tab('fx', '我的特效')], null,
      '巨集（Aegisub 內建自動化）',
      ['自動卡拉OK前導', () => LY.runCommand('自動前導()', { selectedOnly: S.sel.size > 1 }).catch(LY.err)], ['清除標籤', () => LY.runCommand('清除標籤()', { selectedOnly: S.sel.size > 1 }).catch(LY.err)],
      ['清理標籤', () => LY.runCommand('清理標籤()', { selectedOnly: S.sel.size > 1 }).catch(LY.err)], ['選取重疊的行', () => LY.Grid.selectOverlaps()], null,
      ['ƒ 函數一覽與說明', () => LY.Side.functionHelp()], ['📘 進階：卡拉OK模板說明', () => LY.Side.templateHelp()],
    ]],
    ['檢視', () => [
      [(S.hideFx ? '☐' : '☑') + ' 顯示特效產生的行（fx）', () => { S.hideFx = !S.hideFx; LY.savePref({ hideFx: S.hideFx }); LY.emit('doc', 'view'); }],
      ['〰 顯示頻譜', () => LY.Wave.toggleSpectrum()],
    ]],
    ['說明', () => [
      ['🔊 語音動態教學', () => LY.Guide.menu(), 'F1'], ['ƒ 函數一覽', () => LY.Side.functionHelp()], ['📗 Aegisub 功能對照', () => LY.Side.aegisubMap()], null,
      ['🤖 AI 助理（MCP）設定', () => LY.MCP.configDialog(), '', LY.LOCAL || !LY.can('SYS', 1)], ['⬆ 檢查更新', () => LY.Admin.update()], ['ℹ 關於', () => LY.Admin.about()],
    ]],
  ];
  const mb = $('#menubar');
  for (const [name, items] of MENUS) {
    const b = h('button', { 'data-menu': name, onclick: (e) => { b.classList.add('open'); LY.menu(e.currentTarget, items()); } }, name);
    mb.append(b);
  }

  // ---------------------------------------------------------------- 快捷鍵
  document.addEventListener('keydown', (e) => {
    if (!$('#editor').classList.contains('show') || document.querySelector('.dlg-wrap') || document.querySelector('.guide-bubble')) return;
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 's') { e.preventDefault(); LY.saveNow(); return; }
    if (e.ctrlKey && k === 'e') { e.preventDefault(); LY.Export.fileDialog(); return; }
    if (e.key === 'F1') { e.preventDefault(); LY.Guide.menu(); return; }
    if (typing) return;
    if (e.ctrlKey && k === 'z') { e.preventDefault(); LY.undo(); }
    else if (e.ctrlKey && k === 'y') { e.preventDefault(); LY.redo(); }
    else if (e.ctrlKey && k === 'c') { e.preventDefault(); LY.Grid.copy(); }
    else if (e.ctrlKey && k === 'x') { e.preventDefault(); LY.Grid.cut(); }
    else if (e.ctrlKey && k === 'v') { e.preventDefault(); LY.Grid.paste(); }
    else if (e.ctrlKey && k === 'a') { e.preventDefault(); LY.Grid.selectAll(); }
    else if (e.ctrlKey && k === 'd') { e.preventDefault(); LY.Grid.duplicate(); }
    else if (e.ctrlKey && k === 'h') { e.preventDefault(); LY.Grid.findReplace(); }
    else if (e.key === ' ') { e.preventDefault(); LY.Preview.toggle(); }
    else if (k === 'r') { e.preventDefault(); LY.Preview.playLine(); }
    else if (k === 'd' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); LY.Wave.playTail(); }
    else if (k === 'w' && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); LY.Wave.playAfter(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); LY.step(-1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); LY.step(1); }
    else if (e.key === 'Delete') { e.preventDefault(); LY.Grid.del(); }
    else if (e.key === 'Insert') { e.preventDefault(); LY.Grid.insertAtPlayhead(); }
    else if (e.key === '[') { e.preventDefault(); LY.Wave.setStartAtPlayhead(); }
    else if (e.key === ']') { e.preventDefault(); LY.Wave.setEndAtPlayhead(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); LY.Preview.seekBy(-2); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); LY.Preview.seekBy(2); }
  });

  // ================================================================ 示範歌曲：〈小星星〉（公版旋律，程式自己合成的鋼琴聲＋卡拉OK字幕）
  LY.makeSample = async function () {
    const b = LY.busy('合成示範歌曲…');
    try {
      const beat = 0.5, intro = 2;
      const N = { C: 261.63, D: 293.66, E: 329.63, F: 349.23, G: 392.0, A: 440.0 };
      const lines = [['一閃一閃亮晶晶', 'CCGGAAG'], ['滿天都是小星星', 'FFEEDDC'], ['掛在天上放光明', 'GGFFEED'], ['好像許多小眼睛', 'GGFFEED'], ['一閃一閃亮晶晶', 'CCGGAAG'], ['滿天都是小星星', 'FFEEDDC']];
      const notes = [];
      let t = intro;
      for (const [, mel] of lines) { [...mel].forEach((n, i) => { const d = i === 6 ? beat * 2 : beat; notes.push([t, d, N[n]]); t += d; }); }
      const total = t + 1.5, rate = 22050, len = Math.ceil(total * rate);
      const pcm = new Float32Array(len);
      // 前奏的和弦＋旋律：鋼琴感（泛音＋衰減）
      const tone = (start, dur, f, amp) => {
        const s0 = Math.floor(start * rate), n = Math.floor((dur + 0.6) * rate);
        for (let i = 0; i < n && s0 + i < len; i++) {
          const x = i / rate, env = Math.exp(-3.2 * x) * Math.min(1, x * 200) * (x > dur ? Math.exp(-12 * (x - dur)) : 1);
          pcm[s0 + i] += amp * env * (Math.sin(2 * Math.PI * f * x) + 0.45 * Math.sin(4 * Math.PI * f * x) + 0.2 * Math.sin(6 * Math.PI * f * x) + 0.08 * Math.sin(8 * Math.PI * f * x));
        }
      };
      tone(0, 1.8, 130.81, 0.18); tone(0, 1.8, 196.0, 0.12); tone(0, 1.8, 261.63, 0.1);
      for (const [s, d, f] of notes) { tone(s, d * 0.95, f, 0.28); if ((s - intro) % 2 < 0.01) tone(s, 1.9, f / 2, 0.1); }
      let peak = 0; for (const v of pcm) peak = Math.max(peak, Math.abs(v));
      const wav = new DataView(new ArrayBuffer(44 + len * 2));
      const w = (o, s) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); wav.setUint32(4, 36 + len * 2, true); w(8, 'WAVE'); w(12, 'fmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
      wav.setUint32(24, rate, true); wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); w(36, 'data'); wav.setUint32(40, len * 2, true);
      for (let i = 0; i < len; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] / peak * 0.85)) * 32767, true);
      const file = new File([wav.buffer], '示範歌曲-小星星.wav', { type: 'audio/wav' });
      b.set('匯入示範歌曲…');
      const m = await LY.upload(file, 'audio');
      const doc = A.newDoc({ title: '小星星（示範）' });
      t = intro * 1000;
      for (const [txt] of lines) {
        const syl = [...txt].map((c, i) => '{\\k' + (i === 6 ? 100 : 50) + '}' + c).join('');
        doc.events.push(A.newEvent({ start: t, end: t + 4000, text: syl }));
        t += 4000;
      }
      b.set('套用示範特效…');
      const r = await LY.FX.apply(doc, '彈跳', {});
      const p = await LY.api('project_save', { name: '小星星（示範歌曲）', artist: '兒歌（公版旋律）', media: m.id, audio: m.id, duration: total, data: r.doc });
      b.close();
      LY.toast('示範歌曲已建立：已經套用「彈跳」特效，按 ▶ 播放看看，再到右邊換別的特效！', 'ok');
      await LY.openSong(p.id);
    } catch (e) { b.close(); LY.err(e); }
  };
})();
