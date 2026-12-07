import { NUM_PAIRS, G_SLOTS, L_SLOTS, NUM_SLOTS, NUM_BANDS, TWO_PI } from './wm_core.js';

export const FEIGEN_DELTA = 4.669201609;
export const FEIGEN_ALPHA = 2.502907875;

export class IdealWMEmulator {
  constructor(U_120x120, bpm = 138.0) {
    this.U = U_120x120;
    this.dlHz = bpm / 60.0;
    this.thDlRatio = 2.0;
    this.thHz = this.dlHz * 2.0;
    this.complexity = 0.35;
    this.bar4 = 0.0;
    this.macro64 = 0.0;
    this.dlPhase01 = 0.0;
    this.thPhase01 = 0.0;

    this.wordProto4x120 = new Float32Array(G_SLOTS * NUM_PAIRS);
    this.stepEmb16x120 = new Float32Array(16 * NUM_PAIRS);
    this.stepAcc16 = new Float32Array([0, 0.78, 0, 0.95, 0, 0, 0.72, 0.88, 0, 0.75, 0.92, 0, 0, 1.0, 0.82, 0.68]);
    this.sensStep16 = new Float32Array([0.10, 0.35, 0.95, 0.40, 0.10, 0.35, 0.95, 0.55, 0.10, 0.35, 0.95, 0.40, 0.15, 0.45, 1.00, 0.70]);

    this.M_word_32x120 = new Float32Array(NUM_SLOTS * NUM_PAIRS);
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
      const salSign = acc > 0.1 ? 0.65 : -0.55;
      let n2 = 1e-8;
      for (let d = 0; d < NUM_PAIRS; d++) {
        const v = U[gRow + d] * (0.40 + 0.90 * acc) + 0.45 * U[cRow + d]
                + bSign * U[bRow + d] + salSign * U[salRow + d];
        this.stepEmb16x120[off + d] = v; n2 += v * v;
      }
      const inv = 1.0 / Math.sqrt(n2);
      for (let d = 0; d < NUM_PAIRS; d++) this.stepEmb16x120[off + d] *= inv;
    }
  }

  stepBlock(dtSec) {
    const phiC = Math.max(0.0, Math.min(1.0, this.complexity));
    // Keep main groove rock-solid at 138 BPM (2.30 Hz), while internal Theta/Delta subdivision
    // ratio reports the fractal tree density (2.0 -> 4.6692)
    this.thDlRatio = 2.0 + (FEIGEN_DELTA - 2.0) * phiC;
    this.thHz = this.dlHz * 2.0;

    const dBeat = this.dlHz * dtSec;
    this.bar4 = (this.bar4 + dBeat) % 4.0;
    this.macro64 = (this.macro64 + dBeat) % 64.0;
    this.dlPhase01 = this.bar4 % 1.0;
    this.thPhase01 = (this.dlPhase01 * 2.0) % 1.0;

    const s16 = Math.floor(this.bar4 * 4.0) & 15;
    const s32 = Math.floor(this.bar4 * 8.0) & 31;
    const s64 = Math.floor(this.bar4 * 16.0) & 63;

    // Feigenbaum Call-and-Response Sub-Step Selector:
    // At phiC = 0, strictly follows the 16-step motif.
    // As phiC -> 1, empty rests and sub-1/32 / 1/64 slots are filled with intricate
    // Phrygian counter-melodies, FM zaps, and formant answers from higher Hodge modes!
    const rBif = 3.0 + 0.99 * Math.pow(phiC, 1.0 / Math.log(FEIGEN_DELTA));
    let xLog = 0.5 + 0.38 * Math.sin(s64 * 1.6180339);
    xLog = rBif * xLog * (1.0 - xLog);
    xLog = rBif * xLog * (1.0 - xLog);

    const isSub32 = (s32 & 1) === 1;
    const isSub64 = (s64 & 1) === 1;
    const subAnswerDeg = (Math.floor(xLog * 8.0) + s16) & 7;
    const subAnswerMode = 15 + ((s64 * 11) % 105);

    // Base accent + fractal hocket fill on rests/sub-steps when complexity phiC grows
    const baseAcc = this.stepAcc16[s16];
    const hocketTrig = (baseAcc < 0.1 && phiC > 0.15 && xLog > (0.68 - 0.35 * phiC)) ? (0.55 + 0.40 * phiC) : baseAcc;
    const activeDeg16 = (baseAcc < 0.1 && hocketTrig > 0.1) ? subAnswerDeg : s16;
    const n16 = (s16 + 1) & 15, p16 = (s16 + 15) & 15;

    const phiMacro = this.macro64 * (TWO_PI / 64.0);
    const buildArc = 0.50 + 0.50 * Math.sin(phiMacro - 0.5 * Math.PI);
    const rotAng = (this.macro64 * 0.0625) * (0.5 * Math.PI);
    const cr = Math.cos(rotAng), sr = Math.sin(rotAng);
    const bar8Pos = this.macro64 % 32.0;
    const isBreak = (1.0 / (1.0 + Math.exp(-(bar8Pos - 30.1) * 6.0))) * (1.0 / (1.0 + Math.exp(-(31.9 - bar8Pos) * 10.0)));

    this.gateVal = Math.max(0.0, Math.min(1.0, hocketTrig * (0.48 + 0.52 * buildArc) * (1.0 - 0.35 * isBreak)));
    this.clearVal = Math.min(0.96, 0.04 + 0.88 * isBreak);
    this.prospVal = Math.sin(bar8Pos * (TWO_PI / 32.0) - 0.5 * Math.PI) * 0.75 + (isSub32 ? 0.35 * phiC : 0.0);
    this.intTauMs = 35.0 + 55.0 * buildArc;
    this.betaDirX = Math.cos(phiMacro);
    this.betaDirY = Math.sin(phiMacro);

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

    const sensE = this.sensStep16[s16] * (0.55 + 0.45 * buildArc) * (1.0 + 0.5 * phiC * (isSub64 ? 1.0 : 0.0));
    const ripVal = Math.min(1.0, Math.exp(-0.5 * Math.pow((bar8Pos - 31.70) / 0.18, 2)) + (phiC * 0.45 * (xLog > 0.78 ? 1.0 : 0.0)));
    const m1 = buildArc * 1.4 - 0.6, m2 = 0.4 + 0.6 * buildArc;
    const wp = this.wordProto4x120, se = this.stepEmb16x120;
    const ansOff = subAnswerMode * NUM_PAIRS;

    for (let d = 0; d < NUM_PAIRS; d++) {
      this.uG4x120[d] = cr * wp[d] - sr * wp[2 * NUM_PAIRS + d];
      this.uG4x120[2 * NUM_PAIRS + d] = sr * wp[d] + cr * wp[2 * NUM_PAIRS + d];
      this.uG4x120[NUM_PAIRS + d] = cr * wp[NUM_PAIRS + d] - sr * wp[3 * NUM_PAIRS + d];
      this.uG4x120[3 * NUM_PAIRS + d] = sr * wp[NUM_PAIRS + d] + cr * wp[3 * NUM_PAIRS + d];

      const sp = this.spiral120[d];
      const hocketVec = (phiC * 0.65) * U[ansOff + d] * (isSub32 ? 1.0 : -0.6);
      const mac = 0.35 * (m1 * U[NUM_PAIRS + d] + m2 * U[2 * NUM_PAIRS + d]);
      const zn = se[activeDeg16 * NUM_PAIRS + d] + mac + hocketVec;
      const sv = sensE * (0.65 * U[112 * NUM_PAIRS + d] + 0.75 * sp);
      this.zNow120[d] = zn;
      this.zNext120[d] = se[n16 * NUM_PAIRS + d] + mac;
      this.zPast120[d] = se[p16 * NUM_PAIRS + d] + mac;
      this.sens120[d] = sv;
      this.cFastG120[d] = zn + 0.45 * sp + 0.25 * sv;
      this.burstZ120[d] = ripVal * (1.2 + 0.6 * Math.abs(sp));

      for (let s = 0; s < NUM_SLOTS; s++) {
        const g = s >> 3, l = s & 7;
        const st = ((g * 4) + (l >> 1)) & 15;
        this.M_word_32x120[s * NUM_PAIRS + d] = 0.45 * this.uG4x120[g * NUM_PAIRS + d] + 0.75 * se[st * NUM_PAIRS + d] + ((l & 1) ? hocketVec : 0.0);
      }
    }
  }
}
