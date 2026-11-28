/* Aegisub 原版 Lua 模板引擎：用 fengari（Lua 5.3 的 JavaScript 版）執行 Aegisub 3.5.1 內附的
 * kara-templater.lua＋karaskel，網路下載的特效範本（〈平滑〉〈荷花〉〈下雨〉〈SnowFlake〉…）照原樣就能套用。
 * 字寬用畫面上同一套 LY.Kara.extents 量。 */
(function (LY) {
  const LF = (LY.LuaFX = {});
  const A = LY.ASS, K = LY.Kara;
  const FILES = ['aegisub_shim.lua', 'kara-templater.lua', 'karaskel-auto4.lua', 'karaskel.lua'];
  let SRC = null;
  LF.base = 'lib/aegisub-lua/';

  LF.load = async function () {
    if (SRC) return SRC;
    const out = {};
    if (typeof window === 'undefined' || !window.fetch || LF.readFile) {
      for (const f of FILES) out[f] = LF.readFile(f);
    } else {
      for (const f of FILES) {
        const r = await fetch(LF.base + f);
        if (!r.ok) throw new Error('找不到 Lua 模板引擎檔案：' + f);
        out[f] = (await r.text()).replace(/^﻿/, '');
      }
    }
    SRC = out;
    return out;
  };
  // Lua 寫法偵測：網路範本幾乎都是 Lua；我們內建特效是 JavaScript
  LF.isLua = (code) => /\.\.|~=|\bthen\b|\bend\b|\blocal\b|\bnil\b|:\w+\(|\{\s*\d|_G\.|\bnot\b|\band\b|\bor\b/.test(code);
  LF.needsLua = (doc) => doc.events.some((e) => e.comment && /^(template|code)\b/.test(e.effect) && !String(e.actor || '').startsWith('特效:'));

  const q = (s) => '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\0/g, '\\0') + '"';
  const n = (v) => (isFinite(+v) ? String(+v) : '0');
  const b = (v) => (+v && v !== '0' ? 'true' : 'false');
  function luaSubs(doc) {
    const L = ['local s = {}', 'local function a(t) s[#s+1] = t end'];
    for (const [k, v] of Object.entries(doc.info)) L.push('a({class="info",section="[Script Info]",key=' + q(k) + ',value=' + q(v) + ',raw=' + q(k + ': ' + v) + '})');
    for (const st of doc.styles) {
      L.push('a({class="style",section="[V4+ Styles]",name=' + q(st.Name) + ',fontname=' + q(st.Fontname) + ',fontsize=' + n(st.Fontsize) + ',color1=' + q(st.PrimaryColour + '&') + ',color2=' + q(st.SecondaryColour + '&') +
        ',color3=' + q(st.OutlineColour + '&') + ',color4=' + q(st.BackColour + '&') + ',bold=' + b(st.Bold) + ',italic=' + b(st.Italic) + ',underline=' + b(st.Underline) + ',strikeout=' + b(st.StrikeOut) +
        ',scale_x=' + n(st.ScaleX) + ',scale_y=' + n(st.ScaleY) + ',spacing=' + n(st.Spacing) + ',angle=' + n(st.Angle) + ',borderstyle=' + n(st.BorderStyle) + ',outline=' + n(st.Outline) + ',shadow=' + n(st.Shadow) +
        ',align=' + n(st.Alignment) + ',margin_l=' + n(st.MarginL) + ',margin_r=' + n(st.MarginR) + ',margin_t=' + n(st.MarginV) + ',margin_b=' + n(st.MarginV) + ',encoding=' + n(st.Encoding) + ',relative_to=2})');
    }
    for (const e of doc.events) {
      L.push('a({class="dialogue",section="[Events]",comment=' + (e.comment ? 'true' : 'false') + ',layer=' + n(e.layer) + ',start_time=' + n(e.start) + ',end_time=' + n(e.end) + ',style=' + q(e.style) + ',actor=' + q(e.actor) +
        ',margin_l=' + n(e.ml) + ',margin_r=' + n(e.mr) + ',margin_t=' + n(e.mv) + ',margin_b=' + n(e.mv) + ',effect=' + q(e.effect) + ',text=' + q(e.text) + ',extra={},__id=' + q(e.id) + '})');
    }
    L.push('return __make_subs(s, ' + n(doc.info.PlayResX) + ', ' + n(doc.info.PlayResY) + ')');
    return L.join('\n');
  }

  // LF.apply(doc) → { doc, generated, lines, log }（同步執行；呼叫前要先 await LF.load()）
  LF.apply = function (doc0) {
    if (!SRC) throw new Error('Lua 模板引擎還沒載入');
    const F = (typeof window !== 'undefined' && window.fengari) || LF.fengari;
    if (!F) throw new Error('缺少 Lua 執行環境（fengari）');
    const { lua, lauxlib, lualib, to_luastring } = F;
    const doc = A.clone(doc0);
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const log = [];
    const reg = (name, fn) => { lua.lua_pushcfunction(L, fn); lua.lua_setglobal(L, to_luastring(name)); };
    reg('__log', (L) => { log.push(lua.lua_tojsstring(L, 1)); return 0; });
    reg('__include', (L) => {
      const name = lua.lua_tojsstring(L, 1).replace(/^.*[\\/]/, '');
      const src = SRC[name] || (name === 'utils.lua' || name === 'utils-auto4.lua' || name === 'unicode.lua' ? '' : null);
      if (src === null || src === undefined) lua.lua_pushnil(L); else lua.lua_pushstring(L, to_luastring(src));
      return 1;
    });
    reg('__text_extents', (L) => {
      const st = { Fontname: lua.lua_tojsstring(L, 1), Fontsize: lua.lua_tonumber(L, 2), Bold: lua.lua_tonumber(L, 3), Italic: lua.lua_tonumber(L, 4), ScaleX: lua.lua_tonumber(L, 5), ScaleY: lua.lua_tonumber(L, 6), Spacing: lua.lua_tonumber(L, 7) };
      const ex = K.extents(st, lua.lua_tojsstring(L, 8));
      lua.lua_pushnumber(L, ex.width); lua.lua_pushnumber(L, ex.height); lua.lua_pushnumber(L, ex.descent); lua.lua_pushnumber(L, ex.extlead);
      return 4;
    });
    const errText = () => { const m = lauxlib.luaL_tolstring(L, -1); return m ? F.to_jsstring(m) : '未知錯誤'; };
    const run = (code, name, nres) => {
      lua.lua_getglobal(L, to_luastring('debug'));
      lua.lua_getfield(L, -1, to_luastring('traceback'));
      lua.lua_remove(L, -2);
      const h = lua.lua_gettop(L);
      if (lauxlib.luaL_loadbuffer(L, to_luastring(code), null, to_luastring('@' + name)) !== 0) throw new Error(cleanErr(errText(), log));
      if (lua.lua_pcall(L, 0, nres || 0, h) !== 0) throw new Error(cleanErr(errText(), log));
      lua.lua_remove(L, h);
    };
    run(SRC['aegisub_shim.lua'], 'aegisub_shim.lua');
    run(SRC['kara-templater.lua'], 'kara-templater.lua');
    run(luaSubs(doc) + '\n', 'subs', 1);                   // 堆疊上留下 subs
    lua.lua_setglobal(L, to_luastring('__SUBS'));
    run('filter_apply_templates(__SUBS, {})\nreturn __dump_subs(__SUBS)', '套用模板', 1);
    const dump = lua.lua_tojsstring(L, -1);
    // 讀回來
    const events = [], styles = [];
    const known = new Set(doc.events.map((e) => e.id));
    let generated = 0, lines = 0;
    for (const rec of dump.split('\x1e')) {
      const f = rec.split('\x1f');
      if (f[0] === 'D') {
        const isFx = f[10] === 'fx';
        const id = !isFx && known.has(f[12]) ? f[12] : A.newId();
        if (isFx) generated++;
        if (f[10] === 'karaoke' && f[1] === '1') lines++;
        events.push({ id, comment: f[1] === '1', layer: +f[2] || 0, start: +f[3] || 0, end: +f[4] || 0, style: f[5], actor: f[6], ml: +f[7] || 0, mr: +f[8] || 0, mv: +f[9] || 0, effect: f[10], text: f[11] });
      } else if (f[0] === 'S') {
        const col = (c) => String(c || '&H00FFFFFF').replace(/&$/, '');
        styles.push(A.defaultStyle(f[1], { Fontname: f[2], Fontsize: +f[3], PrimaryColour: col(f[4]), SecondaryColour: col(f[5]), OutlineColour: col(f[6]), BackColour: col(f[7]), Bold: f[8] === '1' ? -1 : 0, Italic: f[9] === '1' ? -1 : 0,
          Underline: f[10] === '1' ? -1 : 0, StrikeOut: f[11] === '1' ? -1 : 0, ScaleX: +f[12], ScaleY: +f[13], Spacing: +f[14], Angle: +f[15], BorderStyle: +f[16], Outline: +f[17], Shadow: +f[18], Alignment: +f[19], MarginL: +f[20], MarginR: +f[21], MarginV: +f[22], Encoding: +f[23] }));
      }
    }
    for (const s of styles) if (!doc.styles.find((x) => x.Name === s.Name)) doc.styles.push(s);   // karaskel 可能新增注音樣式
    doc.events = events;
    return { doc, generated, lines, log };
  };
  function cleanErr(m, log) {
    m = String(m || '');
    const detail = (log || []).join('\n').trim();
    if (m.includes('__ZMS_CANCELLED__')) return '模板執行失敗：' + (detail || '範本裡有錯誤');
    return 'Lua 模板錯誤：' + m.replace(/\[string "([^"]*)"\]/g, '$1').split('\n').slice(0, 6).join('\n') + (detail ? '\n' + detail : '');
  }
})(typeof window !== 'undefined' ? window.LY : globalThis.LY);
