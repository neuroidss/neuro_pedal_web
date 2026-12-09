import { NUM_PAIRS, NUM_SLOTS, TWO_PI } from './wm_core.js';

export const FEIGEN_DELTA = 4.669201609;
export const FEIGEN_ALPHA = 2.502907875;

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

/**
 * Single Continuous 64-Slot Pure-Phase FIFO River Navigator (32 slots/s = 2.0s unbroken stream).
 * Emits the EXACT SAME continuous stream geometry as WMCore!
 */
export class BlindHeterarchySolver {
  constructor(U_120x120, dtBlock = 128.0 / 48000.0) {
    this.U = U_120x120;
    this.dtBlock = dtBlock;
    this.simCapacity = 0.70;

    // 12 Multiscale Frequencies naturally separated by the 4 orthogonal Haar temporal horizons (h0..h3):
    this.freqs12 = new Float32Array([
      1.0 / 48.0, 1.0 / 28.0, 1.0 / 22.0,
      1.0 / 12.0, 1.0 / 7.50, 1.0 / 4.20,
      1.0 / 1.90, 1.0 / 1.15, 1.0 / 0.72,
      1.0 / 0.43, 1.0 / 0.29, 1.0 / 0.19
    ]);
    this.phases12 = new Float32Array([0.4, 1.8, 0.2, 0.0, 0.5, 1.2, 0.0, 1.1, 0.7, 2.0, 0.3, 1.5]);
    this.vals12 = new Float32Array(12);
    this.uTmp120 = new Float32Array(NUM_PAIRS);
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
    const speed = 0.25 + 0.95 * cap;
    for (let i = 0; i < 12; i++) {
      this.phases12[i] = (this.phases12[i] + this.freqs12[i] * TWO_PI * dt * speed) % TWO_PI;
    }

    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const w12 = [
      1.0, cl((cap - 0.10) * 1.4, 0.15, 1.0), cl((cap - 0.25) * 1.5, 0.10, 1.0),
      cl((cap - 0.10) * 1.4, 0.20, 1.0), cl((cap - 0.20) * 1.5, 0.15, 1.0), cl((cap - 0.30) * 1.6, 0.10, 1.0),
      1.0, cl((cap - 0.15) * 1.4, 0.20, 1.0), cl((cap - 0.30) * 1.6, 0.10, 1.0),
      cl((cap - 0.20) * 1.5, 0.15, 1.0), cl((cap - 0.35) * 1.6, 0.10, 1.0), cl((cap - 0.45) * 1.8, 0.05, 1.0)
    ];

    for (let i = 0; i < 12; i++) {
      const pRef = this.phases12[(i + 9) % 12];
      this.vals12[i] = Math.sin(this.phases12[i] + 0.45 * cap * Math.sin(pRef * 1.618)) * w12[i];
    }

    const U = this.U;
    this.uTmp120.fill(0.0);
    for (let i = 0; i < 12; i++) {
      const v = this.vals12[i], uOff = i * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) this.uTmp120[d] += v * U[uOff + d];
    }
    let n2 = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) n2 += this.uTmp120[d] * this.uTmp120[d];
    const invN = 1.0 / Math.sqrt(n2);

    // Exact same crisp 32-slots/sec continuous FIFO river as WMCore!
    this.fifoAcc += 32.0 * dt;
    const doShift = this.fifoAcc >= 1.0;
    if (doShift) {
      this.fifoAcc -= 1.0;
      this.M_word.copyWithin(0, NUM_PAIRS);
    }
    const headOff = (NUM_SLOTS - 1) * NUM_PAIRS;
    const alphaHead = doShift ? 1.0 : 0.35;

    let sn2 = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const u = this.uTmp120[d] * invN;
      this.fastBurst120[d] = u - this.prevU120[d];
      this.prevU120[d] = u;
      this.M_word[headOff + d] += (u - this.M_word[headOff + d]) * alphaHead;
      const sn = this.sState[d] + 0.25 * (this.M_word[headOff + d] - this.M_word[d]) + 0.08 * (u - this.sState[d]);
      this.sState[d] = sn; sn2 += sn * sn;
    }
    const iS = 1.0 / Math.sqrt(sn2);
    for (let d = 0; d < NUM_PAIRS; d++) this.sState[d] *= iS;

    this.rWmSim += ((0.8 + 7.5 * cap * cap) - this.rWmSim) * 0.06;
  }
}
