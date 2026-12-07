import { NUM_PAIRS } from './wm_core.js';

export const NOISE_RING_LEN = 16384;
export const NUM_NOISE_BANDS = 32;

export class SpectralStochasticBasisWeb {
  constructor(U_120x120, fs = 48000) {
    this.fs = fs;
    this.U = U_120x120;

    // 1. Orthonormal 32x120 projection from Hodge Curl/Ripple modes (rows 15..118)
    this.P_32x120 = new Float32Array(NUM_NOISE_BANDS * NUM_PAIRS);
    this.stripPan32 = new Float32Array(NUM_NOISE_BANDS);
    for (let b = 0; b < NUM_NOISE_BANDS; b++) {
      const row = Math.min(119, Math.round(15 + (b * 103) / (NUM_NOISE_BANDS - 1)));
      this.P_32x120.set(U_120x120.subarray(row * NUM_PAIRS, (row + 1) * NUM_PAIRS), b * NUM_PAIRS);
      const p = -0.75 + 1.5 * (b / (NUM_NOISE_BANDS - 1));
      this.stripPan32[b] = (b & 1) ? -p : p;
    }

    // 2. 32 Disjoint High-Frequency Spectral Noise Strips (2.4..16.5 kHz) via cascade resonator bank
    this.noiseBands32xL = new Float32Array(NUM_NOISE_BANDS * NOISE_RING_LEN);
    let seed = 909303 | 0;
    const fLo = 2400.0, fHi = Math.min(16500.0, fs * 0.44);
    for (let b = 0; b < NUM_NOISE_BANDS; b++) {
      const fc = fLo * Math.pow(fHi / fLo, (b + 0.5) / NUM_NOISE_BANDS);
      const bw = fc * 0.065;
      const r = Math.exp(-Math.PI * bw / fs);
      const c = 2.0 * r * Math.cos(2.0 * Math.PI * fc / fs);
      const r2 = r * r;
      let y1 = 0.0, y2 = 0.0, x1 = 0.0, sq = 1e-8;
      const off = b * NOISE_RING_LEN;
      for (let i = 0; i < NOISE_RING_LEN + 512; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        const x0 = ((seed >>> 8) / 8388608.0) - 1.0;
        const y0 = c * y1 - r2 * y2 + (1.0 - r) * (x0 - x1);
        x1 = x0; y2 = y1; y1 = y0;
        if (i >= 512) {
          const idx = i - 512;
          this.noiseBands32xL[off + idx] = y0;
          sq += y0 * y0;
        }
      }
      const invStd = 0.38 / Math.sqrt(sq / NOISE_RING_LEN);
      for (let i = 0; i < NOISE_RING_LEN; i++) this.noiseBands32xL[off + i] *= invStd;
    }

    // 3. Pre-allocated state & PRNG state (ZERO GC inside AudioWorklet!)
    this.rngSeed = 138138 | 0;
    this.noisePtr = 0;
    this.wm32 = new Float32Array(NUM_NOISE_BANDS);
    this.prng32 = new Float32Array(NUM_NOISE_BANDS);
    this.smoothW32 = new Float32Array(NUM_NOISE_BANDS).fill(1.0 / Math.sqrt(NUM_NOISE_BANDS));
    this.wL32 = new Float32Array(NUM_NOISE_BANDS);
    this.wR32 = new Float32Array(NUM_NOISE_BANDS);

    this.prngGumbel8 = new Float32Array(8);
    this.prngDrift8 = new Float32Array(8);
    this.noteDrive8 = new Float32Array(8);
    this.microDrift8 = new Float32Array(8);
    this._stepPrng();
  }

  _nextRand01() {
    this.rngSeed = (Math.imul(this.rngSeed, 1664525) + 1013904223) | 0;
    return Math.max(1e-5, Math.min(0.99999, (this.rngSeed >>> 8) / 16777216.0));
  }

  _stepPrng() {
    let n2 = 1e-8;
    for (let b = 0; b < NUM_NOISE_BANDS; b++) {
      const v = (this._nextRand01() - 0.5) * 2.0;
      this.prng32[b] = v; n2 += v * v;
    }
    const inv = 1.0 / Math.sqrt(n2);
    for (let b = 0; b < NUM_NOISE_BANDS; b++) this.prng32[b] *= inv;

    let gm = 0.0;
    for (let k = 0; k < 8; k++) {
      const g = -Math.log(-Math.log(this._nextRand01()));
      this.prngGumbel8[k] = g; gm += g;
      this.prngDrift8[k] += ((this._nextRand01() - 0.5) * 2.8 - this.prngDrift8[k]) * 0.12;
    }
    gm /= 8.0;
    let gv = 1e-6;
    for (let k = 0; k < 8; k++) { this.prngGumbel8[k] -= gm; gv += this.prngGumbel8[k] ** 2; }
    const invG = 1.0 / Math.sqrt(gv / 8.0);
    for (let k = 0; k < 8; k++) this.prngGumbel8[k] *= invG;
  }

  updateBlockWeights(wmHf120, gNow15, djCurlS8, isNewStep, stochastic) {
    const s = Math.max(0.0, Math.min(1.0, stochastic));
    const invS = 1.0 - s;
    if (isNewStep) this._stepPrng();

    // A. 32-Band Spectral Noise Weights: Whitened 120-D WM (s=0) <-> PRNG (s=1)
    let m32 = 0.0;
    for (let b = 0; b < NUM_NOISE_BANDS; b++) {
      const pOff = b * NUM_PAIRS;
      let dot = 0.0;
      for (let d = 0; d < NUM_PAIRS; d++) dot += this.P_32x120[pOff + d] * wmHf120[d];
      this.wm32[b] = dot; m32 += dot;
    }
    m32 = (m32 / NUM_NOISE_BANDS) * 0.5;
    let wN2 = 1e-8;
    for (let b = 0; b < NUM_NOISE_BANDS; b++) { this.wm32[b] -= m32; wN2 += this.wm32[b] ** 2; }
    const invW = 1.0 / Math.sqrt(wN2);

    let lN2 = 1e-8;
    for (let b = 0; b < NUM_NOISE_BANDS; b++) {
      const u = this.wm32[b] * invW;
      const mix = invS * u + s * this.prng32[b];
      this.wm32[b] = mix; lN2 += mix * mix;
    }
    const invL = 1.0 / Math.sqrt(lN2);
    for (let b = 0; b < NUM_NOISE_BANDS; b++) {
      this.smoothW32[b] += (this.wm32[b] * invL - this.smoothW32[b]) * 0.20;
      const pan = this.stripPan32[b];
      this.wL32[b] = this.smoothW32[b] * 0.5 * (1.0 - pan) * 2.2;
      this.wR32[b] = this.smoothW32[b] * 0.5 * (1.0 + pan) * 2.2;
    }

    // B. 8-Degree Note & Analog Micro-Drift Carriers: Deterministic WM (s=0) <-> Gumbel/OU PRNG (s=1)
    let gm8 = 0.0, cm2 = 1e-6;
    for (let k = 0; k < 8; k++) { gm8 += gNow15[5 + k]; cm2 += djCurlS8[k] ** 2; }
    gm8 /= 8.0;
    let gv8 = 1e-6;
    for (let k = 0; k < 8; k++) gv8 += (gNow15[5 + k] - gm8) ** 2;
    const invG8 = 1.0 / Math.sqrt(gv8 / 8.0), invC8 = 1.0 / Math.sqrt(cm2 / 8.0);
    for (let k = 0; k < 8; k++) {
      const wg = (gNow15[5 + k] - gm8) * invG8;
      const wc = djCurlS8[k] * invC8;
      this.noteDrive8[k] = invS * wg + s * this.prngGumbel8[k];
      this.microDrift8[k] = invS * wc + s * this.prngDrift8[k];
    }
  }
}
