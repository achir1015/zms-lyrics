-- 資料助秘歌詞字幕編輯：Aegisub 自動化環境相容層（給 fengari／Lua 5.3 執行 Aegisub 原版 kara-templater 與網路下載的特效範本）
-- 開發：吳玉柱 先生 與 Claude AI Opus 5.5
-- 對應 Aegisub 3.x 的 aegisub.* 函式、aegisub.util、aegisub.unicode；並補上 LuaJIT（Lua 5.1）的舊寫法。

-- ===== Lua 5.1／LuaJIT 相容 =====
unpack = unpack or table.unpack
loadstring = loadstring or function(s, name) return load(s, name, "t") end
function setfenv(fn, env)
  local i = 1
  while true do
    local name = debug.getupvalue(fn, i)
    if name == "_ENV" then
      debug.upvaluejoin(fn, i, (function() return env end), 1)
      break
    elseif not name then
      break
    end
    i = i + 1
  end
  return fn
end
function getfenv(fn) return _G end
math.mod = math.mod or math.fmod
math.pow = math.pow or function(a, b) return a ^ b end
math.atan2 = math.atan2 or function(y, x) return math.atan(y, x) end
math.log10 = math.log10 or function(x) return math.log(x, 10) end
math.ldexp = math.ldexp or function(m, e) return m * 2.0 ^ e end
math.cosh = math.cosh or function(x) return (math.exp(x) + math.exp(-x)) / 2 end
math.sinh = math.sinh or function(x) return (math.exp(x) - math.exp(-x)) / 2 end
table.getn = table.getn or function(t) return #t end
table.maxn = table.maxn or function(t) local m = 0 for k in pairs(t) do if type(k) == "number" and k > m then m = k end end return m end
string.gfind = string.gfind or string.gmatch
do  -- math.random(m, n) 在 5.3 要整數參數；舊範本常傳小數
  local r = math.random
  math.random = function(m, n)
    if m == nil then return r() end
    if n == nil then return r(math.floor(m + 0.5)) end
    m, n = math.floor(m + 0.5), math.floor(n + 0.5)
    if m > n then m, n = n, m end
    return r(m, n)
  end
end
do  -- string.format("%d", 1.5) 在 5.3 會出錯；LuaJIT 會截斷
  local f = string.format
  string.format = function(fmt, ...)
    local args = table.pack(...)
    local i = 0
    for spec in tostring(fmt):gmatch("%%[-+ #0]*%d*%.?%d*([%a%%])") do
      if spec ~= "%" then
        i = i + 1
        if (spec == "d" or spec == "i" or spec == "x" or spec == "X" or spec == "o" or spec == "c") and type(args[i]) == "number" then
          args[i] = math.floor(args[i] + (args[i] >= 0 and 0 or 0))
          if math.type(args[i]) == "float" then args[i] = math.tointeger(args[i]) or 0 end
        end
      end
    end
    return f(fmt, table.unpack(args, 1, args.n))
  end
end

-- ===== aegisub.unicode =====
unicode = {}
function unicode.charwidth(s, i)
  local b = s:byte(i or 1)
  if not b then return 1 elseif b < 128 then return 1 elseif b < 224 then return 2 elseif b < 240 then return 3 else return 4 end
end
function unicode.chars(s)
  local curchar, i = 0, 1
  return function()
    if i > #s then return nil end
    local j = i
    curchar = curchar + 1
    i = i + unicode.charwidth(s, i)
    return s:sub(j, i - 1), curchar
  end
end
function unicode.len(s) local n = 0 for _ in unicode.chars(s) do n = n + 1 end return n end
function unicode.codepoint(s)
  local b = s:byte(1)
  if b < 128 then return b end
  local res, w
  if b < 224 then res, w = b - 192, 2 elseif b < 240 then res, w = b - 224, 3 else res, w = b - 240, 4 end
  for i = 2, w do res = res * 64 + s:byte(i) - 128 end
  return res
end
unicode.to_upper_case = string.upper
unicode.to_lower_case = string.lower
unicode.to_fold_case = string.lower

-- ===== aegisub.util =====
local util = {}
function util.copy(tbl) local r = {} for k, v in pairs(tbl) do r[k] = v end return r end
function util.deep_copy(tbl)
  local seen = {}
  local function copy(val)
    if type(val) ~= "table" then return val end
    if seen[val] then return seen[val] end
    local r = {}
    seen[val] = r
    for k, v in pairs(val) do r[k] = copy(v) end
    return r
  end
  return copy(tbl)
end
function util.ass_color(r, g, b) return string.format("&H%02X%02X%02X&", math.floor(b), math.floor(g), math.floor(r)) end
function util.ass_alpha(a) return string.format("&H%02X&", math.floor(a)) end
function util.ass_style_color(r, g, b, a) return string.format("&H%02X%02X%02X%02X", math.floor(a), math.floor(b), math.floor(g), math.floor(r)) end
function util.extract_color(s)
  local a, b, g, r = s:match("&H(%x%x)(%x%x)(%x%x)(%x%x)")
  if a then return tonumber(r, 16), tonumber(g, 16), tonumber(b, 16), tonumber(a, 16) end
  b, g, r = s:match("&H(%x%x)(%x%x)(%x%x)&")
  if b then return tonumber(r, 16), tonumber(g, 16), tonumber(b, 16), 0 end
  a = s:match("&H(%x%x)&")
  if a then return 0, 0, 0, tonumber(a, 16) end
  r, g, b, a = s:match("#(%x%x)(%x?%x?)(%x?%x?)(%x?%x?)")
  if r then return tonumber(r, 16), tonumber(g, 16) or 0, tonumber(b, 16) or 0, tonumber(a, 16) or 0 end
end
function util.alpha_from_style(s) return util.ass_alpha(select(4, util.extract_color(s))) end
function util.color_from_style(s) local r, g, b = util.extract_color(s) return util.ass_color(r or 0, g or 0, b or 0) end
function util.clamp(v, mn, mx) if v < mn then return mn elseif v > mx then return mx else return v end end
function util.interpolate(p, mn, mx) if p <= 0 then return mn elseif p >= 1 then return mx else return p * (mx - mn) + mn end end
function util.interpolate_color(p, a, b)
  local r1, g1, b1 = util.extract_color(a)
  local r2, g2, b2 = util.extract_color(b)
  return util.ass_color(util.interpolate(p, r1, r2), util.interpolate(p, g1, g2), util.interpolate(p, b1, b2))
end
function util.interpolate_alpha(p, a, b) return util.ass_alpha(util.interpolate(p, select(4, util.extract_color(a)), select(4, util.extract_color(b)))) end
function util.HSV_to_RGB(H, S, V)
  local r, g, b = 0, 0, 0
  if S == 0 then
    r = util.clamp(V * 255, 0, 255); g = r; b = r
  else
    H = math.abs(H) % 360
    local Hi = math.floor(H / 60)
    local f = H / 60.0 - Hi
    local p, q, t = V * (1 - S), V * (1 - f * S), V * (1 - (1 - f) * S)
    if Hi == 0 then r, g, b = V, t, p elseif Hi == 1 then r, g, b = q, V, p elseif Hi == 2 then r, g, b = p, V, t
    elseif Hi == 3 then r, g, b = p, q, V elseif Hi == 4 then r, g, b = t, p, V else r, g, b = V, p, q end
    r, g, b = r * 255, g * 255, b * 255
  end
  return r, g, b
end
function util.HSL_to_RGB(H, S, L)
  local r, g, b
  H = math.abs(H) % 360
  S = util.clamp(S, 0, 1); L = util.clamp(L, 0, 1)
  if S == 0 then r, g, b = L, L, L
  else
    local Q = L < 0.5 and L * (1.0 + S) or L + S - (L * S)
    local P = 2.0 * L - Q
    local Hk = H / 360
    local Tr, Tg, Tb
    if Hk < 1 / 3 then Tr, Tg, Tb = Hk + 1 / 3, Hk, Hk + 2 / 3
    elseif Hk > 2 / 3 then Tr, Tg, Tb = Hk - 2 / 3, Hk, Hk - 1 / 3
    else Tr, Tg, Tb = Hk + 1 / 3, Hk, Hk - 1 / 3 end
    local function comp(T)
      if T < 1 / 6 then return P + ((Q - P) * 6.0 * T)
      elseif T < 1 / 2 then return Q
      elseif T < 2 / 3 then return P + ((Q - P) * (2 / 3 - T) * 6.0)
      else return P end
    end
    r, g, b = comp(Tr), comp(Tg), comp(Tb)
  end
  return math.floor(r * 255 + 0.5), math.floor(g * 255 + 0.5), math.floor(b * 255 + 0.5)
end
function util.trim(s) return (s:gsub("^%s*(.-)%s*$", "%1")) end
function util.headtail(s) local a, b, head, tail = s:find("(.-)%s+(.*)") if a then return head, tail else return s, "" end end
function util.words(s) return function() if s == "" then return nil end local h, t = util.headtail(s) s = t return h end end

table.copy = util.copy
copy_line = util.copy
table.copy_deep = util.deep_copy
ass_color = util.ass_color
ass_alpha = util.ass_alpha
ass_style_color = util.ass_style_color
extract_color = util.extract_color
alpha_from_style = util.alpha_from_style
color_from_style = util.color_from_style
HSV_to_RGB = util.HSV_to_RGB
HSL_to_RGB = util.HSL_to_RGB
clamp = util.clamp
interpolate = util.interpolate
interpolate_color = util.interpolate_color
interpolate_alpha = util.interpolate_alpha
string.headtail = util.headtail
string.trim = util.trim
string.words = util.words

package.preload["aegisub.util"] = function() return util end
package.preload["aegisub.unicode"] = function() return unicode end
package.preload["unicode"] = function() return unicode end
package.preload["utils"] = function() return util end

-- ===== aegisub.* =====
aegisub = { lua_automation_version = 4 }
aegisub.gettext = function(s) return s end
aegisub.debug = {
  out = function(level, fmt, ...)
    if type(level) ~= "number" then return aegisub.debug.out(2, level, fmt, ...) end
    if level <= 2 then
      local ok, msg = pcall(string.format, tostring(fmt), ...)
      __log(ok and msg or tostring(fmt))
    end
  end
}
aegisub.log = function(level, fmt, ...)
  if type(level) ~= "number" then return aegisub.debug.out(2, level, fmt, ...) end
  return aegisub.debug.out(level, fmt, ...)
end
aegisub.progress = {
  set = function() end, task = function() end, title = function() end,
  is_cancelled = function() return false end,
}
aegisub.cancel = function() error("__ZMS_CANCELLED__") end
aegisub.register_macro = function() end
aegisub.register_filter = function() end
aegisub.set_undo_point = function() end
aegisub.video_size = function() return nil end
aegisub.frame_from_ms = function() return nil end
aegisub.ms_from_frame = function() return nil end
aegisub.decode_path = function(p) return p end
aegisub.project_properties = function() return {} end
aegisub.text_extents = function(style, text)
  local w, h, d, e = __text_extents(style.fontname or "Arial", style.fontsize or 20, style.bold and 1 or 0, style.italic and 1 or 0,
    style.scale_x or 100, style.scale_y or 100, style.spacing or 0, tostring(text or ""))
  return w, h, d, e
end

-- 對應 Aegisub C++ 的 parse_karaoke_data：kara[0]＝第一個 \k 之前的文字；kara[1..n]＝每個 \k 音節
aegisub.parse_karaoke_data = function(line)
  local res = {}
  local cur = { duration = 0, start_time = 0, end_time = 0, tag = "", text = "", text_stripped = "" }
  res[0] = cur
  local n, t, pos, text = 0, 0, 1, line.text or ""
  while pos <= #text do
    local b = text:find("{", pos, true)
    if not b then
      local s = text:sub(pos)
      cur.text = cur.text .. s
      cur.text_stripped = cur.text_stripped .. s
      break
    end
    if b > pos then
      local s = text:sub(pos, b - 1)
      cur.text = cur.text .. s
      cur.text_stripped = cur.text_stripped .. s
    end
    local e = text:find("}", b, true) or #text
    local block = text:sub(b + 1, e - 1)
    local kp = block:find("\\[kK][fo]?[%d%.]")
    if not kp then
      cur.text = cur.text .. "{" .. block .. "}"
    else
      local before = block:sub(1, kp - 1)
      if before ~= "" then cur.text = cur.text .. "{" .. before .. "}" end
      local rest = block:sub(kp)
      while true do
        local tag, num, after = rest:match("^\\([kK][fo]?)([%d%.]+)(.*)$")
        if not tag then break end
        local d = (tonumber(num) or 0) * 10
        if tag == "K" then tag = "kf" end
        n = n + 1
        cur = { duration = d, start_time = t, end_time = t + d, tag = tag, text = "", text_stripped = "" }
        res[n] = cur
        t = t + d
        local nk = after:find("\\[kK][fo]?[%d%.]")
        local other = nk and after:sub(1, nk - 1) or after
        if other ~= "" then cur.text = "{" .. other .. "}" end
        if not nk then break end
        rest = after:sub(nk)
      end
    end
    pos = e + 1
  end
  return res
end

function include(name)
  local src = __include(name)
  if not src then error("找不到 include 檔案：" .. tostring(name)) end
  local f, err = load(src, "@" .. name, "t")
  if not f then error(err) end
  return f()
end

-- 字幕檔（subs）：和 Aegisub 一樣的用法——subs[i] 讀寫、subs[0]=x 加在最後、subs[-i]=x 插在第 i 行前、
-- subs.append／insert／delete／deleterange、subs.script_resolution()
function __make_subs(arr, resx, resy)
  local api = {}
  api.append = function(...) for _, l in ipairs({...}) do arr[#arr + 1] = l end end
  api.insert = function(i, ...) for k, l in ipairs({...}) do table.insert(arr, i + k - 1, l) end end
  api.delete = function(...)
    local idx = {...}
    if type(idx[1]) == "table" then idx = idx[1] end
    table.sort(idx, function(a, b) return a > b end)
    for _, i in ipairs(idx) do table.remove(arr, i) end
  end
  api.deleterange = function(a, b) for i = b, a, -1 do table.remove(arr, i) end end
  api.script_resolution = function() return resx or 384, resy or 288 end
  return setmetatable({}, {
    __index = function(_, k) if type(k) == "number" then return arr[k] end return api[k] end,
    __newindex = function(_, k, v)
      if type(k) ~= "number" then api[k] = v return end
      if k < 0 then table.insert(arr, -k, v)
      elseif k == 0 then arr[#arr + 1] = v
      elseif v == nil then table.remove(arr, k)
      else arr[k] = v end
    end,
    __len = function() return #arr end,
  })
end

-- 套用後把字幕行與樣式轉成文字交給 JavaScript（欄位以 \31 分隔、行以 \30 分隔）
function __dump_subs(subs)
  local out = {}
  local function s(v) if v == nil then return "" end if type(v) == "boolean" then return v and "1" or "0" end return tostring(v) end
  for i = 1, #subs do
    local l = subs[i]
    if l.class == "dialogue" then
      out[#out + 1] = table.concat({ "D", s(l.comment), s(l.layer), s(math.floor((l.start_time or 0) + 0.5)), s(math.floor((l.end_time or 0) + 0.5)),
        s(l.style), s(l.actor), s(l.margin_l), s(l.margin_r), s(l.margin_t), s(l.effect), s(l.text), s(l.__id) }, "\31")
    elseif l.class == "style" then
      out[#out + 1] = table.concat({ "S", s(l.name), s(l.fontname), s(l.fontsize), s(l.color1), s(l.color2), s(l.color3), s(l.color4),
        s(l.bold), s(l.italic), s(l.underline), s(l.strikeout), s(l.scale_x), s(l.scale_y), s(l.spacing), s(l.angle), s(l.borderstyle),
        s(l.outline), s(l.shadow), s(l.align), s(l.margin_l), s(l.margin_r), s(l.margin_t), s(l.encoding) }, "\31")
    end
  end
  return table.concat(out, "\30")
end
