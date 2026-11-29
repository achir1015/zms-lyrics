/* AI 分離人聲（背景執行緒）：UVR5 的 MDX-Net「Kim_Vocal_2」模型，用 onnxruntime-web 只在處理器上跑（不用顯示卡）。
 * 流程和 UVR 相同：整首歌切成約 5.9 秒一段 → STFT（n_fft 7680、hop 1024）→ 模型估計人聲頻譜 → iSTFT 還原 → 接起來。
 * 輸入：主執行緒用 decodeAudioData 解好的 44.1kHz 左右聲道；輸出：22.05kHz 單聲道純人聲（Float32Array）。
 * 有跨來源隔離（crossOriginIsolated）時用多執行緒，大約快 4 倍；沒有就單執行緒（比較慢但一樣能用）。 */
const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const MODEL_URL = 'https://huggingface.co/diarizeapp/uvr-kim-vocal-2/resolve/main/Kim_Vocal_2.onnx';
const MODEL_BYTES = 66759214;
const NFFT = 7680, HOP = 1024, DF = 3072, DT = 256;
const CH = HOP * (DT - 1);                 // 每段樣本數（center=True 時剛好 256 格）
const TRIM = NFFT / 2, GEN = CH - 2 * TRIM;  // 每段頭尾各丟掉 TRIM，實際產生 GEN 個樣本

let cancelled = false;
const post = (m, t) => self.postMessage(m, t || []);
self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.type === 'cancel') { cancelled = true; return; }
  if (m.type !== 'run') return;
  cancelled = false;
  try { await run(m); } catch (err) { post({ type: 'error', error: String((err && err.message) || err) }); }
};

// ------------------------------------------------------------ 模型（第一次下載後存在 Cache Storage）
async function loadModel() {
  let cache = null;
  try { cache = await caches.open('zms-models'); } catch (e) { /* 不能快取就每次下載 */ }
  const hit = cache && (await cache.match(MODEL_URL));
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error('下載人聲分離模型失敗（HTTP ' + res.status + '），請確認網路');
  const total = +res.headers.get('content-length') || MODEL_BYTES;
  const reader = res.body.getReader(), parts = [];
  let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (got - last > 512 * 1024) { last = got; post({ type: 'download', pct: Math.min(99.5, (got / total) * 100) }); }
    if (cancelled) throw new Error('cancelled');
  }
  const blob = new Blob(parts);
  if (cache) await cache.put(MODEL_URL, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => 0);
  return new Uint8Array(await blob.arrayBuffer());
}

// ------------------------------------------------------------ 混合基數 FFT（7680 = 4⁴ × 2 × 3 × 5）
function makeFFT(N) {
  const fac = [];
  let r = N;
  for (const p of [4, 2, 3, 5]) while (r % p === 0) { fac.push(p); r /= p; }
  if (r !== 1) throw new Error('FFT 長度不支援：' + N);
  const cr = new Float64Array(N), ci = new Float64Array(N);
  for (let k = 0; k < N; k++) { cr[k] = Math.cos((2 * Math.PI * k) / N); ci[k] = -Math.sin((2 * Math.PI * k) / N); }
  const tR = new Float64Array(8), tI = new Float64Array(8);
  // 由 x[off + q*stride] 算出長度 n 的 DFT，寫到 o[oo .. oo+n)
  function rec(xr, xi, off, stride, n, or, oi, oo, f) {
    const p = fac[f], m = n / p;
    if (m === 1) {
      const s = N / p;
      for (let u = 0; u < p; u++) {
        let sr = 0, si = 0;
        for (let q = 0; q < p; q++) {
          const a = xr[off + q * stride], b = xi[off + q * stride], w = ((q * u) % p) * s;
          sr += a * cr[w] - b * ci[w]; si += a * ci[w] + b * cr[w];
        }
        or[oo + u] = sr; oi[oo + u] = si;
      }
      return;
    }
    for (let q = 0; q < p; q++) rec(xr, xi, off + q * stride, stride * p, m, or, oi, oo + q * m, f + 1);
    const step = N / n, s = N / p;
    for (let k = 0; k < m; k++) {
      for (let q = 0; q < p; q++) {
        const a = or[oo + q * m + k], b = oi[oo + q * m + k], w = (q * k * step) % N;
        tR[q] = a * cr[w] - b * ci[w]; tI[q] = a * ci[w] + b * cr[w];
      }
      if (p === 2) {
        or[oo + k] = tR[0] + tR[1]; oi[oo + k] = tI[0] + tI[1];
        or[oo + m + k] = tR[0] - tR[1]; oi[oo + m + k] = tI[0] - tI[1];
      } else if (p === 4) {
        const a0r = tR[0] + tR[2], a0i = tI[0] + tI[2], a1r = tR[0] - tR[2], a1i = tI[0] - tI[2];
        const b0r = tR[1] + tR[3], b0i = tI[1] + tI[3], b1r = tR[1] - tR[3], b1i = tI[1] - tI[3];
        or[oo + k] = a0r + b0r; oi[oo + k] = a0i + b0i;
        or[oo + m + k] = a1r + b1i; oi[oo + m + k] = a1i - b1r;          // ×(-i)
        or[oo + 2 * m + k] = a0r - b0r; oi[oo + 2 * m + k] = a0i - b0i;
        or[oo + 3 * m + k] = a1r - b1i; oi[oo + 3 * m + k] = a1i + b1r;  // ×(+i)
      } else {
        for (let u = 0; u < p; u++) {
          let sr = 0, si = 0;
          for (let q = 0; q < p; q++) { const w = ((q * u) % p) * s; sr += tR[q] * cr[w] - tI[q] * ci[w]; si += tR[q] * ci[w] + tI[q] * cr[w]; }
          or[oo + u * m + k] = sr; oi[oo + u * m + k] = si;
        }
      }
    }
  }
  const oR = new Float64Array(N), oI = new Float64Array(N);
  // 正轉換：結果放在 oR/oI（下一次呼叫會覆蓋）
  return function fft(xr, xi) { rec(xr, xi, 0, 1, N, oR, oI, 0, 0); return [oR, oI]; };
}

// ------------------------------------------------------------ 主流程
async function run(m) {
  const L = m.left, R = m.right || m.left, n = L.length;
  const t0 = Date.now();
  post({ type: 'stage', text: '準備模型…' });
  const bytes = await loadModel();
  post({ type: 'download', pct: 100 });
  const ort = await import(ORT_BASE + 'ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = ORT_BASE;
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)) : 1;
  ort.env.wasm.numThreads = threads;
  const sess = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const inName = sess.inputNames[0], outName = sess.outputNames[0];
  post({ type: 'stage', text: '分離人聲中…', threads });

  const fft = makeFFT(NFFT);
  const win = new Float64Array(NFFT);
  for (let i = 0; i < NFFT; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT);    // periodic hann
  const xr = new Float64Array(NFFT), xi = new Float64Array(NFFT);
  const spec = new Float32Array(4 * DF * DT);
  const segL = new Float32Array(CH), segR = new Float32Array(CH);
  const accL = new Float64Array(CH), accR = new Float64Array(CH), env = new Float64Array(CH);
  const out = new Float32Array(Math.ceil(n / 2));
  const chunks = Math.ceil(n / GEN);
  const P = DF * DT;

  for (let c = 0; c < chunks; c++) {
    if (cancelled) throw new Error('cancelled');
    const pos = c * GEN;                         // 這一段產生的聲音在原曲的位置
    // 取 mix_p[pos : pos+CH]，mix_p = TRIM 個 0 ＋ 原曲 ＋ 0
    for (let i = 0; i < CH; i++) { const j = pos - TRIM + i; segL[i] = j >= 0 && j < n ? L[j] : 0; segR[i] = j >= 0 && j < n ? R[j] : 0; }
    // STFT（center、reflect）：左聲道放實部、右聲道放虛部，一次 FFT 算兩個聲道
    for (let t = 0; t < DT; t++) {
      const st = t * HOP - NFFT / 2;
      for (let i = 0; i < NFFT; i++) {
        let j = st + i;
        if (j < 0) j = -j; else if (j >= CH) j = 2 * (CH - 1) - j;
        xr[i] = segL[j] * win[i]; xi[i] = segR[j] * win[i];
      }
      const [Zr, Zi] = fft(xr, xi);
      for (let k = 0; k < DF; k++) {
        const nk = k === 0 ? 0 : NFFT - k, o = k * DT + t;
        spec[o] = (Zr[k] + Zr[nk]) / 2;          // 左 實
        spec[P + o] = (Zi[k] - Zi[nk]) / 2;      // 左 虛
        spec[2 * P + o] = (Zi[k] + Zi[nk]) / 2;  // 右 實
        spec[3 * P + o] = (Zr[nk] - Zr[k]) / 2;  // 右 虛
      }
    }
    const res = await sess.run({ [inName]: new ort.Tensor('float32', spec, [1, 4, DF, DT]) });
    const v = res[outName].data;
    // iSTFT：把左右人聲頻譜合成一個複數頻譜，反轉換後實部＝左、虛部＝右
    accL.fill(0); accR.fill(0); env.fill(0);
    for (let t = 0; t < DT; t++) {
      for (let k = 0; k < NFFT; k++) { xr[k] = 0; xi[k] = 0; }
      for (let k = 0; k < DF; k++) {
        const o = k * DT + t;
        const a = v[o], b = v[P + o], cc = v[2 * P + o], d = v[3 * P + o];       // 左 a+ib、右 c+id
        // Z[k] = 左 + i·右；Z[N-k] = conj(左) + i·conj(右)。反轉換用 conj(FFT(conj(Z)))/N
        xr[k] = a - d; xi[k] = -(b + cc);
        if (k > 0) { xr[NFFT - k] = a + d; xi[NFFT - k] = -(cc - b); }
      }
      const [Yr, Yi] = fft(xr, xi);
      const st = t * HOP - NFFT / 2;
      for (let i = 0; i < NFFT; i++) {
        const j = st + i;
        if (j < 0 || j >= CH) continue;
        const w = win[i];
        accL[j] += (Yr[i] / NFFT) * w; accR[j] += (-Yi[i] / NFFT) * w; env[j] += w * w;
      }
    }
    // 留中間 GEN 個樣本，混成單聲道、降到 22.05kHz
    for (let i = TRIM; i < CH - TRIM; i += 2) {
      const j = pos + (i - TRIM);
      if (j >= n) break;
      const e0 = env[i] > 1e-8 ? env[i] : 1, e1 = env[i + 1] > 1e-8 ? env[i + 1] : 1;
      out[j >> 1] = 0.25 * (accL[i] / e0 + accR[i] / e0 + accL[i + 1] / e1 + accR[i + 1] / e1);
    }
    const el = (Date.now() - t0) / 1000;
    post({ type: 'progress', done: c + 1, total: chunks, pct: ((c + 1) / chunks) * 100, eta: Math.round((el / (c + 1)) * (chunks - c - 1)) });
  }
  post({ type: 'done', sr: 22050, data: out, threads, sec: Math.round((Date.now() - t0) / 1000) }, [out.buffer]);
}
