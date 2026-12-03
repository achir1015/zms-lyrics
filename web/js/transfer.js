/* 互傳作品：六個平台（Windows／Mac 電腦版、線上版、iPhone／iPad、Android）之間互相取作品。
 *
 * - 被動方（讓別人取）：顯示一組「配對碼」等人來連；可以用亂數碼，也可以自己訂一個「群組碼」讓好幾台一起等。
 * - 主動方（取別人的）：輸入配對碼 → 找到等待中的裝置（群組碼可能有好幾台）→ 選一台 → 勾選作品 → 傳過來。
 * - 一首作品＝字幕資料＋歌曲音樂／影片＋背景圖片＋AI 分離的純人聲音軌；收到後在這台變成一首新的歌。
 * - 連線用 WebRTC（PeerJS；配對伺服器只負責牽線，作品直接在兩台裝置之間傳，不經過任何雲端）。
 *
 * 通訊協定（DataConnection，serialization: raw）：
 *   主動方 → {t:'req', rid, op:'hello'|'list'|'work'|'blob', id}
 *   被動方 → {t:'res', rid, size, json} ＋ 二進位分段 ＋ {t:'end', rid}；出錯 → {t:'err', rid, msg}
 *   一次只處理一個請求，所以分段不需要編號；大的字幕資料、清單也走同一條分段路，不受單筆訊息大小限制。
 */
(function () {
  const LY = window.LY;
  const { h, $ } = LY;
  const S = LY.S;
  const X = (LY.Xfer = {});
  const PREFIX = 'zmslyrics-x2-';
  const MAXN = 8;                    // 同一組群組碼最多幾台被動方
  const CH = 60 * 1024;              // 每段大小（Safari 的 WebRTC 單筆上限比較小，取 60 KB 最穩）
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // 去掉容易看錯的 I、L、O、0、1

  // ------------------------------------------------------------ 小工具
  const PeerCtor = () => window.Peer || (window.peerjs && window.peerjs.Peer);
  const normCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '');
  function hash(s) {                 // FNV-1a（群組碼可以是中文，轉成配對伺服器接受的 ID）
    let x = 0x811c9dc5;
    for (const ch of new TextEncoder().encode(s)) { x ^= ch; x = Math.imul(x, 0x01000193) >>> 0; }
    return x.toString(36);
  }
  const peerId = (code, n) => PREFIX + hash(normCode(code)) + '-' + n;
  function randCode() {
    const a = new Uint32Array(6);
    crypto.getRandomValues(a);
    return Array.from(a, (v) => CODE_CHARS[v % CODE_CHARS.length]).join('');
  }
  function platform() {
    if (window.ZMSIOS) return /iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)) ? 'iPad' : 'iPhone';
    if (window.ZMSAndroid) return 'Android';
    if (LY.WEB) return '線上版';
    return /Mac/.test(navigator.platform || navigator.userAgent) ? 'Mac' : 'Windows';
  }
  const ICON = { Windows: '🖥', Mac: '💻', iPhone: '📱', iPad: '📱', Android: '📱', 線上版: '🌐' };
  function defaultName() {
    const p = platform();
    const base = { Windows: 'Windows 電腦', Mac: 'Mac 電腦', iPhone: 'iPhone', iPad: 'iPad', Android: 'Android 手機', 線上版: '線上版（瀏覽器）' }[p];
    const who = S.user && S.user.name && S.user.uid !== 'local' ? '（' + S.user.name + '）' : '';
    return base + who;
  }
  const myName = () => (S.pref && S.pref.xferName) || defaultName();
  // 這台裝置的固定代號（存在偏好設定）：主動方找到的裝置如果是自己，就略過（不可以自己連自己）
  let DID = '';
  const myDid = () => DID;
  async function ensureDid() {        // 每次打開都重新讀一次（同一台開兩個視窗也會是同一個代號）
    let p = {};
    try { p = (await LY.get('pref')) || {}; } catch (e) { /* */ }
    DID = p.xferId || DID || randCode() + randCode();
    if (!p.xferId) await LY.api('pref', { xferId: DID }).catch(() => 0);
    if (S.pref) S.pref.xferId = DID;
  }
  const errText = (e) => {
    const t = e && e.type;
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return '連不上配對伺服器，請確認這台裝置有連上網路';
    if (t === 'browser-incompatible') return '這個瀏覽器不支援直接互傳（WebRTC）';
    return (e && e.message) || String(e);
  };
  const isBin = (d) => d instanceof ArrayBuffer || ArrayBuffer.isView(d) || (typeof Blob !== 'undefined' && d instanceof Blob);
  const binSize = (d) => (d instanceof Blob ? d.size : d.byteLength);

  function openPeer(id) {
    return new Promise((resolve, reject) => {
      const Peer = PeerCtor();
      if (!Peer) return reject(new Error('互傳元件載入失敗，請重新開啟程式'));
      if (!window.RTCPeerConnection) return reject(new Error('這台裝置的瀏覽器不支援直接互傳（WebRTC）'));
      const peer = id ? new Peer(id, { debug: 1 }) : new Peer({ debug: 1 });
      let ok = false;
      const t = setTimeout(() => { if (!ok) { peer.destroy(); reject(new Error('連不上配對伺服器，請確認這台裝置有連上網路')); } }, 20000);
      peer.on('open', () => { ok = true; clearTimeout(t); resolve(peer); });
      peer.on('error', (e) => { if (!ok) { clearTimeout(t); peer.destroy(); reject(e); } });
    });
  }
  function keepAlive(peer) {
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) { /* */ } }, 1500); });
  }

  // ------------------------------------------------------------ 作品打包（被動方）
  function walk(o, ids) {              // 字幕資料裡用到的素材：背景圖片（數字 id）、純人聲音軌
    if (Array.isArray(o)) o.forEach((v) => walk(v, ids));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
      if (k === 'image' && typeof v === 'number') ids.add(v);
      else if (k === 'vocal' && v && v.id) ids.add(+v.id);
      else if (typeof v === 'object') walk(v, ids);
    }
    return ids;
  }
  function remap(o, map) {             // 收到後把素材 id 換成這台的新 id
    if (Array.isArray(o)) o.forEach((v) => remap(v, map));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
      if (k === 'image' && typeof v === 'number') o[k] = map[v] || null;
      else if (k === 'vocal' && v && v.id) v.id = map[+v.id] || null;
      else if (typeof v === 'object') remap(v, map);
    }
    return o;
  }
  async function fetchBlob(id) {
    const u = LY.mediaURL(id);
    if (!u) throw new Error('找不到素材檔');
    const r = await fetch(u);
    if (!r.ok) throw new Error('讀不到素材檔（' + r.status + '）');
    return r.blob();
  }

  // 被動方：一個連線的服務
  function serve(conn, ui) {
    const blobs = new Map();           // 打包時讀過的素材，傳完再放掉
    let assetIdx = null;
    let who = '對方', chain = Promise.resolve();
    const send = (o) => conn.send(JSON.stringify(o));
    async function stream(rid, payload, json, label) {
      const blob = payload instanceof Blob ? payload : new Blob([JSON.stringify(payload)], { type: 'application/json' });
      send({ t: 'res', rid, size: blob.size, json: !!json });
      const dc = conn.dataChannel;
      if (dc) dc.bufferedAmountLowThreshold = 1 << 20;
      const row = label ? ui.sending(who, label, blob.size) : null;
      const BIG = 1 << 20;             // 一次讀 1 MB，再切成小段送出（少很多次非同步讀檔）
      let shown = 0;
      for (let off = 0; off < blob.size; off += BIG) {
        const buf = await blob.slice(off, off + BIG).arrayBuffer();
        for (let o = 0; o < buf.byteLength; o += CH) {
          if (!conn.open) throw new Error('連線中斷');
          while (dc && dc.bufferedAmount > 8 * (1 << 20)) await new Promise((r) => { dc.onbufferedamountlow = r; setTimeout(r, 250); });
          conn.send(buf.slice(o, o + CH));
        }
        if (row && performance.now() - shown > 120) { row.set(Math.min(blob.size, off + BIG)); shown = performance.now(); }
      }
      send({ t: 'end', rid });
      if (row) row.done();
    }
    async function index() {
      if (!assetIdx) { assetIdx = new Map(); try { for (const a of await LY.get('assets', { kinds: 'audio,video,image' })) assetIdx.set(+a.id, a); } catch (e) { /* */ } }
      return assetIdx;
    }
    async function work(id) {
      const p = await LY.get('project', { id });
      const idx = await index();
      const ids = walk(p.data || {}, new Set([p.media, p.audio, p.bg].filter(Boolean).map(Number)));
      const assets = [];
      for (const aid of ids) {
        let m = idx.get(aid) || ['media', 'audio', 'bg'].map((k) => p[k + '_info']).find((x) => x && +x.id === aid);
        let size = m && m.size;
        if (!size) { const b = await fetchBlob(aid); blobs.set(aid, b); size = b.size; }
        const vocalName = p.data && p.data.vocal && +p.data.vocal.id === aid ? p.data.vocal.name : '';
        assets.push({ id: aid, name: (m && m.name) || vocalName || ('素材' + aid), kind: (m && m.kind) || (vocalName ? 'audio' : ''), size });
      }
      return { proj: { name: p.name, artist: p.artist || '', duration: p.duration || 0, media: p.media || null, audio: p.audio || null, bg: p.bg || null, data: p.data || {} }, assets };
    }
    async function handle(m) {
      const rid = m.rid;
      try {
        if (m.op === 'hello') {
          who = String(m.name || '對方').slice(0, 40);
          ui.log('🔗 「' + who + '」連上了');
          const list = await LY.get('projects');
          return stream(rid, { name: myName(), platform: platform(), did: myDid(), count: list.length, app: 'zms-lyrics', v: 1 }, true);
        }
        if (m.op === 'list') {
          const list = await LY.get('projects');
          return stream(rid, list.map((p) => ({ id: p.id, name: p.name, artist: p.artist || '', duration: p.duration || 0, lines: p.lines || 0, updated_at: p.updated_at || '', media_kind: p.media_kind || '' })), true);
        }
        if (m.op === 'work') {
          const w = await work(+m.id);
          ui.log('📦 「' + who + '」要取「' + w.proj.name + '」');
          return stream(rid, w, true);
        }
        if (m.op === 'blob') {
          const aid = +m.id;
          const b = blobs.get(aid) || await fetchBlob(aid);
          blobs.delete(aid);
          return stream(rid, b, false, m.label || ('素材 ' + aid));
        }
        if (m.op === 'done') { ui.log('✅ 「' + who + '」取完了：' + (m.names || []).join('、')); return stream(rid, { ok: true }, true); }
        send({ t: 'err', rid, msg: '不認得的要求' });
      } catch (e) {
        try { send({ t: 'err', rid, msg: e.message || String(e) }); } catch (e2) { /* */ }
      }
    }
    conn.on('data', (d) => {
      if (typeof d !== 'string') return;
      let m; try { m = JSON.parse(d); } catch (e) { return; }
      if (m.t === 'req') chain = chain.then(() => handle(m));
    });
    conn.on('close', () => { ui.log('👋 「' + who + '」離開了'); blobs.clear(); });
  }

  // 被動方：開始等人來取
  async function startShare(code, ui) {
    let peer = null, n = 0;
    for (n = 1; n <= MAXN && !peer; n++) {
      try { peer = await openPeer(peerId(code, n)); } catch (e) {
        if (e && e.type === 'unavailable-id') continue;       // 這個號碼已經有別台在等 → 用下一個（群組碼）
        throw new Error(errText(e));
      }
    }
    if (!peer) throw new Error('這組群組碼已經有 ' + MAXN + ' 台在等了，請換一組');
    keepAlive(peer);
    peer.on('connection', (conn) => conn.on('open', () => serve(conn, ui)));
    peer.on('error', (e) => { if (e && e.type !== 'peer-unavailable') ui.log('⚠ ' + errText(e)); });
    return { peer, n: n - 1 };
  }

  // ------------------------------------------------------------ 主動方
  function client(conn) {
    let cur = null, rid = 0, q = Promise.resolve();
    conn.on('data', (d) => {
      if (!cur) return;
      if (typeof d === 'string') {
        let m; try { m = JSON.parse(d); } catch (e) { return; }
        if (m.rid !== cur.rid) return;
        if (m.t === 'res') { cur.size = m.size; cur.json = m.json; cur.parts = []; cur.got = 0; }
        else if (m.t === 'err') { const c = cur; cur = null; c.reject(new Error(m.msg || '對方發生錯誤')); }
        else if (m.t === 'end') {
          const c = cur; cur = null;
          const blob = new Blob(c.parts, { type: c.type || '' });
          if (c.json) blob.text().then((t) => c.resolve(JSON.parse(t)), c.reject); else c.resolve(blob);
        }
      } else if (isBin(d) && cur.parts) {
        cur.parts.push(d); cur.got += binSize(d);
        const t = performance.now();       // 畫面每 0.1 秒更新一次就好
        if (cur.onProgress && (t - (cur.shown || 0) > 100 || cur.got >= cur.size)) { cur.shown = t; cur.onProgress(cur.got, cur.size); }
      }
    });
    conn.on('close', () => { if (cur) { const c = cur; cur = null; c.reject(new Error('連線中斷了')); } });
    const req = (op, args, onProgress, type) => (q = q.catch(() => 0).then(() => new Promise((resolve, reject) => {
      if (!conn.open) return reject(new Error('連線中斷了'));
      cur = { rid: ++rid, resolve, reject, onProgress, type };
      conn.send(JSON.stringify(Object.assign({ t: 'req', rid: cur.rid, op }, args || {})));
    })));
    return { req, conn };
  }

  // 用配對碼找等待中的裝置（群組碼可能好幾台）
  async function discover(peer, code, onFound) {
    const found = [];
    await Promise.all(Array.from({ length: MAXN }, (_, i) => new Promise((done) => {
      const id = peerId(code, i + 1);
      const conn = peer.connect(id, { reliable: true, serialization: 'raw' });
      const t = setTimeout(() => { try { conn.close(); } catch (e) { /* */ } done(); }, 12000);
      const fail = (e) => { if (e && e.type === 'peer-unavailable' && String(e.message || '').includes(id)) { clearTimeout(t); done(); } };
      peer.on('error', fail);
      conn.on('open', async () => {
        clearTimeout(t);
        const c = client(conn);
        try {
          const hello = await Promise.race([c.req('hello', { name: myName(), platform: platform() }), new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 15000))]);
          if (hello.did && hello.did === myDid()) { found.self = true; conn.close(); return done(); }    // 是這台自己
          const dev = { n: i + 1, hello, c };
          found.push(dev); onFound && onFound(dev);
        } catch (e) { try { conn.close(); } catch (e2) { /* */ } }
        done();
      });
      conn.on('error', () => { clearTimeout(t); done(); });
    })));
    return found.sort((a, b) => a.n - b.n);
  }

  // 取一首作品：先拿打包說明，再一個一個素材傳過來，最後存成這台的新歌
  async function fetchWork(c, item, prog, cache) {
    const w = await c.req('work', { id: item.id });
    const total = w.assets.reduce((s, a) => s + (cache.has(a.id) ? 0 : a.size || 0), 0) || 1;
    let base = 0;
    const map = {};
    for (const a of w.assets) {
      if (cache.has(a.id)) { map[a.id] = cache.get(a.id); continue; }    // 同一次已經傳過（幾首歌共用同一個音樂檔）
      const blob = await c.req('blob', { id: a.id, label: w.proj.name + '：' + a.name }, (got) => prog(base + got, total, a.name));
      base += a.size || blob.size;
      prog(base, total, a.name);
      const up = await LY.upload(new File([blob], a.name, { type: blob.type || '' }), a.kind || '');
      map[a.id] = +up.id; cache.set(a.id, +up.id);
    }
    const p = w.proj;
    const data = remap(JSON.parse(JSON.stringify(p.data || {})), map);
    const r = await LY.api('project_save', { name: p.name, artist: p.artist, data, media: p.media ? map[p.media] || null : null,
      audio: p.audio ? map[p.audio] || null : null, bg: p.bg ? map[p.bg] || null : null, duration: p.duration || 0 });
    prog(total, total, '');
    return r.id;
  }

  // ------------------------------------------------------------ 畫面
  const fmtDur = (s) => { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function bar() {
    const fill = h('div');
    const el = h('div', { class: 'progress xf-bar' }, fill);
    return { el, set: (f) => { fill.style.width = Math.max(0, Math.min(100, f * 100)).toFixed(1) + '%'; } };
  }

  X.dialog = async function () {
    await ensureDid();
    let peer = null, closeFn = null, finished = false;
    const body = h('div', { class: 'xf' });
    const stop = () => { if (peer && !peer.destroyed) { try { peer.destroy(); } catch (e) { /* */ } } peer = null; };
    const show = (...kids) => { body.innerHTML = ''; body.append(...kids); };

    const nameInp = h('input', { class: 'inp', value: myName(), maxlength: 40 });
    nameInp.addEventListener('change', () => { const v = nameInp.value.trim(); if (v) LY.savePref({ xferName: v }); });

    function home() {
      stop();
      show(
        h('p', { class: 'hint', style: { padding: 0 } }, '在 Windows、Mac、線上版、iPhone／iPad、Android 之間互相傳作品（歌曲、字幕、特效、純人聲音軌一起傳）。兩台裝置都要連上網路；作品直接在兩台之間傳，不經過雲端。'),
        h('label', { class: 'fld' }, '這台裝置的名稱', nameInp),
        h('div', { class: 'xf-choose' },
          h('button', { class: 'xf-big', onclick: fetchPanel }, h('b', {}, '📥 取別人的作品'), h('small', {}, '主動方：輸入對方畫面上的配對碼，選好作品傳到這台')),
          h('button', { class: 'xf-big', onclick: sharePanel }, h('b', {}, '📤 讓別人取我的作品'), h('small', {}, '被動方：顯示配對碼，等另一台來取'))));
    }

    // ---------------- 被動方
    function sharePanel() {
      const useGroup = h('input', { type: 'checkbox' });
      const grp = h('input', { class: 'inp', placeholder: '例如：我家、ABC123', maxlength: 20, disabled: true, style: { width: '180px' } });
      useGroup.addEventListener('change', () => { grp.disabled = !useGroup.checked; if (useGroup.checked) grp.focus(); });
      show(
        h('h4', { class: 'xf-h' }, '📤 讓別人取我的作品'),
        h('label', { class: 'inline' }, h('input', { type: 'radio', name: 'xfm', checked: true, onchange: () => { useGroup.checked = false; grp.disabled = true; } }), ' 用亂數配對碼（一對一）'),
        h('div', { class: 'fld' }, h('label', { class: 'inline' }, useGroup, ' 用群組碼（好幾台用同一組，主動方可以選要取哪一台）'), grp),
        h('div', { class: 'xf-acts' },
          h('button', { class: 'btn', onclick: home }, '← 返回'),
          h('button', { class: 'btn primary', onclick: async () => {
            const code = useGroup.checked ? normCode(grp.value) : randCode();
            if (!code) return LY.toast('請輸入群組碼', 'err');
            await waitPanel(code, useGroup.checked);
          } }, '開始等待')));
    }
    async function waitPanel(code, group) {
      const status = h('div', { class: 'xf-status' }, '正在連上配對伺服器…');
      const logBox = h('div', { class: 'xf-log' });
      const ui = {
        log: (t) => { logBox.prepend(h('div', { class: 'xf-row' }, h('span', { class: 'xf-time' }, new Date().toLocaleTimeString('zh-TW', { hour12: false })), t)); },
        sending: (who, label, size) => {
          const b = bar();
          const pct = h('span', { class: 'xf-pct' }, '0%');
          const row = h('div', { class: 'xf-row' }, h('div', { class: 'xf-name' }, '📤 ' + label + '　→ ' + who), h('div', { class: 'xf-line' }, b.el, pct));
          logBox.prepend(row);
          return { set: (got) => { b.set(got / (size || 1)); pct.textContent = Math.floor((got / (size || 1)) * 100) + '%'; },
            done: () => { b.set(1); pct.textContent = '✅ ' + LY.fmtSize(size); row.classList.add('ok'); } };
        },
      };
      show(
        h('h4', { class: 'xf-h' }, '📤 等待對方來取作品'),
        h('div', { class: 'xf-code-wrap' }, h('small', {}, group ? '群組碼' : '配對碼'), h('div', { class: 'xf-code' }, code)),
        h('p', { class: 'hint', style: { padding: 0, textAlign: 'center' } }, '在另一台裝置打開「互傳作品」→「取別人的作品」，輸入這組碼。', h('br'), '傳完之前請不要關掉這個視窗，手機請保持螢幕開著。'),
        status, logBox,
        h('div', { class: 'xf-acts' }, h('button', { class: 'btn', onclick: home }, '■ 停止等待')));
      try {
        const r = await startShare(code, ui);
        peer = r.peer;
        status.textContent = '✔ 等待中：「' + myName() + '」' + (group ? '（群組中的第 ' + r.n + ' 台）' : '');
        status.classList.add('ok');
      } catch (e) { status.textContent = '✖ ' + e.message; status.classList.add('bad'); }
    }

    // ---------------- 主動方
    function fetchPanel() {
      const codeInp = h('input', { class: 'inp xf-code-inp', placeholder: '輸入配對碼或群組碼', maxlength: 20, autocapitalize: 'characters', autocomplete: 'off' });
      const go = async () => {
        const code = normCode(codeInp.value);
        if (!code) return LY.toast('請輸入對方畫面上的配對碼', 'err');
        await findPanel(code);
      };
      codeInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      show(
        h('h4', { class: 'xf-h' }, '📥 取別人的作品'),
        h('p', { class: 'hint', style: { padding: 0 } }, '先在另一台裝置按「讓別人取我的作品」，再把它畫面上的碼輸入在這裡。'),
        h('div', { class: 'fld' }, codeInp),
        h('div', { class: 'xf-acts' }, h('button', { class: 'btn', onclick: home }, '← 返回'), h('button', { class: 'btn primary', onclick: go }, '連線')));
      setTimeout(() => codeInp.focus(), 50);
    }
    async function findPanel(code) {
      stop();
      const status = h('div', { class: 'xf-status' }, '🔍 正在找「' + code + '」的裝置…');
      const list = h('div', { class: 'xf-devs' });
      show(h('h4', { class: 'xf-h' }, '📥 選一台要取作品的裝置'), status, list,
        h('div', { class: 'xf-acts' }, h('button', { class: 'btn', onclick: fetchPanel }, '← 重新輸入')));
      try {
        peer = await openPeer(null);
        keepAlive(peer);
      } catch (e) { status.textContent = '✖ ' + errText(e); status.classList.add('bad'); return; }
      const addDev = (d) => list.append(h('button', { class: 'xf-dev', onclick: () => worksPanel(code, d) },
        h('span', { class: 'xf-ic' }, ICON[d.hello.platform] || '💻'), h('b', {}, d.hello.name), h('small', {}, (d.hello.platform || '') + '　' + d.hello.count + ' 首作品')));
      const found = await discover(peer, code, addDev);
      const selfNote = found.self ? '（這台自己也在等，已略過）' : '';
      if (!found.length) { status.textContent = '✖ 找不到「' + code + '」的其他裝置' + selfNote + '。請確認對方已按「開始等待」、碼沒有打錯，兩台都有連上網路。'; status.classList.add('bad'); return; }
      status.textContent = '找到 ' + found.length + ' 台' + selfNote + '，點一台看它的作品：';
      if (found.length === 1) worksPanel(code, found[0]);
    }
    async function worksPanel(code, dev) {
      const status = h('div', { class: 'xf-status' }, '讀取作品清單…');
      const box = h('div', { class: 'xf-works' });
      const allCb = h('input', { type: 'checkbox' });
      const goBtn = h('button', { class: 'btn primary', disabled: true }, '傳到這台');
      show(h('h4', { class: 'xf-h' }, (ICON[dev.hello.platform] || '💻') + ' 「' + dev.hello.name + '」的作品'), status,
        h('label', { class: 'inline xf-all' }, allCb, ' 全選'), box,
        h('div', { class: 'xf-acts' }, h('button', { class: 'btn', onclick: () => findPanel(code) }, '← 換一台'), goBtn));
      let items = [];
      try { items = await dev.c.req('list'); } catch (e) { status.textContent = '✖ ' + e.message; status.classList.add('bad'); return; }
      status.textContent = items.length ? '勾選要傳過來的作品：' : '對方還沒有作品。';
      const cbs = [];
      const sync = () => { const n = cbs.filter((c) => c.checked).length; goBtn.disabled = !n; goBtn.textContent = n ? '傳到這台（' + n + ' 首）' : '傳到這台'; allCb.checked = n && n === cbs.length; };
      allCb.addEventListener('change', () => { cbs.forEach((c) => (c.checked = allCb.checked)); sync(); });
      for (const it of items) {
        const cb = h('input', { type: 'checkbox' });
        cb.addEventListener('change', sync);
        cb._it = it; cbs.push(cb);
        box.append(h('label', { class: 'xf-work' }, cb, h('span', { class: 'xf-ic' }, it.media_kind === 'video' ? '🎬' : '🎵'),
          h('span', { class: 'xf-wn' }, h('b', {}, it.name), h('small', {}, [it.artist ? '🎤 ' + it.artist : '', fmtDur(it.duration), it.lines + ' 句', it.updated_at].filter(Boolean).join('　')))));
      }
      goBtn.addEventListener('click', () => runPanel(code, dev, cbs.filter((c) => c.checked).map((c) => c._it)));
    }
    async function runPanel(code, dev, picked) {
      if (!LY.can('SONG', 2)) return LY.toast('您的帳號沒有新增歌曲的權限', 'err');
      const all = bar(), one = bar();
      const allTxt = h('div', { class: 'xf-status' }, '');
      const oneTxt = h('div', { class: 'xf-sub' }, '');
      const rows = picked.map((it) => { const st = h('span', { class: 'xf-st' }, '⏳ 等待'); return { it, st, el: h('div', { class: 'xf-row' }, h('span', { class: 'xf-name' }, it.name), st) }; });
      const doneBtn = h('button', { class: 'btn primary', disabled: true, onclick: () => { closeFn && closeFn(true); } }, '完成');
      show(h('h4', { class: 'xf-h' }, '📥 從「' + dev.hello.name + '」傳過來'),
        allTxt, all.el, h('div', { class: 'xf-gap' }), oneTxt, one.el,
        h('div', { class: 'xf-sub', style: { marginTop: '10px' } }, '已完成項目：'), h('div', { class: 'xf-log' }, rows.map((r) => r.el)),
        h('div', { class: 'xf-acts' }, doneBtn));
      const cache = new Map();
      const okNames = [];
      let fail = 0, t0 = Date.now();
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        allTxt.textContent = '全部進度：第 ' + (i + 1) + '／' + rows.length + ' 首';
        all.set(i / rows.length);
        r.st.textContent = '⬇ 傳送中…'; r.el.classList.add('on');
        try {
          await fetchWork(dev.c, r.it, (got, total, label) => {
            const f = got / total;
            one.set(f); all.set((i + f) / rows.length);
            const sec = (Date.now() - t0) / 1000;
            oneTxt.textContent = '「' + r.it.name + '」' + (label ? '：' + label : '') + '　' + Math.floor(f * 100) + '%　' + LY.fmtSize(got) + '／' + LY.fmtSize(total) + (sec > 2 ? '　' + LY.fmtSize(got / sec) + '/秒' : '');
          }, cache);
          r.st.textContent = '✅ 完成'; r.el.classList.remove('on'); r.el.classList.add('ok');
          okNames.push(r.it.name);
        } catch (e) {
          fail++; r.st.textContent = '❌ ' + e.message; r.el.classList.remove('on'); r.el.classList.add('bad');
          if (!dev.c.conn.open) { for (const x of rows.slice(i + 1)) x.st.textContent = '— 未傳（連線中斷）'; break; }
        }
        t0 = Date.now();
      }
      all.set(1);
      allTxt.textContent = '全部完成：' + okNames.length + ' 首' + (fail ? '，' + fail + ' 首失敗' : '');
      oneTxt.textContent = okNames.length ? '傳過來的作品已經在「我的歌曲」裡。' : '';
      finished = finished || okNames.length > 0;
      try { await dev.c.req('done', { names: okNames }); } catch (e) { /* */ }
      doneBtn.disabled = false;
      LY.toast('已取回 ' + okNames.length + ' 首作品' + (fail ? '（' + fail + ' 首失敗）' : ''), fail ? 'err' : 'ok');
    }

    home();
    await LY.dialog({ title: '📡 互傳作品（六個平台）', width: '620px', cls: 'xf-dlg', body, buttons: [], onOpen: (box, close) => { closeFn = close; } });
    stop();
    if (finished && !S.proj) LY.gotoHome();
  };
})();
