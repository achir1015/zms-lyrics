# Aegisub 3.5.1 內定功能清單（逆向擷取）

來源：官方簽章安裝檔 Aegisub-3.5.1-x64.exe（Inno Setup 6.7.0，Authenticode 簽章者 Ryan Lucia，SHA-256 a1c6e03f…3053，REA evidence ev_b25da16e…0561）→ 解出 aegisub.exe（65 MB）內嵌的 default_menu／default_hotkey／default_toolbar／default_config JSON；翻譯取自 locale/zh_TW/aegisub.mo（1504 條）。

- 選單群組 18 組；命令名稱（字串表）247 個；快捷鍵情境：Always、Audio、Default、Styling Assistant、Subtitle Edit Box、Subtitle Grid、Translation Assistant、Video

## 檔案（File）
- `subtitle/new` ⌨ Ctrl-N
- `subtitle/open` ⌨ Ctrl-O
- `subtitle/open/charset`
- `subtitle/open/video`
- `subtitle/open/autosave`
- `subtitle/save` ⌨ Ctrl-S / F2
- `subtitle/save/as` ⌨ Ctrl-Shift-S
- `tool/export`
- `subtitle/properties`
- `subtitle/attachment`
- `tool/font_collector`
- `app/new_window`
- `app/exit` ⌨ Ctrl-Q

## 編輯（Edit）
- `edit/undo` ⌨ Ctrl-Z
- `edit/redo` ⌨ Ctrl-Y
- `edit/line/cut` ⌨ Ctrl-X
- `edit/line/copy` ⌨ Ctrl-C
- `edit/line/paste` ⌨ Ctrl-V
- `edit/line/paste/over` ⌨ Ctrl-Shift-V
- `subtitle/find` ⌨ Ctrl-F
- `subtitle/find/next` ⌨ F3
- `edit/find_replace` ⌨ Ctrl-H

## 字幕（Subtitle）
- `tool/style/manager`
- `tool/style/assistant`
- `tool/translation_assistant`
- `tool/resampleres`
- `subtitle/spellcheck`
- **插入行**（Insert Lines）
  - `subtitle/insert/before`
  - `subtitle/insert/after`
  - `subtitle/insert/before/videotime`
  - `subtitle/insert/after/videotime`
- `edit/line/duplicate`
- `edit/line/split/before` ⌨ Ctrl-D
- `edit/line/split/after` ⌨ Ctrl-Shift-D
- `edit/line/delete` ⌨ Ctrl-Delete
- **合併行**（Join Lines）
  - `edit/line/join/concatenate`
  - `edit/line/join/keep_first`
  - `edit/line/join/as_karaoke`
- `edit/line/recombine`
- `edit/line/split/by_karaoke`
- **排序所有行**（Sort All Lines）
  - `grid/sort/start`
  - `grid/sort/end`
  - `grid/sort/style`
  - `grid/sort/actor`
  - `grid/sort/effect`
  - `grid/sort/layer`
- **排序選擇行**（Sort Selected Lines）
  - `grid/sort/start/selected`
  - `grid/sort/end/selected`
  - `grid/sort/style/selected`
  - `grid/sort/actor/selected`
  - `grid/sort/effect/selected`
  - `grid/sort/layer/selected`
- `grid/swap`
- `tool/line/select`
- `subtitle/select/all` ⌨ Ctrl-A

## 計時（Timing）
- `time/shift` ⌨ Ctrl-I
- `tool/time/postprocess`
- `tool/time/kanji`
- `time/snap/start_video` ⌨ Ctrl-3
- `time/snap/end_video` ⌨ Ctrl-4
- `time/snap/scene` ⌨ Ctrl-5
- `time/frame/current` ⌨ Ctrl-6
- **使時間連續**（Make Times Continuous）
  - `time/continuous/start`
  - `time/continuous/end`

## 視訊（Video）
- `video/open`
- `video/close`
- `video/open/dummy`
- `video/details`
- `timecode/open`
- `timecode/save`
- `timecode/close`
- `keyframe/open`
- `keyframe/save`
- `keyframe/close`
- `video/detach`
- **設定縮放**（Set Zoom）
  - `video/zoom/50`
  - `video/zoom/100`
  - `video/zoom/200`
- **更改長寬比**（Override AR）
  - `video/aspect/default`
  - `video/aspect/full`
  - `video/aspect/wide`
  - `video/aspect/cinematic`
  - `video/aspect/custom`
- `video/show_overscan`
- `video/reset_pan`
- `video/jump` ⌨ Ctrl-G
- `video/jump/start` ⌨ Ctrl-1
- `video/jump/end` ⌨ Ctrl-2

## 音訊（Audio）
- `audio/open`
- `audio/open/video`
- `audio/close`
- `audio/view/spectrum`
- `audio/view/waveform`
- `audio/open/blank`
- `audio/open/noise`

## 自動化（Automation）
- （動態：自動化腳本巨集清單）

## 檢視（View）
- `app/language`
- `app/options` ⌨ Alt-O
- `app/display/subs`
- `app/display/video_subs`
- `app/display/audio_subs`
- `app/display/full`
- `grid/tags/show`
- `grid/tags/simplify`
- `grid/tags/hide`
- `app/toggle/toolbar`

## 幫助（Help）
- `help/contents` ⌨ F1
- `help/website`
- `help/bugs`
- `help/irc`
- `app/updates`
- `app/about`
- `app/log`

## 右鍵選單（字幕格）

- `subtitle/insert/before`（插入(之前I)）
- `subtitle/insert/after`（插入(之後)）
- `subtitle/insert/before/videotime`（以視訊時間插入(之前)）
- `subtitle/insert/after/videotime`（以視訊時間插入(之後)）
- `edit/line/duplicate`
- `edit/line/split/before` ⌨ Ctrl-D
- `edit/line/split/after` ⌨ Ctrl-Shift-D
- `grid/swap`
- `edit/line/join/concatenate`（合併 (連接J)）
- `edit/line/join/keep_first`（合併 (保留首行)）
- `edit/line/join/as_karaoke`（合併 (視為卡拉OK)）
- `time/continuous/start`（使時間連續 (更改開始時間M)）
- `time/continuous/end`（使時間連續 (更改結束時間M)）
- `edit/line/recombine`
- `audio/save/clip`
- `edit/line/cut` ⌨ Ctrl-X
- `edit/line/copy` ⌨ Ctrl-C
- `edit/line/paste` ⌨ Ctrl-V
- `edit/line/paste/over` ⌨ Ctrl-Shift-V
- `edit/line/delete` ⌨ Ctrl-Delete

## 工具列

- audio：`time/prev`、`time/next`、`audio/play/selection`、`audio/play/line`、`audio/stop`、``、`audio/play/selection/before`、`audio/play/selection/after`、`audio/play/selection/begin`、`audio/play/selection/end`、`audio/play/to_end`、``、`time/lead/in`、`time/lead/out`、``、`audio/commit`、`audio/go_to`、``、`audio/opt/autocommit`、`audio/opt/autonext`、`audio/opt/autoscroll`、`audio/opt/spectrum`、`app/toggle/global_hotkeys`、``、`audio/karaoke`
- main：`subtitle/new`、`subtitle/open`、`subtitle/save`、``、`video/jump`、`video/zoom/in`、`video/zoom/out`、`video/jump/start`、`video/jump/end`、``、`time/snap/start_video`、`time/snap/end_video`、`subtitle/select/visible`、`time/snap/scene`、`time/frame/current`、``、`tool/style/manager`、`subtitle/properties`、`subtitle/attachment`、`tool/font_collector`、``、`am/meta`、``、`time/shift`、`tool/style/assistant`、`tool/translation_assistant`、`tool/resampleres`、`tool/time/postprocess`、`tool/time/kanji`、`subtitle/spellcheck`、``、`app/options`、`grid/tag/cycle_hiding`
- video：`video/play`、`video/play/line`、`video/stop`、`video/opt/autoscroll`
- visual_tools：`video/tool/cross`、`video/tool/drag`、`video/tool/rotate/z`、`video/tool/rotate/xy`、`video/tool/scale`、`video/tool/clip`、`video/tool/vector_clip`、``、`help/video`

## 全部命令名稱（含選單外的音訊、卡拉OK、視覺工具）

`app/about`, `app/display/audio_subs`, `app/display/full`, `app/display/subs`, `app/display/video_subs`, `app/exit`, `app/language`, `app/log`, `app/new_window`, `app/options`, `app/toggle/global_hotkeys`, `app/toggle/toolbar`, `app/updates`, `audio/close`, `audio/commit`, `audio/commit/default`, `audio/commit/next`, `audio/commit/stay`, `audio/go_to`, `audio/go_to/end`, `audio/go_to/start`, `audio/karaoke`, `audio/mpeg`, `audio/mpegurl`, `audio/open`, `audio/open/blank`, `audio/open/noise`, `audio/open/video`, `audio/opt/autocommit`, `audio/opt/autonext`, `audio/opt/autoscroll`, `audio/opt/spectrum`, `audio/opt/vertical_link`, `audio/play/current`, `audio/play/line`, `audio/play/selection`, `audio/play/selection/after`, `audio/play/selection/before`, `audio/play/selection/begin`, `audio/play/selection/end`, `audio/play/to_end`, `audio/play/toggle`, `audio/player`, `audio/player/dsound`, `audio/player/dsound1`, `audio/save/clip`, `audio/scroll/left`, `audio/scroll/right`, `audio/stop`, `audio/view/spectrum`, `audio/view/waveform`, `audio/x-aac`, `audio/x-mpegurl`, `automation/lua`, `automation/lua/dialog`, `edit/clear`, `edit/clear/text`, `edit/color/outline`, `edit/color/primary`, `edit/color/secondary`, `edit/color/shadow`, `edit/find_replace`, `edit/font`, `edit/insert_original`, `edit/line/copy`, `edit/line/cut`, `edit/line/delete`, `edit/line/duplicate`, `edit/line/duplicate/shift`, `edit/line/duplicate/shift_back`, `edit/line/join/as_karaoke`, `edit/line/join/concatenate`, `edit/line/join/keep_first`, `edit/line/paste`, `edit/line/paste/over`, `edit/line/recombine`, `edit/line/split/after`, `edit/line/split/before`, `edit/line/split/by_karaoke`, `edit/line/split/estimate`, `edit/line/split/preserve`, `edit/line/split/video`, `edit/redo`, `edit/revert`, `edit/style/bold`, `edit/style/italic`, `edit/style/strikeout`, `edit/style/underline`, `edit/undo`, `grid/256`, `grid/line/next`, `grid/line/next/create`, `grid/line/prev`, `grid/move/down`, `grid/move/up`, `grid/sort/actor`, `grid/sort/actor/selected`, `grid/sort/effect`, `grid/sort/effect/selected`, `grid/sort/end`, `grid/sort/end/selected`, `grid/sort/layer`, `grid/sort/layer/selected`, `grid/sort/start`, `grid/sort/start/selected`, `grid/sort/style`, `grid/sort/style/selected`, `grid/swap`, `grid/tag/cycle_hiding`, `grid/tags/hide`, `grid/tags/show`, `grid/tags/simplify`, `help/bugs`, `help/contents`, `help/irc`, `help/video`, `help/website`, `keyframe/close`, `keyframe/open`, `keyframe/save`, `recent/audio`, `recent/audio/`, `recent/keyframe`, `recent/keyframes/`, `recent/subtitle`, `recent/subtitle/`, `recent/timecodes`, `recent/timecodes/`, `recent/video`, `recent/video/`, `subtitle/attachment`, `subtitle/close`, `subtitle/find`, `subtitle/find/next`, `subtitle/insert/after`, `subtitle/insert/after/videotime`, `subtitle/insert/before`, `subtitle/insert/before/videotime`, `subtitle/new`, `subtitle/open`, `subtitle/open/autosave`, `subtitle/open/charset`, `subtitle/open/video`, `subtitle/properties`, `subtitle/provider/libass`, `subtitle/save`, `subtitle/save/as`, `subtitle/select/all`, `subtitle/select/visible`, `subtitle/spellcheck`, `time/continuous/end`, `time/continuous/start`, `time/frame/current`, `time/lead/both`, `time/lead/in`, `time/lead/out`, `time/length/decrease`, `time/length/decrease/shift`, `time/length/increase`, `time/length/increase/shift`, `time/next`, `time/prev`, `time/shift`, `time/snap/end_video`, `time/snap/scene`, `time/snap/start_video`, `time/start/decrease`, `time/start/increase`, `timecode/close`, `timecode/open`, `timecode/save`, `tool/export`, `tool/font_collector`, `tool/line/select`, `tool/resampleres`, `tool/style/assistant`, `tool/style/manager`, `tool/styling_assistant/commit`, `tool/styling_assistant/preview`, `tool/time/kanji`, `tool/time/postprocess`, `tool/translation_assistant`, `tool/translation_assistant/commit`, `tool/translation_assistant/insert_original`, `tool/translation_assistant/next`, `tool/translation_assistant/prev`, `tool/translation_assistant/preview`, `video/aspect/cinematic`, `video/aspect/custom`, `video/aspect/default`, `video/aspect/full`, `video/aspect/wide`, `video/close`, `video/copy_coordinates`, `video/detach`, `video/details`, `video/display`, `video/focus_seek`, `video/frame/copy`, `video/frame/copy/raw`, `video/frame/copy/subs`, `video/frame/next`, `video/frame/next/boundary`, `video/frame/next/keyframe`, `video/frame/next/large`, `video/frame/prev`, `video/frame/prev/boundary`, `video/frame/prev/keyframe`, `video/frame/prev/large`, `video/frame/save`, `video/frame/save/raw`, `video/frame/save/subs`, `video/jump`, `video/jump/end`, `video/jump/start`, `video/open`, `video/open/audio`, `video/open/dummy`, `video/opt/autoscroll`, `video/out/gl`, `video/play`, `video/play/line`, `video/reset_pan`, `video/show_overscan`, `video/stop`, `video/subtitles_provider/cycle`, `video/tool/clip`, `video/tool/cross`, `video/tool/drag`, `video/tool/rotate/xy`, `video/tool/rotate/z`, `video/tool/scale`, `video/tool/vclip/bicubic`, `video/tool/vclip/convert`, `video/tool/vclip/drag`, `video/tool/vclip/freehand`, `video/tool/vclip/freehand_smooth`, `video/tool/vclip/insert`, `video/tool/vclip/line`, `video/tool/vclip/remove`, `video/tool/vector_clip`, `video/x-matroska`, `video/zoom/100`, `video/zoom/200`, `video/zoom/50`, `video/zoom/in`, `video/zoom/out`

## 預設設定的主要分類

App、Audio、Cache、Lead、Snap、Automation、Colour、Schemes、Inactive、Selection、Primary、UI、UI Focused、Icy Blue、Inactive、Selection、Primary、UI、UI Focused、Style Editor、Subtitle Grid、Subtitle、Bold、Underline、Video Dummy、Visual Tools、Limits、Path、Automation、Player、DirectSound、OSS、PortAudio、Provider、FFmpegSource、Avisynth、FFmpegSource、Video、FFmpegSource、Subtitle、Edit Box、Grid
