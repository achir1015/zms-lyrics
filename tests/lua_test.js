// Lua 模板引擎測試（Node）：node tests/lua_test.js [輸出.ass]
// 用 fengari 執行 Aegisub 原版 kara-templater.lua，套用網路範本常見的 Lua 寫法。
const fs = require('fs');
const path = require('path');
const web = path.join(__dirname, '..', 'web');
globalThis.window = globalThis;                      // fengari-web 的包裝需要 window
const fengari = require(path.join(web, 'lib', 'fengari', 'fengari-web.js'));
globalThis.fengari = fengari;
for (const f of ['ass.js', 'kara.js', 'templater.js', 'effects.js', 'luafx.js']) eval(fs.readFileSync(path.join(web, 'js', f), 'utf8'));
const LY = globalThis.LY, A = LY.ASS, LF = LY.LuaFX, FX = LY.FX;
LF.readFile = (f) => fs.readFileSync(path.join(web, 'lib', 'aegisub-lua', f), 'utf8').replace(/^﻿/, '');
let fail = 0;
const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) fail++; };

const ass = `[Script Info]
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans TC,56,&H00FFFFFF,&H00FF8800,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,40,40,50,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Comment: 0,0:00:00.00,0:00:00.00,Default,,0000,0000,0000,code once,function setlayer(newlayer) line.layer = newlayer; return ""; end
Comment: 0,0:00:00.00,0:00:00.00,Default,,0000,0000,0000,code line all,ci2 = {0}; cn = _G.unicode.len(orgline.text_stripped:gsub(" ",""))
Comment: 0,0:00:00.00,0:00:00.00,Default,lead-in,0000,0000,0000,template char,!retime("start2syl",-900+(ci2[1])*30,0)!{\\an5\\move(!$center+math.random(-40,40)!,!$middle-60!,$center,$middle,0,300)\\fad(300,0)}!(function() ci2[1] = ci2[1] + 1 return "" end)()!
Comment: 1,0:00:00.00,0:00:00.00,Default,,0000,0000,0000,template noblank,!retime("syl",0,200)!{\\an5\\pos($center,$middle)\\1c&H00CCFF&\\t(0,$dur,\\fscx130\\fscy130)\\t($dur,!$dur+200!,\\fscx100\\fscy100)}!setlayer(2)!
Comment: 1,0:00:00.00,0:00:00.00,Default,snowflowers,0000,0000,0000,template noblank notext loop 2,!retime("syl",-200,500)!{\\an5\\move($center,!$top-40!,!$center+math.random(-30,30)!,!$bottom+30!)\\p1\\bord0\\1c&HFFFFFF&\\fad(100,300)}m 0 -6 l 2 -2 l 6 0 l 2 2 l 0 6 l -2 2 l -6 0 l -2 -2
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0000,0000,0000,,{\\kf50}說{\\kf58}過{\\kf20}的 {\\kf54}走{\\kf53}過{\\kf54}的
Dialogue: 0,0:00:05.00,0:00:08.00,Default,,0000,0000,0000,,{\\kf60}一{\\kf60}轉{\\kf60}身{\\kf60}都{\\kf60}沉{\\kf60}默
`;

(async () => {
  await LF.load();
  const doc = A.parse(ass);
  ok(LF.needsLua(doc), '偵測到需要 Lua 引擎');
  let r;
  try { r = LF.apply(doc); } catch (e) { console.log(e && e.stack ? e.stack : e); fail++; process.exit(1); }
  const fx = r.doc.events.filter((e) => e.effect === 'fx');
  ok(r.lines === 2, '處理 2 句：' + r.lines);
  // char 模板每字 1 行（13 字含空白？noblank 不適用 char 模板）＋ syl 模板 12 個音節 ×1 ＋ 雪花 12×2
  console.log('  產生 fx 行數', fx.length, '紀錄', r.log.join(' | '));
  ok(fx.length >= 12 + 24, '產生足夠的 fx 行');
  ok(!fx.some((e) => /\$[a-z]|!\S/.test(e.text) && !/^m /.test(e.text)), '沒有殘留變數或運算式');
  ok(fx.some((e) => e.layer === 2), 'code once 的 setlayer() 有作用');
  ok(fx.every((e) => !/\.0[,)\\}]/.test(e.text)), '數字沒有多出 .0（與 LuaJIT 一致）');
  const k = r.doc.events.filter((e) => e.effect === 'karaoke' && e.comment);
  ok(k.length === 2, '原句變成註解 karaoke');
  ok(r.doc.events.filter((e) => /^(template|code)/.test(e.effect)).length === 5, '模板行保留');
  console.log('  範例：', fx[0].text.slice(0, 120));
  console.log('  範例：', fx.find((e) => e.layer === 2).text.slice(0, 120));
  // 再套用一次：舊 fx 行會先被清掉，不會重複
  const r2 = LF.apply(r.doc);
  ok(r2.generated === r.generated, '再套用一次數量相同（' + r2.generated + '）');
  if (process.argv[2]) fs.writeFileSync(process.argv[2], A.serialize(r.doc));
  console.log(fail ? '失敗 ' + fail + ' 項' : '全部通過');
  process.exit(fail ? 1 : 0);
})();
