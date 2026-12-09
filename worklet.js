import { WMCore, NUM_CH, NUM_PAIRS, G_SLOTS, NUM_SLOTS, TWO_PI } from './wm_core.js';
import { PsytranceHeterarchyWorld, BlindHeterarchySolver } from './wm_emulator.js';
import { SpectralStochasticBasisWeb, NOISE_RING_LEN, NUM_NOISE_BANDS } from './noise_basis.js';

const DELAY_BUF_LEN = 65536;

function polyBlep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1.0; }
  if (t > 1.0 - dt) { const x = (t - 1.0) / dt; return x * x + x + x + 1.0; }
  return 0.0;
}

function sblendSlots(aArr, bArr, mix, outArr, numSlots, dim, smooth) {
  const invA = 1.0 - mix;
  for (let s = 0; s < numSlots; s++) {
    const off = s * dim;
    let nA = 1e-8, nB = 1e-8;
    for (let d = 0; d < dim; d++) {
      const va = aArr[off + d], vb = bArr[off + d];
      nA += va * va; nB += vb * vb;
    }
    const rA = Math.sqrt(nA), iA = 1.0 / rA, iB = 1.0 / Math.sqrt(nB);
    let nL = 1e-8;
    for (let d = 0; d < dim; d++) {
      const m = invA * (aArr[off + d] * iA) + mix * (bArr[off + d] * iB);
      nL += m * m;
    }
    const sc = rA / Math.sqrt(nL);
    for (let d = 0; d < dim; d++) {
      const targ = (invA * (aArr[off + d] * iA) + mix * (bArr[off + d] * iB)) * sc;
      outArr[off + d] += (targ - outArr[off + d]) * smooth;
    }
  }
}

function makeScaleRatios(semis) {
  const out = new Float32Array(8);
  for (let i = 0; i < 8; i++) out[i] = Math.pow(2.0, semis[i] / 12.0);
  return out;
}

class NeuroPedalWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fs = sampleRate;
    this.mode = 'psytrance';
    this.eegMix = 0.0;
    this.stochastic = 0.25;
    this.wetMix = 0.80;
    this.useSim = false;
    this.visActive = true;
    this.debugActive = false;
    this.autoComplexity = true;
    this.cFloor = 1.5;
    this.complexityC = 1.5;
    this.rWmActive = 2.0;
    this.distortionEps = 0.0;
    this.ckaFidelity = 0.8;

    this.simAccum = 0.0;
    this.tickCounter = 0;

    this.core = new WMCore(250.0, 50.0);
    this.world = new PsytranceHeterarchyWorld(this.core.U_120x120, 138.0);
    this.solver = new BlindHeterarchySolver(this.core.U_120x120, 128.0 / this.fs);
    this.stochBasis = new SpectralStochasticBasisWeb(this.core.U_120x120, this.fs);

    this.eegRing = new Float32Array(128 * NUM_CH);
    this.eegWrite = 0; this.eegRead = 0;
    this.tmpSample16 = new Float32Array(NUM_CH);

    // Continuous 64-slot Pure-Phase River + 4 Orthogonal Haar Horizons (Zero GC!)
    this.M_agent = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.horizons4x120 = new Float32Array(G_SLOTS * NUM_PAIRS);
    this.fastBurst120 = new Float32Array(NUM_PAIRS);
    this.wmHf120 = new Float32Array(NUM_PAIRS);

    this.W_12x120 = new Float32Array(12 * NUM_PAIRS);
    for (let k = 0; k < 12; k++) {
      this.W_12x120.set(this.core.U_120x120.subarray(k * NUM_PAIRS, (k + 1) * NUM_PAIRS), k * NUM_PAIRS);
    }
    this.tmpW3x120 = new Float32Array(3 * NUM_PAIRS);
    this.tmpG3x3 = new Float32Array(9);
    this.z12 = new Float32Array(12);
    this.zVar12 = new Float32Array(12).fill(0.15);
    this.zNow8 = new Float32Array(8);
    this.gNow15 = new Float32Array(15);
    this.djCurlS8 = new Float32Array(8);

    // 5 Authentic Psytrance Scales, 5 Roots & 4 Bass Grids
    this.scales5x8 = new Float32Array(40);
    const sList = [
      [0, 1, 4, 5, 7, 8, 10, 12],
      [0, 1, 3, 5, 7, 8, 10, 12],
      [0, 2, 3, 6, 7, 8, 11, 12],
      [0, 2, 3, 7, 8, 10, 12, 14],
      [0, 2, 3, 5, 7, 9, 10, 12]
    ];
    for (let s = 0; s < 5; s++) this.scales5x8.set(makeScaleRatios(sList[s]), s * 8);
    this.roots5 = new Float32Array([46.249, 48.999, 51.913, 55.000, 61.735]);
    this.bassGrids4x16 = new Float32Array([
      0.0, 0.95, 0.90, 1.00,  0.0, 0.95, 0.90, 1.00,  0.0, 0.95, 0.90, 1.00,  0.0, 0.95, 0.90, 1.00,
      0.0, 0.00, 1.00, 0.00,  0.0, 0.00, 1.00, 0.65,  0.0, 0.00, 1.00, 0.00,  0.0, 0.70, 1.00, 0.00,
      0.0, 0.95, 0.85, 0.00,  0.0, 0.95, 0.85, 0.95,  0.0, 0.95, 0.85, 0.00,  0.0, 0.95, 0.85, 0.95,
      0.0, 0.95, 0.00, 0.95,  0.0, 0.00, 0.95, 0.95,  0.0, 0.95, 0.00, 0.95,  0.0, 0.95, 0.95, 0.00
    ]);

    this.audBar4 = 0.0; this.smoothDlHz = 2.30; this.fRootSmooth = 55.0;
    this.scaleIdx = 0; this.bassPat = 0; this.breakdownSmooth = 0.0;
    this.prevStep16 = -1; this.prevBar0 = 0;

    this.bSvf1 = 0.0; this.bSvf2 = 0.0;
    this.padPhL = new Float32Array(3); this.padPhR = new Float32Array(3);
    this.v1LatchedHz = 220.0; this.v1Freq = 220.0; this.v1Gate = 0.0;
    this.v1Phase = 0.0; this.v1ModPh = 0.0; this.v1Cutoff = 1200.0; this.v1FormantF2 = 1600.0;
    this.v1Svf1 = 0.0; this.v1Svf2 = 0.0;
    this.v2LatchedHz = 330.0; this.v2Freq = 330.0; this.v2Gate = 0.0;
    this.v2Phase = 0.0; this.v2ModPh = 0.0; this.v2Svf1 = 0.0; this.v2Svf2 = 0.0;

    this.delayL = new Float32Array(DELAY_BUF_LEN);
    this.delayR = new Float32Array(DELAY_BUF_LEN);
    this.delayPtr = 0;

    this.alphaHpf185 = 1.0 - Math.exp(-TWO_PI * 185.0 / this.fs);
    this.highHpfLpL = 0.0; this.highHpfLpR = 0.0; this.highRmsEma = 0.20;

    // Smooth visualizer scratch buffers (zero jitter!)
    this.visAmp120 = new Float32Array(NUM_PAIRS);
    this.visTemp120 = new Float32Array(NUM_PAIRS);
    this.visSag120 = new Float32Array(NUM_PAIRS);
    this.visS120 = new Float32Array(NUM_PAIRS);
    this.visPast120 = new Float32Array(NUM_PAIRS);
    this.visNow120 = new Float32Array(NUM_PAIRS);
    this.visFut120 = new Float32Array(NUM_PAIRS);
    this.dbgRing = new Float32Array(16 * NUM_CH);
    this.dbgBandRing = new Float32Array(16 * 6);
    this.dbgCount = 0;

    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'eeg') {
        const nextW = (this.eegWrite + 1) & 127;
        if (nextW !== this.eegRead) {
          this.eegRing.set(d.sample, this.eegWrite * NUM_CH);
          this.eegWrite = nextW;
        }
      } else if (d.type === 'vis_active') {
        this.visActive = !!d.active;
      } else if (d.type === 'debug_active') {
        this.debugActive = !!d.active;
      } else if (d.type === 'cfg') {
        if (d.mode !== undefined) this.mode = d.mode;
        if (d.eegMix !== undefined) this.eegMix = Math.max(0.0, Math.min(1.0, d.eegMix));
        if (d.simCapacity !== undefined) this.solver.simCapacity = Math.max(0.05, Math.min(1.0, d.simCapacity));
        if (d.autoComplexity !== undefined) this.autoComplexity = !!d.autoComplexity;
        if (d.cFloor !== undefined) this.cFloor = Math.max(0.4, Math.min(12.0, d.cFloor));
        if (d.stochastic !== undefined) this.stochastic = Math.max(0.0, Math.min(1.0, d.stochastic));
        if (d.wetMix !== undefined) this.wetMix = Math.max(0.0, Math.min(1.0, d.wetMix));
        if (d.signMatrix !== undefined) this.core.setSignMatrixMode(d.signMatrix);
        if (d.useSim !== undefined) this.useSim = !!d.useSim;
        if (d.railUv !== undefined) this.core.setRailUv(d.railUv);
        if (d.eegFs !== undefined && d.eegFs !== this.core.eegFs) {
          this.eegWrite = 0; this.eegRead = 0;
          this.core.setEegFs(d.eegFs);
        }
      }
    };
  }

  _pushDebugSample() {
    if (!this.debugActive || this.dbgCount >= 16) return;
    this.dbgRing.set(this.core.lastRaw16, this.dbgCount * NUM_CH);
    this.dbgBandRing.set(this.core.bandWave6, this.dbgCount * 6);
    this.dbgCount++;
  }

  // Extract 4 Orthogonal Multiscale Haar Horizons from ONE Continuous 64-Slot WM River!
  _extractHaarHorizons() {
    const M = this.M_agent, H = this.horizons4x120;
    const inv32 = 1.0 / 32.0, inv16 = 1.0 / 16.0, inv7 = 1.0 / 7.0;
    const n2 = [1e-8, 1e-8, 1e-8, 1e-8];

    for (let d = 0; d < NUM_PAIRS; d++) {
      let sFirst32 = 0.0, sMid16 = 0.0, sLast16 = 0.0, sRecent7 = 0.0;
      for (let s = 0; s < 32; s++) sFirst32 += M[s * NUM_PAIRS + d];
      for (let s = 32; s < 48; s++) sMid16 += M[s * NUM_PAIRS + d];
      for (let s = 48; s < 64; s++) sLast16 += M[s * NUM_PAIRS + d];
      for (let s = 56; s < 63; s++) sRecent7 += M[s * NUM_PAIRS + d];

      const sSecond32 = sMid16 + sLast16;
      const h0 = (sFirst32 + sSecond32) * (1.0 / 64.0);
      const h1 = (sSecond32 - sFirst32) * inv32;
      const h2 = (sLast16 - sMid16) * inv16;
      const h3 = M[63 * NUM_PAIRS + d] - sRecent7 * inv7;

      H[d] = h0; n2[0] += h0 * h0;
      H[NUM_PAIRS + d] = h1; n2[1] += h1 * h1;
      H[2 * NUM_PAIRS + d] = h2; n2[2] += h2 * h2;
      H[3 * NUM_PAIRS + d] = h3; n2[3] += h3 * h3;
    }
    for (let g = 0; g < 4; g++) {
      const inv = 1.0 / Math.sqrt(n2[g]), off = g * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) H[off + d] *= inv;
    }
  }

  _updateAndProjectIntrinsic(quality) {
    this._extractHaarHorizons();
    const lr = 0.005 * Math.max(0.1, Math.min(1.0, quality));
    const W = this.W_12x120, H = this.horizons4x120, T = this.tmpW3x120, G = this.tmpG3x3;

    for (let g = 0; g < G_SLOTS; g++) {
      const hOff = g * NUM_PAIRS, wBase = g * 3 * NUM_PAIRS;
      for (let r = 0; r < 3; r++) {
        const rOff = wBase + r * NUM_PAIRS;
        let y = 0.0;
        for (let d = 0; d < NUM_PAIRS; d++) y += W[rOff + d] * H[hOff + d];
        const zIdx = g * 3 + r;
        this.zVar12[zIdx] += ((y * y + 0.02) - this.zVar12[zIdx]) * 0.008;
        const zn = Math.max(-2.5, Math.min(2.5, y / Math.sqrt(this.zVar12[zIdx] + 0.01)));
        this.z12[zIdx] += (zn - this.z12[zIdx]) * 0.18;
        for (let d = 0; d < NUM_PAIRS; d++) {
          T[r * NUM_PAIRS + d] = W[rOff + d] + lr * y * (H[hOff + d] - y * W[rOff + d]);
        }
      }
      for (let i = 0; i < 3; i++) {
        for (let j = i; j < 3; j++) {
          let dot = 0.0;
          const iO = i * NUM_PAIRS, jO = j * NUM_PAIRS;
          for (let d = 0; d < NUM_PAIRS; d++) dot += T[iO + d] * T[jO + d];
          G[i * 3 + j] = dot; G[j * 3 + i] = dot;
        }
      }
      for (let i = 0; i < 3; i++) {
        const rOff = wBase + i * NUM_PAIRS;
        const g0 = G[i * 3], g1 = G[i * 3 + 1], g2 = G[i * 3 + 2];
        let n2 = 1e-10;
        for (let d = 0; d < NUM_PAIRS; d++) {
          const val = 1.5 * T[i * NUM_PAIRS + d] - 0.5 * (g0 * T[d] + g1 * T[NUM_PAIRS + d] + g2 * T[2 * NUM_PAIRS + d]);
          W[rOff + d] = val; n2 += val * val;
        }
        const inv = 1.0 / Math.sqrt(n2);
        for (let d = 0; d < NUM_PAIRS; d++) W[rOff + d] *= inv;
      }
    }
  }

  process(inputs, outputs) {
    const outL = outputs[0][0], outR = outputs[0][1], N = outL.length;
    const invFs = 1.0 / this.fs, dtSec = N * invFs;
    const core = this.core, solver = this.solver, sb = this.stochBasis;
    const sig = (v) => 1.0 / (1.0 + Math.exp(-v));

    const maxPull = core.eegFs > 350 ? 2 : 1;
    let pulled = 0;
    while (pulled < maxPull && this.eegRead !== this.eegWrite) {
      const rOff = this.eegRead * NUM_CH;
      for (let c = 0; c < NUM_CH; c++) this.tmpSample16[c] = this.eegRing[rOff + c];
      this.eegRead = (this.eegRead + 1) & 127;
      core.step(this.tmpSample16);
      this._pushDebugSample();
      pulled++;
    }
    if (pulled === 0 && this.useSim) {
      this.simAccum += (core.eegFs * N) / this.fs;
      while (this.simAccum >= 1.0) {
        this.simAccum -= 1.0;
        core.step(core.synthSimEeg());
        this._pushDebugSample();
      }
    }

    solver.stepBlind(dtSec);
    const a = this.eegMix, invA = 1.0 - a;
    sblendSlots(solver.M_word, core.M_word, a, this.M_agent, NUM_SLOTS, NUM_PAIRS, 0.28);

    let burstSq = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const fb = invA * solver.fastBurst120[d] + a * core.fastBurst120[d];
      this.fastBurst120[d] = fb;
      this.wmHf120[d] = fb + 0.5 * this.M_agent[(NUM_SLOTS - 1) * NUM_PAIRS + d];
      burstSq += fb * fb;
    }
    const burstArtic = Math.min(1.0, Math.sqrt(burstSq / NUM_PAIRS) * 3.5);

    const phaseQual = invA * 1.0 + a * core.phaseConsistency;
    this._updateAndProjectIntrinsic(phaseQual);
    const z = this.z12;

    const rNow = invA * solver.rWmSim + a * core.rWmBrain;
    this.rWmActive += (rNow - this.rWmActive) * 0.06;
    const targC = this.autoComplexity ? Math.max(this.cFloor, this.rWmActive) : this.cFloor;
    this.complexityC += (targC - this.complexityC) * 0.03;
    this.distortionEps += (Math.min(1.0, Math.max(0.0, this.complexityC - this.rWmActive) / Math.max(1.0, this.complexityC)) - this.distortionEps) * 0.06;
    this.ckaFidelity += (phaseQual - this.ckaFidelity) * 0.06;

    // ALL MUSICAL PARAMETERS STEERED BY PURE-PHASE WM (z[0..11])
    const targetBpm = Math.max(112.0, Math.min(170.0, 140.0 + 26.0 * Math.tanh(z[0] * 0.85)));
    this.smoothDlHz += ((targetBpm / 60.0) - this.smoothDlHz) * 0.003;
    this.world.stepBlock(dtSec, this.smoothDlHz);

    const isBreak = sig((-z[1] - 0.55) * 4.5);
    this.breakdownSmooth += (isBreak - this.breakdownSmooth) * 0.025;
    const grooveDrive = Math.max(0.0, Math.min(1.0, 1.0 - 0.94 * this.breakdownSmooth));

    const bar0 = this.audBar4 < 0.08 ? 1 : 0;
    const isNewBar = (bar0 === 1 && this.prevBar0 === 0);
    this.prevBar0 = bar0;

    const step16 = Math.floor(this.audBar4 * 4.0) & 15;
    const isNew16 = (step16 !== this.prevStep16);
    this.prevStep16 = step16;

    if (isNewBar) {
      const rIdx = Math.max(0, Math.min(4, Math.floor((0.5 + 0.49 * Math.tanh(z[3] * 0.9)) * 4.99)));
      this.fRootSmooth += (this.roots5[rIdx] - this.fRootSmooth) * 0.65;
      this.scaleIdx = Math.max(0, Math.min(4, Math.floor((0.5 + 0.49 * Math.tanh(z[4] * 0.9)) * 4.99)));
      this.bassPat = Math.max(0, Math.min(3, Math.floor((0.5 + 0.49 * Math.tanh(z[2] * 0.9)) * 3.99)));
    }

    for (let k = 0; k < 8; k++) { this.gNow15[5 + k] = z[k]; this.djCurlS8[k] = z[4 + k]; this.zNow8[k] = z[k]; }
    sb.updateBlockWeights(this.wmHf120, this.gNow15, this.djCurlS8, isNew16, this.stochastic);

    const scOff = this.scaleIdx * 8;
    if (isNew16) {
      const stepAct = sig((z[6] * 1.4 + z[5] * 0.8) * 2.0);
      const v1Fires = (stepAct > 0.42 ? 1.0 : 0.0) * (1.0 - 0.25 * this.breakdownSmooth);
      const deg1 = Math.max(0, Math.min(7, Math.floor((0.5 + 0.49 * Math.tanh(z[7] * 1.1 + 0.35 * z[6])) * 7.99)));
      const oct1 = z[8] > 0.45 ? 8.0 : 4.0;
      this.v1LatchedHz = Math.max(140.0, Math.min(1400.0, this.fRootSmooth * oct1 * this.scales5x8[scOff + deg1]));
      this.v1Gate = v1Fires * (0.45 + 0.55 * stepAct);

      const v2Fires = (1.0 - v1Fires) * sig((z[9] * 1.3 + z[10] * 0.9) * 2.2);
      const deg2 = Math.max(0, Math.min(7, Math.floor((0.5 + 0.49 * Math.tanh(z[10] * 1.1 - 0.3 * z[7])) * 7.99)));
      const oct2 = z[10] > 0.2 ? 8.0 : 4.0;
      this.v2LatchedHz = Math.max(180.0, Math.min(1800.0, this.fRootSmooth * oct2 * this.scales5x8[scOff + deg2]));
      this.v2Gate = v2Fires;
    }
    this.v1Freq += (this.v1LatchedHz - this.v1Freq) * (z[8] > 0.25 ? 0.14 : 0.92);
    this.v2Freq += (this.v2LatchedHz - this.v2Freq) * 0.85;
    this.v1Cutoff += (Math.max(320, Math.min(4600, 420.0 + 3400.0 * sig(z[8] * 1.4 + 0.4 * this.breakdownSmooth))) - this.v1Cutoff) * 0.08;
    this.v1FormantF2 += (Math.max(750, Math.min(3200, 900.0 + 1800.0 * sig(z[9] * 1.5))) - this.v1FormantF2) * 0.08;

    const dlStep = this.smoothDlHz * invFs, dlPer = 1.0 / this.smoothDlHz;
    const bassAcc = this.bassGrids4x16[this.bassPat * 16 + step16];
    const bassBite = 550.0 + 1350.0 * sig(z[2] * 1.2 + 0.3 * z[0]);
    const pan1 = Math.tanh(z[6] * 0.8) * 0.38, pan2 = -pan1 * 1.35;
    const fm1 = 0.10 + 0.35 * sig(z[9]) + 0.25 * burstArtic;
    const fm2 = 0.40 + 0.70 * burstArtic;
    const padBright = 0.25 + 0.75 * sig(z[1] * 0.8 + 1.2 * this.breakdownSmooth);
    const padInc0 = this.fRootSmooth * 2.0 * TWO_PI * invFs;
    const padInc1 = this.fRootSmooth * 2.0 * this.scales5x8[scOff + 2] * TWO_PI * invFs;
    const padInc2 = this.fRootSmooth * 2.0 * this.scales5x8[scOff + 4] * TWO_PI * invFs;
    const v1Dt = this.v1Freq * invFs, v2Dt = this.v2Freq * invFs;

    const dSamps = Math.max(4096, Math.min(DELAY_BUF_LEN - 8, Math.floor(0.75 * this.fs / this.smoothDlHz)));
    const dubSend = Math.max(0.15, Math.min(0.65, 0.25 + 0.40 * sig(z[11] * 1.2 + 0.8 * this.breakdownSmooth)));
    const dubFb = Math.max(0.20, Math.min(0.42, 0.28 + 0.14 * this.breakdownSmooth));
    const riser = this.breakdownSmooth * 0.18 * (0.4 + 0.6 * sig(z[11]));
    const withKB = (this.mode === 'psytrance');
    const micIn = (inputs[0] && inputs[0][0]) ? inputs[0][0] : null;

    let highSq = 0.0;
    for (let n = 0; n < N; n++) {
      const dlp = (this.audBar4 + dlStep * n) % 1.0;
      const tk = dlp * dlPer;
      const t16 = ((dlp * 4.0) % 1.0) * (dlPer * 0.25);
      const sidechain = (1.0 - grooveDrive) + grooveDrive * (sig((dlp - 0.19) * 65.0) * sig((0.985 - dlp) * 85.0));

      const phiK = TWO_PI * (this.fRootSmooth * tk + (340.0 / 82.0) * (1.0 - Math.exp(-82.0 * tk)));
      const kEnv = (1.0 - Math.exp(-800 * tk)) * Math.exp(-15.5 * tk) * sig((0.23 - dlp) * 70.0);
      const kickN = (Math.sin(phiK) + 0.16 * Math.sin(TWO_PI * 1950 * tk) * Math.exp(-580 * tk)) * kEnv * (0.88 * grooveDrive);

      const bPh01 = (this.fRootSmooth * t16) % 1.0;
      const bSaw = (2.0 * bPh01 - 1.0) - polyBlep(bPh01, this.fRootSmooth * invFs);
      const fcB = Math.min(2200, 125.0 + bassBite * Math.exp(-26.0 * t16));
      const gB = Math.min(0.75, Math.tan(Math.PI * fcB * invFs));
      const a1B = 1.0 / (1.0 + gB * (gB + 0.72)), a2B = gB * a1B, a3B = gB * a2B;
      const bv3 = bSaw - this.bSvf2, bv1 = a1B * this.bSvf1 + a2B * bv3, bv2 = this.bSvf2 + a2B * this.bSvf1 + a3B * bv3;
      this.bSvf1 = 2.0 * bv1 - this.bSvf1; this.bSvf2 = 2.0 * bv2 - this.bSvf2;
      const bEnv = (1.0 - Math.exp(-950 * t16)) * Math.exp(-15.0 * t16) * sidechain * bassAcc;
      const bassN = Math.tanh((bv2 * 0.62 + Math.sin(bPh01 * TWO_PI) * 0.65) * 1.15) * bEnv * (0.76 * grooveDrive);

      this.padPhL[0] = (this.padPhL[0] + padInc0) % TWO_PI; this.padPhR[0] = (this.padPhR[0] + padInc0 * 1.0035) % TWO_PI;
      this.padPhL[1] = (this.padPhL[1] + padInc1) % TWO_PI; this.padPhR[1] = (this.padPhR[1] + padInc1 * 1.0035) % TWO_PI;
      this.padPhL[2] = (this.padPhL[2] + padInc2) % TWO_PI; this.padPhR[2] = (this.padPhR[2] + padInc2 * 1.0035) % TWO_PI;
      const padLvl = (0.14 + 0.28 * this.breakdownSmooth) * (0.35 + 0.65 * sidechain) * 0.333;
      const padL = (Math.sin(this.padPhL[0]) + Math.sin(this.padPhL[1]) + Math.sin(this.padPhL[2])
                  + 0.30 * padBright * (Math.sin(2 * this.padPhL[0]) + Math.sin(2 * this.padPhL[1]) + Math.sin(2 * this.padPhL[2]))) * padLvl;
      const padR = (Math.sin(this.padPhR[0]) + Math.sin(this.padPhR[1]) + Math.sin(this.padPhR[2])
                  + 0.30 * padBright * (Math.sin(2 * this.padPhR[0]) + Math.sin(2 * this.padPhR[1]) + Math.sin(2 * this.padPhR[2]))) * padLvl;

      this.v1Phase = (this.v1Phase + v1Dt) % 1.0;
      this.v1ModPh = (this.v1ModPh + v1Dt * 2.0 * TWO_PI) % TWO_PI;
      const v1Raw = (2.0 * this.v1Phase - 1.0) - polyBlep(this.v1Phase, v1Dt) + Math.sin(this.v1ModPh) * fm1 * 0.30;
      const fc1 = Math.min(5200, this.v1Cutoff * (0.45 + 1.15 * Math.exp(-18.0 * t16)));
      const g1 = Math.min(0.78, Math.tan(Math.PI * fc1 * invFs));
      const a11 = 1.0 / (1.0 + g1 * (g1 + 0.31)), a21 = g1 * a11, a31 = g1 * a21;
      const u31 = v1Raw - this.v1Svf2, u11 = a11 * this.v1Svf1 + a21 * u31, u21 = this.v1Svf2 + a21 * this.v1Svf1 + a31 * u31;
      this.v1Svf1 = 2.0 * u11 - this.v1Svf1; this.v1Svf2 = 2.0 * u21 - this.v1Svf2;
      const sig1 = Math.tanh(u21 * 0.78) * (1.0 - Math.exp(-850 * t16)) * Math.exp(-15.0 * t16) * this.v1Gate * sidechain * 0.52;

      this.v2Phase = (this.v2Phase + v2Dt) % 1.0;
      this.v2ModPh = (this.v2ModPh + v2Dt * 1.5 * TWO_PI) % TWO_PI;
      const v2Raw = Math.sin(this.v2Phase * TWO_PI + fm2 * Math.sin(this.v2ModPh));
      const g2 = Math.min(0.78, Math.tan(Math.PI * this.v1FormantF2 * invFs));
      const a12 = 1.0 / (1.0 + g2 * (g2 + 0.28)), a22 = g2 * a12, a32 = g2 * a22;
      const u32 = v2Raw - this.v2Svf2, u12 = a12 * this.v2Svf1 + a22 * u32, u22 = this.v2Svf2 + a22 * this.v2Svf1 + a32 * u32;
      this.v2Svf1 = 2.0 * u12 - this.v2Svf1; this.v2Svf2 = 2.0 * u22 - this.v2Svf2;
      const sig2 = Math.tanh(u12 * 1.35) * (1.0 - Math.exp(-900 * t16)) * Math.exp(-22.0 * t16) * this.v2Gate * sidechain * 0.44;

      const dryL = sig1 * 0.5 * (1.0 - pan1) + sig2 * 0.5 * (1.0 - pan2);
      const dryR = sig1 * 0.5 * (1.0 + pan1) + sig2 * 0.5 * (1.0 + pan2);
      const rIdx = (this.delayPtr - dSamps + DELAY_BUF_LEN) & (DELAY_BUF_LEN - 1);
      const delL = this.delayL[rIdx], delR = this.delayR[rIdx];
      this.delayL[this.delayPtr] = Math.tanh(dryL * dubSend + delR * dubFb);
      this.delayR[this.delayPtr] = Math.tanh(dryR * dubSend + delL * dubFb);
      this.delayPtr = (this.delayPtr + 1) & (DELAY_BUF_LEN - 1);

      let nL = 0.0, nR = 0.0;
      const np = sb.noisePtr; sb.noisePtr = (np + 1) & (NOISE_RING_LEN - 1);
      for (let b = 0; b < NUM_NOISE_BANDS; b++) {
        const sv = sb.noiseBands32xL[b * NOISE_RING_LEN + np];
        nL += sv * sb.wL32[b]; nR += sv * sb.wR32[b];
      }
      const tOff8 = ((dlp + 0.5) % 1.0) * dlPer;
      const hEnv = Math.exp(-tOff8 * 28.0) * (0.30 * grooveDrive) + Math.exp(-70.0 * t16) * (0.14 * burstArtic) + riser;
      const hatL = nL * hEnv, hatR = nR * hEnv;

      const rHL = dryL + delL * (0.45 * sidechain) + padL + hatL * 0.80;
      const rHR = dryR + delR * (0.45 * sidechain) + padR + hatR * 0.80;
      this.highHpfLpL += (rHL - this.highHpfLpL) * this.alphaHpf185;
      this.highHpfLpR += (rHR - this.highHpfLpR) * this.alphaHpf185;
      const hL = rHL - this.highHpfLpL, hR = rHR - this.highHpfLpR;
      highSq += hL * hL + hR * hR;

      let lRaw = withKB ? (kickN + bassN) : (Math.sin(bPh01 * TWO_PI) * 0.30);
      if (this.mode === 'accompaniment' && micIn) lRaw = micIn[n] * (1.0 - this.wetMix * 0.45) + lRaw * 0.35;
      const lM = Math.tanh(lRaw * 1.06) * 0.76;
      const hG = (this.mode === 'generator' ? 1.30 : this.wetMix * 1.15) / Math.sqrt(1.0 + 1.1 * this.highRmsEma * this.highRmsEma);
      const mL = lM + hL * hG, mR = lM + hR * hG;
      outL[n] = (mL / Math.sqrt(1.0 + 0.14 * mL * mL)) * 0.94;
      outR[n] = (mR / Math.sqrt(1.0 + 0.14 * mR * mR)) * 0.94;
    }

    this.highRmsEma += (Math.sqrt(highSq / (2 * N) + 1e-8) - this.highRmsEma) * 0.04;
    this.audBar4 = ((this.audBar4 + dlStep * N) % 4.0 + 4.0) % 4.0;

    // Smooth 60-FPS telemetry for WebGL2 Mandala (anti-aliased along the continuous river, zero jitter!)
    if ((this.visActive || this.debugActive) && (this.tickCounter++ & 7) === 0) {
      const M = this.M_agent;
      for (let d = 0; d < NUM_PAIRS; d++) {
        let sP = 0.0, sN = 0.0, sF = 0.0;
        for (let s = 0; s < 16; s++) sP += M[s * NUM_PAIRS + d];
        for (let s = 24; s < 40; s++) sN += M[s * NUM_PAIRS + d];
        for (let s = 48; s < 64; s++) sF += M[s * NUM_PAIRS + d];
        sP *= 0.0625; sN *= 0.0625; sF *= 0.0625;

        this.visPast120[d] += (sP - this.visPast120[d]) * 0.25;
        this.visNow120[d] += (sN - this.visNow120[d]) * 0.25;
        this.visFut120[d] += (sF - this.visFut120[d]) * 0.25;

        const ampNow = Math.min(2.5, Math.abs(sF) * 14.0 + Math.abs(this.fastBurst120[d]) * 2.2);
        const tmpNow = Math.tanh((sF - sP) * 4.0);
        this.visAmp120[d] += (ampNow - this.visAmp120[d]) * 0.22;
        this.visTemp120[d] += (tmpNow - this.visTemp120[d]) * 0.22;
        this.visS120[d] = invA * solver.sState[d] + a * core.sState[d];
      }
      const msg = {
        type: 'vis',
        rDl: core.R_delta, rTh: core.R_theta,
        eegDlHz: core.dlFreqHz, eegThHz: core.thFreqHz, thDlRatio: core.thDlRatio,
        dlHz: this.smoothDlHz, rms: core.rmsUv, hum50: core.hum50Ratio, satCount: core.satCount,
        rWm: this.rWmActive, complexityC: this.complexityC, distortionEps: this.distortionEps,
        ckaFidelity: this.ckaFidelity, phaseQual: phaseQual,
        highGammaActive: core.highGammaActive, hgThetaCoh: core.hgThetaCoh,
        signMatrix: core.signMatrixCiplv,
        formantF1: this.v1Cutoff, formantF2: this.v1FormantF2, noteHz: this.v1Freq,
        waveBeta: [core.waveBetaX, core.waveBetaY], waveFastG: [core.waveFastGX, core.waveFastGY],
        amp120: this.visAmp120, temp120: this.visTemp120, sag120: this.visSag120,
        s120: this.visS120, zPast: this.visPast120, zNow: this.visNow120, zFut: this.visFut120
      };
      if (this.debugActive) {
        msg.dbgSamples = this.dbgRing.slice(0, this.dbgCount * NUM_CH);
        msg.dbgBandWaves = this.dbgBandRing.slice(0, this.dbgCount * 6);
        msg.dbgCount = this.dbgCount;
        this.dbgCount = 0;
        msg.psd56 = this.core.psd56Ema;
        msg.chSat16 = this.core.chSat16;
        msg.zNow8 = this.zNow8;
      }
      this.port.postMessage(msg);
    }
    return true;
  }
}

registerProcessor('neuro-pedal-worklet', NeuroPedalWorklet);
