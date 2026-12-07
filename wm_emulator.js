import { NUM_PAIRS, G_SLOTS, TWO_PI } from './wm_core.js';

export class IdealWMEmulator {
  constructor(U_120x120, bpm = 138.0) {
    this.U = U_120x120;
    this.dlHz = bpm / 60.0;
    this.thHz = this.dlHz * 2.0;
    this.bar4 = 0.0;
    this.macro64 = 0.0;
    this.dlPhase01 = 0.0;
    this.thPhase01 = 0.0;

    this.wordProto4x120 = new Float32Array(G_SLOTS * NUM_PAIRS);
    this.stepEmb16x120 = new Float32Array(16 * NUM_PAIRS);
    this.stepAcc16 = new Float32Array([0, 0.72, 0, 0.95, 0, 0, 0.68, 0.85, 0, 0.75, 0.88, 0, 0, 1.0, 0.78, 0.65]);
    this.sensStep16 = new Float32Array([0.10, 0.35, 0.95, 0.40, 0.10, 0.35, 0.95, 0.55, 0.10, 0.35, 0.95, 0.40, 0.15, 0.45, 1.00, 0.70]);

    this.uG4x120 = new Float32Array(G_SLOTS * NUM_PAIRS);
    this.zNow120 = new Float32Array(NUM_PAIRS);
    this.zNext120 = new Float32Array(NUM_PAIRS);
    this.zPast120 = new Float32Array(NUM_PAIRS);
    this.sens120 = new Float32Array(NUM_PAIRS);
    this.cFastG120 = new Float32Array(NUM_PAIRS);
    this.burstZ120 = new Float32Array(NUM_PAIRS);
    this.spiral120 = new Float32Array(NUM_PAIRS);

    this.gateVal = 0.0;
    this.clearVal = 0.04;
    this.prospVal = 0.0;
    this.intTauMs = 48.0;
    this.betaDirX = 1.0;
    this.betaDirY = 0.0;

    this._initPrototypes();
  }

  _initPrototypes() {
    const U = this.U;
    const wSpecs = [[0, 4, 15, 28], [1, 5, 41, 54], [2, 6, 67, 80], [3, 7, 93, 106]];
    for (let g = 0; g < G_SLOTS; g++) {
      const [a, b, c, e] = wSpecs[g], off = g * NUM_PAIRS;
      let n2 = 1e-8;
      for (let d = 0; d < NUM_PAIRS; d++) {
        const v = 0.65 * U[a * NUM_PAIRS + d] + 0.40 * U[b * NUM_PAIRS + d]
                + 0.45 * U[c * NUM_PAIRS + d] + 0.30 * U[e * NUM_PAIRS + d];
        this.wordProto4x120[off + d] = v; n2 += v * v;
      }
      const inv = 1.0 / Math.sqrt(n2);
      for (let d = 0; d < NUM_PAIRS; d++) this.wordProto4x120[off + d] *= inv;
    }
    const deg16 = [0, 1, 0, 4, 0, 0, 1, 3, 0, 4, 5, 0, 0, 7, 6, 4];
    const bJmp16 = [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 2, 1];
    for (let s = 0; s < 16; s++) {
      const deg = deg16[s], acc = this.stepAcc16[s], bj = bJmp16[s], off = s * NUM_PAIRS;
      const gRow = (5 + (deg & 7)) * NUM_PAIRS, cRow = (15 + ((s * 7) % 105)) * NUM_PAIRS;
      const bRow = 13 * NUM_PAIRS, salRow = 14 * NUM_PAIRS;
      const bSign = bj === 1 ? 0.75 : (bj === 2 ? -0.75 : 0.0);
      const salSign = acc > 0.1 ? 0.55 : -0.45;
      let n2 = 1e-8;
      for (let d = 0; d < NUM_PAIRS; d++) {
        const v = U[gRow + d] * (0.35 + 0.85 * acc) + 0.40 * U[cRow + d]
                + bSign * U[bRow + d] + salSign * U[salRow + d];
        this.stepEmb16x120[off + d] = v; n2 += v * v;
      }
      const inv = 1.0 / Math.sqrt(n2);
      for (let d = 0; d < NUM_PAIRS; d++) this.stepEmb16x120[off + d] *= inv;
    }
  }

  stepBlock(dtSec) {
    const dBeat = this.dlHz * dtSec;
    this.bar4 = (this.bar4 + dBeat) % 4.0;
    this.macro64 = (this.macro64 + dBeat) % 64.0;
    this.dlPhase01 = this.bar4 % 1.0;
    this.thPhase01 = (this.dlPhase01 * 2.0) % 1.0;

    // Exact discrete 16th-note step (ZERO 18 Hz continuous wobble)
    const s16 = Math.floor(this.bar4 * 4.0) & 15;
    const n16 = (s16 + 1) & 15, p16 = (s16 + 15) & 15;

    const phiMacro = this.macro64 * (TWO_PI / 64.0);
    const buildArc = 0.50 + 0.50 * Math.sin(phiMacro - 0.5 * Math.PI);
    const rotAng = (this.macro64 * 0.0625) * (0.5 * Math.PI);
    const cr = Math.cos(rotAng), sr = Math.sin(rotAng);
    const bar8Pos = this.macro64 % 32.0;
    const isBreak = (1.0 / (1.0 + Math.exp(-(bar8Pos - 30.1) * 6.0))) * (1.0 / (1.0 + Math.exp(-(31.9 - bar8Pos) * 10.0)));

    this.gateVal = Math.max(0.0, Math.min(1.0, this.stepAcc16[s16] * (0.45 + 0.55 * buildArc) * (1.0 - 0.35 * isBreak)));
    this.clearVal = Math.min(0.96, 0.04 + 0.88 * isBreak);
    this.prospVal = Math.sin(bar8Pos * (TWO_PI / 32.0) - 0.5 * Math.PI) * 0.75;
    this.intTauMs = 35.0 + 55.0 * buildArc;
    this.betaDirX = Math.cos(phiMacro);
    this.betaDirY = Math.sin(phiMacro);

    // Traveling-wave spiral vortex across Hodge Curl modes (Bieri 2014; Alamia 2026)
    const twPhase = this.bar4 * TWO_PI + phiMacro * 3.0;
    const U = this.U;
    this.spiral120.fill(0.0);
    for (let m = 0; m < 16; m++) {
      const k = 15 + m * 6;
      const w = Math.sin(m * 0.4 - twPhase) * 0.55 + Math.cos(m * 0.9 + twPhase * 0.5) * 0.45;
      const uOff = k * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) this.spiral120[d] += w * U[uOff + d];
    }
    let spN2 = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) spN2 += this.spiral120[d] * this.spiral120[d];
    const invSp = 1.0 / Math.sqrt(spN2);
    for (let d = 0; d < NUM_PAIRS; d++) this.spiral120[d] *= invSp;

    const sensE = this.sensStep16[s16] * (0.55 + 0.45 * buildArc);
    const ripVal = Math.min(1.0, Math.exp(-0.5 * Math.pow((bar8Pos - 31.70) / 0.18, 2)));
    const m1 = buildArc * 1.4 - 0.6, m2 = 0.4 + 0.6 * buildArc;
    const wp = this.wordProto4x120, se = this.stepEmb16x120;

    for (let d = 0; d < NUM_PAIRS; d++) {
      this.uG4x120[d] = cr * wp[d] - sr * wp[2 * NUM_PAIRS + d];
      this.uG4x120[2 * NUM_PAIRS + d] = sr * wp[d] + cr * wp[2 * NUM_PAIRS + d];
      this.uG4x120[NUM_PAIRS + d] = cr * wp[NUM_PAIRS + d] - sr * wp[3 * NUM_PAIRS + d];
      this.uG4x120[3 * NUM_PAIRS + d] = sr * wp[NUM_PAIRS + d] + cr * wp[3 * NUM_PAIRS + d];

      const sp = this.spiral120[d];
      const mac = 0.35 * (m1 * U[NUM_PAIRS + d] + m2 * U[2 * NUM_PAIRS + d]);
      const zn = se[s16 * NUM_PAIRS + d] + mac;
      const sv = sensE * (0.65 * U[112 * NUM_PAIRS + d] + 0.75 * sp);
      this.zNow120[d] = zn;
      this.zNext120[d] = se[n16 * NUM_PAIRS + d] + mac;
      this.zPast120[d] = se[p16 * NUM_PAIRS + d] + mac;
      this.sens120[d] = sv;
      this.cFastG120[d] = zn + 0.45 * sp + 0.25 * sv;
      this.burstZ120[d] = ripVal * (1.2 + 0.6 * Math.abs(sp));
    }
  }
}

