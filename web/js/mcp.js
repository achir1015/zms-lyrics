/* MCP 橋接（畫面端）：AI 助理（Claude 等）透過 MCP 呼叫工具 → 程式核心放進佇列 → 這裡每 0.4 秒取走，
 * 用同一套特效引擎執行，並且「直接在預覽畫面播放動畫」給使用者看，再把結果回傳。 */
(function () {
  const LY = window.LY;
  const { h } = LY;
  const A = LY.ASS, FX = LY.FX, S = LY.S;
  const M = (LY.MCP = {});
  let polling = false;

  async function poll() {
    if (polling || LY.LOCAL || !S.user) return;
    polling = true;
    try {
      const items = await LY.get('mcp_poll');
      for (const it of items) {
        let result = null, error = '';
        try { result = await handle(it.tool, it.args || {}); } catch (e) { error = e.message || String(e); }
        await LY.api('mcp_result', { cid: it.cid, result, error }).catch(() => 0);
      }
    } catch (e) { /* 沒登入或程式關閉 */ } finally { polling = false; }
  }
  setInterval(poll, 400);

  const needSong = () => { if (!S.proj || !S.doc) throw new Error('目前沒有打開的歌曲：請先用 open_song 或 new_song_from_file'); };
  const needEdit = () => { needSong(); if (!S.proj.editable) throw new Error('這首歌是唯讀的（別人分享的）'); };
  const summary = (max) => ({
    song: { id: S.proj.id, name: S.proj.name, artist: S.proj.artist, duration_sec: S.proj.duration, has_music: !!S.proj.media },
    resolution: S.doc.info.PlayResX + 'x' + S.doc.info.PlayResY,
    styles: S.doc.styles.map((s) => ({ name: s.Name, font: s.Fontname, size: s.Fontsize, primary: A.toHex(s.PrimaryColour), secondary: A.toHex(s.SecondaryColour), outline: A.toHex(s.OutlineColour), align: s.Alignment })),
    applied_effects: (S.doc.fx && S.doc.fx.applied) || [],
    template_lines: S.doc.events.filter(LY.isTpl).length, fx_lines: S.doc.events.filter(LY.isFx).length,
    lines: LY.lyricLines().slice(0, max || 200).map((e, i) => ({ n: i + 1, start: +(e.start / 1000).toFixed(2), end: +(e.end / 1000).toFixed(2), style: e.style, text: A.strip(e.text).replace(/\\N/g, ' '), karaoke_syllables: A.hasKaraoke(e.text) ? LY.Kara.parseSyls(e).length : 0 })),
    total_lines: LY.lyricLines().length,
  });
  function showToUser(msg) { LY.toast('🤖 AI 助理：' + msg, 'ok'); }
  async function playPreview(from, to) {
    const e = LY.curEv();
    const a = from !== undefined ? from * 1000 : e ? Math.max(0, e.start - 600) : 0;
    LY.Preview.play(a, to !== undefined ? to * 1000 : (e ? e.end + 500 : a + 8000));
  }
  async function waitJob(kind, id) { return { job: id, note: '已在背景開始，用 ' + kind + '_status 查進度' }; }

  async function handle(tool, a) {
    switch (tool) {
      case 'list_songs': return (await LY.get('projects')).map((p) => ({ id: p.id, name: p.name, artist: p.artist, duration_sec: p.duration, lines: p.lines, updated: p.updated_at, mine: p.mine }));
      case 'open_song': await LY.openSong(+a.id); showToUser('打開「' + S.proj.name + '」'); return summary(50);
      case 'new_song_from_file': {
        const r = await LY.api('import_paths', { paths: [a.path] });
        if (r.errors.length) throw new Error(r.errors.join('；'));
        const m = r.items[0];
        if (m.kind !== 'audio' && m.kind !== 'video') throw new Error('不是聲音或影片檔');
        const audio = m.kind === 'video' ? await LY.api('audio_of', { id: m.id }) : m;
        const doc = A.newDoc({ title: a.name || m.name, w: m.kind === 'video' && m.w ? m.w : 1920, h: m.kind === 'video' && m.h ? m.h : 1080 });
        const p = await LY.api('project_save', { name: a.name || m.name.replace(/\.[^.]+$/, ''), artist: a.artist || '', media: m.id, audio: audio.id, duration: m.dur || audio.dur, data: doc });
        await LY.openSong(p.id);
        showToUser('新增歌曲「' + S.proj.name + '」');
        return summary(10);
      }
      case 'get_song': needSong(); return summary(a.max_lines || 200);
      case 'set_lyrics': {
        needEdit();
        const style = a.style || FX.mainStyle(S.doc);
        const lines = String(a.text || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        const total = (S.proj.duration || 0) * 1000 || lines.length * 4000, per = total / Math.max(1, lines.length);
        LY.edit(() => {
          S.doc.events = S.doc.events.filter((e) => !(LY.isLyric(e) && e.style === style) && !LY.isFx(e));
          lines.forEach((t, i) => { const e = A.newEvent({ start: Math.round(i * per), end: Math.round((i + 0.92) * per), style, text: t }); LY.Kara.autoSplit(e, 'char'); S.doc.events.push(e); });
        }, 'lyrics');
        showToUser('放入 ' + lines.length + ' 句歌詞（時間先平均分配）');
        return { lines: lines.length, note: '時間是平均分配的；有音樂時建議接著呼叫 transcribe（給 lyrics 參數）對時，或 fine_tune_timing' };
      }
      case 'transcribe': {
        needEdit();
        if (!S.proj.audio) throw new Error('這首歌還沒有音樂');
        const r = await LY.api('asr_start', { audio: S.proj.audio, model: a.model || S.pref.asrModel || 'small', lang: a.lang || 'zh', lyrics: a.lyrics || '', vad: true });
        showToUser('開始語音轉字幕…');
        (async () => {           // 背景等完成，自動放進字幕
          for (;;) {
            await new Promise((res) => setTimeout(res, 1000));
            const j = await LY.get('asr_job', { id: r.job }).catch(() => null);
            if (!j || j.state === 'run') continue;
            if (j.state === 'done') { LY.Lyrics.putLines(j.lines, 'replace'); showToUser('語音轉字幕完成（' + j.lines.length + ' 句）'); }
            break;
          }
        })();
        return waitJob('transcribe', r.job);
      }
      case 'fine_tune_timing': {
        needEdit();
        if (!LY.Wave.ready()) throw new Error('還在讀取歌曲的聲音，請幾秒後再試');
        let n = 0;
        LY.edit(() => { const evs = a.lines === 'selected' ? S.doc.events.filter((e) => S.sel.has(e.id) && LY.isLyric(e)) : LY.lyricLines(); n = LY.Wave.tune(evs, a.strength === undefined ? 0.7 : +a.strength, {}); }, 'tune');
        if (S.doc.events.some(LY.isTpl)) await LY.runCommand('套用卡拉OK模板()', { quiet: true });
        showToUser('依波形細調了 ' + n + ' 句');
        return { tuned_lines: n };
      }
      case 'split_syllables': { needEdit(); const r = await LY.runCommand('拆字(方式=' + (a.mode === 'word' ? '詞' : '字') + ')', { quiet: true, selectedOnly: a.lines === 'selected' }); return { message: r.msg }; }
      case 'list_effects': { const all = FX.describe(); return { effects: a.category ? all.filter((x) => x.分類 === a.category) : all, tools: FX.toolList(), usage: '用 apply_effect 套用特效，或 run_function 執行「函數名稱(參數=值)」' }; }
      case 'apply_effect': {
        needEdit();
        const r = await FX.apply(S.doc, a.effect, a.params || {}, { style: a.style, keepOthers: a.keep_others !== false });
        LY.setDoc(r.doc, 'fx');
        showToUser('套用「' + r.effect + '」');
        await playPreview();
        return { effect: r.effect, style: r.style, lines: r.lines, generated_fx_lines: r.generated, auto_split_lines: r.split, playing_preview: true, log: r.log || [] };
      }
      case 'remove_effects': { needEdit(); const r = await LY.runCommand('清除特效()', { quiet: true }); showToUser('清除特效'); return { message: r.msg }; }
      case 'run_function': {
        needEdit();
        const r = await LY.runCommand(String(a.command || ''), { quiet: true });
        showToUser('執行 ' + a.command);
        if (r.effect) await playPreview();
        return { message: r.msg };
      }
      case 'set_style': {
        needEdit();
        let st = S.doc.styles.find((s) => s.Name === a.name);
        LY.edit(() => {
          if (!st) { st = A.defaultStyle(a.name); S.doc.styles.push(st); }
          if (a.font) st.Fontname = a.font;
          if (a.size) st.Fontsize = +a.size;
          if (a.primary) st.PrimaryColour = A.fromHex(FX.color(a.primary, '#FFFFFF'));
          if (a.secondary) st.SecondaryColour = A.fromHex(FX.color(a.secondary, '#FF8800'));
          if (a.outline_color) st.OutlineColour = A.fromHex(FX.color(a.outline_color, '#000000'));
          if (a.outline !== undefined) st.Outline = +a.outline;
          if (a.shadow !== undefined) st.Shadow = +a.shadow;
          if (a.align) st.Alignment = +a.align;
          if (a.margin_v !== undefined) st.MarginV = +a.margin_v;
          if (a.bold !== undefined) st.Bold = a.bold ? -1 : 0;
        }, 'style');
        showToUser('修改樣式「' + a.name + '」');
        return { style: a.name };
      }
      case 'play': needSong(); await playPreview(a.start, a.end); return { playing: true };
      case 'get_render_input': needSong(); { const r = LY.Preview.renderInput(); if (a.time !== undefined) r.time = +a.time; return r; }
      case 'get_ass': needSong(); return { ass: A.serialize(S.doc) };
      case 'set_ass': {
        needEdit();
        const d = A.parse(a.ass || '');
        LY.edit(() => { S.doc.events = d.events; S.doc.styles = d.styles; Object.assign(S.doc.info, { PlayResX: d.info.PlayResX, PlayResY: d.info.PlayResY }); }, 'import');
        if (d.events.some(LY.isTpl)) await LY.runCommand('套用卡拉OK模板()', { quiet: true });
        showToUser('放入 ASS 字幕（' + d.events.length + ' 行）');
        return { lines: d.events.length };
      }
      case 'export_subtitle': { needSong(); const r = await LY.Export.saveFile(a.format || 'ass', { folder: a.folder || '' }); showToUser('輸出字幕檔'); return r; }
      case 'export_video': {
        needSong();
        const pv = S.doc.preview || {};
        const r = await LY.Export.renderVideo({ bg: a.background || (pv.bg === 'image' ? 'image' : (S.proj.media_info || {}).kind === 'video' ? 'video' : 'color'), image: pv.image, color: a.color || pv.color, size: a.size, quality: a.quality, background: true });
        showToUser('開始輸出 KTV 影片…');
        return Object.assign({ note: '背景輸出中，用 render_status 查進度' }, r);
      }
      default: throw new Error('畫面不認得這個工具：' + tool);
    }
  }
  M.handle = handle;

  // ------------------------------------------------------------ 設定對話框
  M.configDialog = async function () {
    if (LY.LOCAL) return LY.toast('線上版沒有 MCP，請用電腦版', 'err');
    let c;
    try { c = await LY.api('mcp_config', {}); } catch (e) { return LY.err(e); }
    const body = h('div', {},
      h('p', {}, '讓 Claude 等支援 MCP 的 AI 助理，直接用「函數名稱」幫您做字幕：例如跟 Claude 說「幫我把這首歌做成粉紅色彈跳的卡拉OK，再輸出影片」，它會呼叫本程式的 apply_effect、export_video…，您會在預覽畫面直接看到動畫。'),
      h('div', { class: 'sec-h' }, '① Claude 桌面版'),
      h('p', { class: 'hint', style: { padding: 0 } }, c.claude_desktop_exists ? '偵測到 Claude 桌面版。按下面按鈕會把設定加到：' + c.claude_desktop + '（原本的設定會先備份）。加好後請重新開啟 Claude。' : '沒有偵測到 Claude 桌面版；安裝後再回來按，或把下面的設定手動加進 claude_desktop_config.json。'),
      h('button', { class: 'btn primary', disabled: !LY.can('SYS', 2), onclick: async () => { try { await LY.api('mcp_config', { install: 'claude_desktop' }); LY.toast('已加入 Claude 桌面版設定，請重新開啟 Claude', 'ok'); } catch (e) { LY.err(e); } } }, '🔌 加到 Claude 桌面版'),
      h('div', { class: 'sec-h' }, '② Claude Code（命令列）'), h('div', { class: 'code' }, c.claude_code),
      h('div', { class: 'sec-h' }, '③ 其他 MCP 用戶端（設定片段）'), h('div', { class: 'code' }, c.snippet),
      h('div', { class: 'sec-h' }, '可以用的工具'), h('p', { class: 'hint', style: { padding: 0 } }, 'app_status、list_songs、open_song、new_song_from_file、get_song、set_lyrics、transcribe、fine_tune_timing、split_syllables、list_effects、apply_effect、remove_effects、run_function、set_style、play、preview_frame（回傳畫面截圖）、get_ass、set_ass、export_subtitle、export_video'),
      h('p', { class: 'hint', style: { padding: 0 } }, '安全：MCP 只能連到這台電腦上開著、並且已經登入的本程式，權限和登入的人相同。'));
    LY.dialog({ title: '🤖 AI 助理（MCP）設定', width: '720px', body, buttons: [{ label: '關閉', primary: true, value: true }] });
  };
})();
