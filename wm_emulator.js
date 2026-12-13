import { NUM_PAIRS, NUM_SLOTS, TWO_PI } from './wm_core.js';

export const FEIGEN_DELTA = 4.669201609;
export const FEIGEN_ALPHA = 2.502907875;

export function buildHolographicOrth120(U_120x120) {
  const Q = new Float64Array(U_120x120.length);
  for (let i = 0; i < U_120x120.length; i++) Q[i] = U_120x120[i];
  const strides = [1, 3, 7, 17, 31, 53];
  for (let sI = 0; sI < strides.length; sI++) {
    const st = strides[sI];
    for (let k = 0; k < NUM_PAIRS; k++) {
      const j = (k + st) % NUM_PAIRS;
      if (j === k) continue;
      const ang = 0.78539816 + 0.19 * Math.sin(0.37 * k + 1.13 * sI);
      const c = Math.cos(ang), s = Math.sin(ang);
      const kOff = k * NUM_PAIRS, jOff = j * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) {
        const rk = Q[kOff + d], rj = Q[jOff + d];
        Q[kOff + d] = c * rk - s * rj;
        Q[jOff + d] = s * rk + c * rj;
      }
    }
  }
  const out = new Float32Array(U_120x120.length);
  for (let i = 0; i < out.length; i++) out[i] = Q[i];
  return out;
}

export class PsytranceHeterarchyWorld {
  constructor(U_120x120, bpm = 138.0) {
    this.U = U_120x120;
    this.dlHz = bpm / 60.0;
    this.bar4 = 0.0;
  }
  stepBlock(dtSec, curDlHz) {
    this.bar4 = (this.bar4 + curDlHz * dtSec) % 4.0;
  }
}

export class BlindHeterarchySolver {
  constructor(U_120x120, dtBlock = 128.0 / 48000.0) {
    this.U = U_120x120;
    this.Q = buildHolographicOrth120(U_120x120);
    this.dtBlock = dtBlock;
    this.simCapacity = 0.70;

    this.freqs32 = new Float32Array([
      1.0 / 40.0, 1.0 / 31.0, 1.0 / 24.0, 1.0 / 19.0, 1.0 / 15.5, 1.0 / 12.8, 1.0 / 10.5, 1.0 / 8.8,
      1.0 / 7.20, 1.0 / 5.80, 1.0 / 4.60, 1.0 / 3.70, 1.0 / 3.05, 1.0 / 2.50, 1.0 / 2.10, 1.0 / 1.75,
      1.0 / 1.48, 1.0 / 1.24, 1.0 / 1.04, 1.0 / 0.88, 1.0 / 0.74, 1.0 / 0.62, 1.0 / 0.52, 1.0 / 0.44,
      1.0 / 0.38, 1.0 / 0.33, 1.0 / 0.29, 1.0 / 0.25, 1.0 / 0.22, 1.0 / 0.19, 1.0 / 0.165, 1.0 / 0.145
    ]);
    this.phases32 = new Float32Array(32);
    this.thresh32 = new Float32Array(32);
    this.tierBoost32 = new Float32Array(32);
    for (let k = 0; k < 32; k++) {
      this.phases32[k] = 0.1 + (5.8 * k) / 31.0;
      this.thresh32[k] = (0.62 * (k & 7)) / 7.0;
      this.tierBoost32[k] = k < 8 ? 1.0 : (k < 16 ? 0.90 : (k < 24 ? 0.85 : 0.75));
    }
    this.vals32 = new Float32Array(32);

    this.B_32x120 = new Float32Array(32 * NUM_PAIRS);
    for (let k = 0; k < 32; k++) {
      const qRow = Math.min(NUM_PAIRS - 1, Math.round((k * (NUM_PAIRS - 1)) / 31.0));
      this.B_32x120.set(this.Q.subarray(qRow * NUM_PAIRS, (qRow + 1) * NUM_PAIRS), k * NUM_PAIRS);
    }

    this.predDown120 = new Float32Array(NUM_PAIRS);
    this.uComb120 = new Float32Array(NUM_PAIRS);
    this.prevU120 = new Float32Array(NUM_PAIRS);

    this.M_word = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.fifoAcc = 0.0;
    this.fastBurst120 = new Float32Array(NUM_PAIRS);
    this.sState = new Float32Array(NUM_PAIRS).fill(1.0 / Math.sqrt(NUM_PAIRS));
    this.rWmSim = 2.5;
  }

  stepBlind(dtSec) {
    const dt = dtSec || this.dtBlock;
    const cap = Math.max(0.05, Math.min(1.0, this.simCapacity));
    const speed = 0.25 + 0.90 * cap;
    for (let i = 0; i < 32; i++) {
      this.phases32[i] = (this.phases32[i] + this.freqs32[i] * TWO_PI * dt * speed) % TWO_PI;
    }

    for (let i = 0; i < 32; i++) {
      let w = Math.max(0.0, Math.min(1.0, (cap - this.thresh32[i]) * 1.85)) * this.tierBoost32[i];
      if (i === 0) w = 0.25 + 0.75 * cap;
      else if (i === 16) w = 0.22 + 0.78 * cap;
      const pRef = this.phases32[(i + 24) & 31];
      let bGate = 1.0;
      if (i >= 16) {
        const g = 0.5 + 0.5 * Math.cos(pRef);
        bGate = 0.35 + 0.65 * g * g;
      }
      this.vals32[i] = Math.sin(this.phases32[i] + 0.45 * cap * Math.sin(pRef * 1.618034)) * w * bGate;
    }

    const B = this.B_32x120;
    let n2 = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) {
      let pSlow = 0.0, uFast = 0.0;
      for (let i = 0; i < 16; i++) pSlow += this.vals32[i] * B[i * NUM_PAIRS + d];
      for (let i = 16; i < 32; i++) uFast += this.vals32[i] * B[i * NUM_PAIRS + d];
      this.predDown120[d] += (pSlow - this.predDown120[d]) * 0.14;
      const aUp = uFast - 0.45 * this.predDown120[d];
      this.fastBurst120[d] = aUp * (0.35 + 0.75 * cap);
      const uC = this.predDown120[d] + aUp;
      this.uComb120[d] = uC;
      n2 += uC * uC;
    }
    const uNorm = Math.sqrt(n2);
    const scaleNorm = ((0.20 + 0.80 * cap) * Math.tanh(uNorm * 1.25)) / uNorm;

    this.fifoAcc += 32.0 * dt;
    const doShift = this.fifoAcc >= 1.0;
    if (doShift) {
      this.fifoAcc -= 1.0;
      this.M_word.copyWithin(0, NUM_PAIRS);
    }
    const headOff = (NUM_SLOTS - 1) * NUM_PAIRS;
    const alphaHead = doShift ? 1.0 : 0.65;

    let sn2 = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const u = this.uComb120[d] * scaleNorm;
      this.prevU120[d] = u;
      this.M_word[headOff + d] += (u - this.M_word[headOff + d]) * alphaHead;
      const sn = this.sState[d] + 0.25 * (this.M_word[headOff + d] - this.M_word[d]) + 0.12 * (u - this.sState[d]);
      this.sState[d] = sn; sn2 += sn * sn;
    }
    const iS = 1.0 / Math.sqrt(sn2);
    for (let d = 0; d < NUM_PAIRS; d++) this.sState[d] *= iS;

    this.rWmSim += ((0.8 + 7.8 * cap * cap) - this.rWmSim) * 0.06;
  }
}
