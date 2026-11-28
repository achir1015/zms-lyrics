// 特效引擎測試（Node）：node tests/engine_test.js [輸出資料夾]
// 每個特效函數都套用一次，檢查沒有錯誤、有產生 fx 行，並輸出 .ass 給 FFmpeg 擷取畫面檢查。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'web', 'js');
for (const f of ['ass.js', 'kara.js', 'templater.js', 'effects.js']) eval(fs.readFileSync(path.join(root, f), 'utf8'));
const LY = globalThis.LY;
const A = LY.ASS, FX = LY.FX, T = LY.Templater;
const out = process.argv[2];
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('✗', m); } };

// 1. ASS 解析／輸出
const sample = `[Script Info]
Title: 測試
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans TC,64,&H00FFFFFF,&H00FF8800,&H00000000,&H80000000,-1,0,0,0,100,100,2,0,1,4,2,2,40,40,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0000,0000,0000,,{\\k50}月{\\k50}亮{\\k60}代{\\k40}表{\\k60}我{\\k40}的心
Dialogue: 0,0:00:05.00,0:00:08.50,Default,,0000,0000,0000,,你問我愛你有多深
Comment: 0,0:00:00.00,0:00:00.00,Default,,0000,0000,0000,template syl,{\\pos($x,$y)}
`;
const doc = A.parse(sample);
ok(doc.events.length === 3, '解析 3 行');
ok(doc.events[0].start === 1000 && doc.events[0].end === 4000, '時間');
ok(A.syllables(doc.events[0].text).length === 6, '音節數 ' + A.syllables(doc.events[0].text).length);
const again = A.parse(A.serialize(doc));
ok(again.events[0].text === doc.events[0].text, '輸出後再解析一致');
ok(A.toHex('&H00FF8800') === '#0088FF', '顏色換算 ' + A.toHex('&H00FF8800'));
ok(A.tagColor('#FF0000') === '&H0000FF&', 'tag 顏色 ' + A.tagColor('#FF0000'));

// 2. 模板引擎（使用者自己寫的模板行）
const r0 = T.apply(doc);
ok(r0.generated === 7, '模板 syl 產生 ' + r0.generated + '（第二行沒有 \k → 整行 1 個音節）');
// Lua 寫法轉換
ok(T.luaToJs('a ~= nil and b or c') === 'a != null && b || c', 'Lua 轉換 ' + T.luaToJs('a ~= nil and b or c'));
const lua = T.luaToJs('function setlayer(newlayer) line.layer = newlayer; return ""; end');
ok(/setlayer = function\(newlayer\)\{/.test(lua) && /\}$/.test(lua.trim()), 'Lua function 轉換 ' + lua);
ok(T.luaToJs('if x > 1 then y = 2 elseif x < 0 then y = 3 else y = 4 end').includes('} else if ('), 'Lua if 轉換');

(async () => {
// 3. 每個特效
const base = A.parse(sample);
base.events = base.events.filter((e) => !e.comment);
if (out) fs.mkdirSync(out, { recursive: true });
for (const e of FX.LIST) {
  try {
    const r = await FX.apply(base, e.name, {});
    ok(r.generated > 0, e.name + ' 沒有產生 fx 行');
    ok(r.lines === 2, e.name + ' 處理行數 ' + r.lines);
    const txt = A.serialize(r.doc);
    ok(!/!\S[^!]*!/.test(r.doc.events.filter((x) => x.effect === 'fx').map((x) => x.text).join('\n')), e.name + ' 有沒換掉的運算式');
    ok(!/\$[a-z]/.test(r.doc.events.filter((x) => x.effect === 'fx').map((x) => x.text).join('\n')), e.name + ' 有沒換掉的變數');
    if (out) fs.writeFileSync(path.join(out, e.id + '.ass'), txt);
    console.log('✓', e.name.padEnd(6, '　'), '產生', r.generated, '行');
  } catch (err) { fail++; console.log('✗', e.name, err.message); }
}
// 4. 函數指令
const c = FX.parseCommand('彈跳(高度=30, 唱過顏色=紅)');
ok(c.name === '彈跳' && c.args.高度 === 30 && c.args.唱過顏色 === '紅', '指令解析');
const r1 = await FX.run(base, '彈跳（高度＝30，唱過顏色＝粉紅）');
ok(r1.generated > 0 && /&H/.test(r1.doc.events.at(-1).text), '指令執行 ' + r1.msg);
const r2 = await FX.run(r1.doc, '時間平移(秒=1.5)');
ok(r2.doc.events.find((x) => !x.comment || x.effect === 'karaoke').start === 2500, '時間平移');
const r3 = await FX.run(base, '雙語字幕(翻譯="The moon represents my heart\nHow deep is my love")');
ok(r3.doc.events.filter((x) => x.style === '次語言').length === 2, '雙語字幕 ' + r3.msg);
const r4 = await FX.run(base, 'KTV雙行()');
ok(r4.doc.events.filter((x) => x.style === 'KTV上行').length === 1, 'KTV雙行');
const r5 = await FX.run((await FX.apply(base, '經典填色')).doc, '清除特效');
ok(!r5.doc.events.some((x) => x.effect === 'fx' || x.comment), '清除特效');
// 5. 其他格式
ok(A.toLRC((await FX.apply(base, '經典填色')).doc, true).includes('<00:01.00>月'), 'LRC 加強版');
ok(A.fromLRC('[00:01.00]<00:01.00>月<00:01.50>亮<00:02.00>\n[00:03.00]代表').events.length === 2, 'LRC 匯入');
ok(A.fromSRT('1\n00:00:01,000 --> 00:00:02,500\n你好\n世界\n').events[0].text === '你好\\N世界', 'SRT 匯入');
console.log(fail ? '\n失敗 ' + fail + ' 項' : '\n全部通過');
process.exit(fail ? 1 : 0);
})();
