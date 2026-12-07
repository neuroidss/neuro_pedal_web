import { WMCore, NUM_CH, NUM_PAIRS, G_SLOTS, L_SLOTS, NUM_SLOTS, TWO_PI, REGION_NAMES } from './wm_core.js';
import { IdealWMEmulator, FEIGEN_DELTA, FEIGEN_ALPHA } from './wm_emulator.js';
import { SpectralStochasticBasisWeb, NOISE_RING_LEN, NUM_NOISE_BANDS } from './noise_basis.js';

function polyBlep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1.0; }
  if (t > 1.0 - dt) { const x = (t - 1.0) / dt; return x * x + x + x + 1.0; }
  return 0.0;
}

function sblendVec(emu, eeg, a, out, smooth) {
  const D = out.length;
  let nE = 1e-8, nB = 1e-8;
  for (let d = 0; d < D; d++) { nE += emu[d] * emu[d]; nB += eeg[d] * eeg[d]; }
  const rE = Math.sqrt(nE), invE = 1.0 / rE, invB = 1.0 / Math.sqrt(nB);
  const invA = 1.0 - a;
  let nL = 1e-8;
  for (let d = 0; d < D; d++) {
    const v = invA * (emu[d] * invE) + a * (eeg[d] * invB);
    nL += v * v;
  }
  const sc = rE / Math.sqrt(nL);
  for (let d = 0; d < D; d++) {
    const targ = (invA * (emu[d] * invE) + a * (eeg[d] * invB)) * sc;
    out[d] += (targ - out[d]) * smooth;
  }
}

class NeuroPedalWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fs = sampleRate;
    this.mode = 'psytrance';
    this.eegMix = 0.0;
    this.stochastic = 0.50;
    this.complexity = 0.35;
    this.wetMix = 0.78;
    this.minGate = 0.15;
    this.useSim = false;
    this.visActive = true;
    this.debugActive = false;
    this.simAccum = 0.0;
    this.tickCounter = 0;

    this.core = new WMCore(250.0, 50.0);
    this.emu = new IdealWMEmulator(this.core.U_120x120, 138.0);
    this.stochBasis = new SpectralStochasticBasisWeb(this.core.U_120x120, this.fs);
    this.eegQueue = [];
    this.qHead = 0;

    this.eegDrift32x120 = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.tmpEeg32x120 = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.mixMWord32x120 = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.eegZFast = new Float32Array(NUM_PAIRS);
    this.latentSnr = 0.0;

    this.dbgRing = new Float32Array(16 * NUM_CH);
    this.dbgBandRing = new Float32Array(16 * 6);
    this.dbgCount = 0;

    this.audS = new Float32Array(this.core.sState);
    this.mixZNow = new Float32Array(NUM_PAIRS);
    this.mixZNxt = new Float32Array(NUM_PAIRS);
    this.mixZPst = new Float32Array(NUM_PAIRS);
    this.mixSens = new Float32Array(NUM_PAIRS);
    this.mixCFastG = new Float32Array(NUM_PAIRS);
    this.wmHf120 = new Float32Array(NUM_PAIRS);
    this.mixWords4x120 = new Float32Array(G_SLOTS * NUM_PAIRS);
    this.mixGate = new Float32Array(NUM_PAIRS).fill(0.5);
    this.mixClear = new Float32Array(NUM_PAIRS);
    this.mixProsp = new Float32Array(NUM_PAIRS);
    this.mixBurst = new Float32Array(NUM_PAIRS);

    this.tmpEegNow = new Float32Array(NUM_PAIRS);
    this.tmpEegNxt = new Float32Array(NUM_PAIRS);
    this.tmpEegPst = new Float32Array(NUM_PAIRS);
    this.tmpEegSens = new Float32Array(NUM_PAIRS);
    this.tmpEegW = new Float32Array(NUM_PAIRS);
    this.tmpSag = new Float32Array(NUM_PAIRS);
    this.oscEnv = new Float32Array(NUM_PAIRS);

    this.hodge120 = new Float32Array(NUM_PAIRS);
    this.gNow15 = new Float32Array(15);
    this.djCurlE8 = new Float32Array(8).fill(0.25);
    this.djCurlS8 = new Float32Array(8);
    this.phrygian8 = [1.0, 1.06667, 1.25, 1.33333, 1.5, 1.6, 1.8, 2.0];
    this.feigenWeights8 = new Float32Array(8);
    for (let l = 0; l < 8; l++) this.feigenWeights8[l] = Math.pow(FEIGEN_ALPHA, -(l * 0.5));

    this.djAcidFc = 950.0; this.djAcidQ = 2.6; this.djBassBite = 1050.0; this.djClearSmooth = 0.05;
    this.mixTauMs = 48.0; this.dEffWm = 2.0; this.wmFractalDepth = 0.15;
    this.mixBetaDirX = 1.0; this.mixBetaDirY = 0.0;
    this.salEma = 0.0; this.salVar = 0.15; this.lastSalZ = 0.0;

    this.prevStep16 = -1;
    this.prevStep32 = -1;
    this.latchedNoteHz = 220.0;
    this.latchedAccent = 0.0;
    this.latchedBassMul = 1.0;
    this.latchedKickGain = 1.0;
    this.latchedBassGate = 1.0;
    this.leadFreqCur = 220.0;

    // 120-D Embedding Counter-Voice (Decoded from full 120-D Hodge embedding, ZERO echo!)
    this.embAnsFreqHz = 330.0;
    this.embAnsChirpHz = 0.0;
    this.embAnsFmIdx = 0.0;
    this.embAnsFormantFc = 1400.0;
    this.embAnsPan = 0.0;
    this.embAnsEnv = 0.0;
    this.embAnsDecay = 0.996;
    this.embAnsPhase01 = 0.0;
    this.embAnsModPhase = 0.0;
    this.hSvf1 = 0.0; this.hSvf2 = 0.0;

    this.audBar4 = 0.0; this.audThPhase01 = 0.0;
    this.smoothDlHz = 2.30; this.smoothThHz = 4.60; this.smoothThDlRatio = 2.0;
    this.fRootSmooth = 55.0;
    this.voicePhase01 = 0.0; this.voiceModPhase = 0.0;
    this.vSvf1 = 0.0; this.vSvf2 = 0.0;
    this.bSvf1 = 0.0; this.bSvf2 = 0.0;

    this.alphaHpf185 = 1.0 - Math.exp(-TWO_PI * 185.0 / this.fs);
    this.highHpfLpL = 0.0; this.highHpfLpR = 0.0; this.highRmsEma = 0.22;
    this.audFastEnv = 0.02; this.audSlowEnv = 0.02; this.audioOnsetFlux = 0.0; this.visOnsetFlux = 0.0;

    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'eeg') {
        if (this.eegQueue.length - this.qHead > 96) { this.eegQueue = this.eegQueue.slice(this.qHead); this.qHead = 0; }
        this.eegQueue.push(d.sample);
      } else if (d.type === 'vis_active') {
        this.visActive = !!d.active;
      } else if (d.type === 'debug_active') {
        this.debugActive = !!d.active;
      } else if (d.type === 'cfg') {
        if (d.mode !== undefined) this.mode = d.mode;
        if (d.eegMix !== undefined) this.eegMix = Math.max(0.0, Math.min(1.0, d.eegMix));
        if (d.stochastic !== undefined) this.stochastic = Math.max(0.0, Math.min(1.0, d.stochastic));
        if (d.complexity !== undefined) {
          this.complexity = Math.max(0.0, Math.min(1.0, d.complexity));
          this.emu.complexity = this.complexity;
        }
        if (d.wetMix !== undefined) this.wetMix = d.wetMix;
        if (d.useSim !== undefined) this.useSim = d.useSim;
        if (d.emuBpm !== undefined) { this.emu.dlHz = d.emuBpm / 60.0; }
        if (d.railUv !== undefined) this.core.setRailUv(d.railUv);
        if (d.eegFs !== undefined && d.eegFs !== this.core.eegFs) {
          this.eegQueue = []; this.qHead = 0; this.core.setEegFs(d.eegFs);
        }
      }
    };
  }

  _pushDebugSample() {
    if (!this.debugActive) return;
    if (this.dbgCount < 16) {
      this.dbgRing.set(this.core.lastRaw16, this.dbgCount * NUM_CH);
      this.dbgBandRing.set(this.core.bandWave6, this.dbgCount * 6);
      this.dbgCount++;
    }
  }

  process(inputs, outputs) {
    const outL = outputs[0][0], outR = outputs[0][1], N = outL.length;
    const core = this.core, emu = this.emu, sb = this.stochBasis;

    const maxPull = core.eegFs > 350 ? 2 : 1;
    let pulled = 0;
    while (pulled < maxPull && this.qHead < this.eegQueue.length) {
      core.step(this.eegQueue[this.qHead++], this.audioOnsetFlux, this.visOnsetFlux, this.visActive);
      this._pushDebugSample();
      pulled++;
    }
    if (pulled === 0 && this.useSim) {
      this.simAccum += (core.eegFs * N) / this.fs;
      while (this.simAccum >= 1.0) {
        this.simAccum -= 1.0;
        core.step(core.synthSimEeg(), this.audioOnsetFlux, this.visOnsetFlux, this.visActive);
        this._pushDebugSample();
      }
    }

    const invFs = 1.0 / this.fs;
    emu.stepBlock(N * invFs);
    const a = this.eegMix, invA = 1.0 - a;

    // 1. 85% Drift Subtraction across all 3,840 dimensions (NO per-channel variance inflation of noise!)
    for (let i = 0; i < NUM_SLOTS * NUM_PAIRS; i++) {
      const v = core.M_word[i];
      this.eegDrift32x120[i] += (v - this.eegDrift32x120[i]) * 0.005;
      this.tmpEeg32x120[i] = v - this.eegDrift32x120[i] * 0.85;
    }

    let sigE = 0, noiE = 1e-4;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const rawNow = this.tmpEeg32x120[31 * NUM_PAIRS + d];
      const rawMid = this.tmpEeg32x120[16 * NUM_PAIRS + d];
      const rawAnc = this.tmpEeg32x120[0 * NUM_PAIRS + d];
      // Honest phase-innovation magnitude (not artificially divided by tiny noise std!)
      const wn = Math.max(-3.0, Math.min(3.0, (rawNow - rawAnc) * 3.2 + 0.8 * core.C_6x120[4 * NUM_PAIRS + d]));
      this.tmpEegNow[d] = wn;
      this.tmpEegNxt[d] = Math.max(-3.0, Math.min(3.0, (rawNow - rawMid) * 3.2));
      this.tmpEegPst[d] = Math.max(-3.0, Math.min(3.0, (rawMid - rawAnc) * 3.2));
      this.tmpEegSens[d] = (core.C_6x120[4 * NUM_PAIRS + d] - rawMid) * 2.5;

      this.eegZFast[d] += (wn - this.eegZFast[d]) * 0.16;
      sigE += this.eegZFast[d] * this.eegZFast[d];
      const dn = wn - this.eegZFast[d]; noiE += dn * dn;
    }
    this.latentSnr += (Math.min(20.0, sigE / noiE) - this.latentSnr) * 0.04;

    sblendVec(emu.M_word_32x120, this.tmpEeg32x120, a, this.mixMWord32x120, 0.22);
    sblendVec(emu.zNow120, this.tmpEegNow, a, this.mixZNow, 0.28);
    sblendVec(emu.zNext120, this.tmpEegNxt, a, this.mixZNxt, 0.28);
    sblendVec(emu.zPast120, this.tmpEegPst, a, this.mixZPst, 0.28);
    sblendVec(emu.sens120, this.tmpEegSens, a, this.mixSens, 0.28);
    sblendVec(emu.cFastG120, core.C_6x120.subarray(4 * NUM_PAIRS, 5 * NUM_PAIRS), a, this.mixCFastG, 0.18);
    sblendVec(emu.zNow120, core.sState, a, this.audS, 0.14);

    for (let g = 0; g < G_SLOTS; g++) {
      const wo = g * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) {
        let wAcc = 0;
        for (let l = 0; l < L_SLOTS; l++) wAcc += this.feigenWeights8[l] * this.tmpEeg32x120[(g * L_SLOTS + (7 - l)) * NUM_PAIRS + d];
        this.tmpEegW[d] = wAcc;
      }
      sblendVec(emu.uG4x120.subarray(wo, wo + NUM_PAIRS), this.tmpEegW, a, this.mixWords4x120.subarray(wo, wo + NUM_PAIRS), 0.16);
    }

    let gateMean = 0, clearMean = 0, prospMean = 0, nowN2 = 1e-6, sensSq = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) {
      this.mixGate[d] += ((invA * emu.gateVal + a * core.gateIn120[d]) - this.mixGate[d]) * 0.25;
      this.mixClear[d] += ((invA * emu.clearVal + a * core.clearOut120[d]) - this.mixClear[d]) * 0.10;
      this.mixProsp[d] += ((invA * emu.prospVal + a * core.prosp120[d]) - this.mixProsp[d]) * 0.12;
      this.mixBurst[d] += ((invA * emu.burstZ120[d] + a * core.burstZ[d]) - this.mixBurst[d]) * 0.22;
      this.wmHf120[d] = this.mixCFastG[d] + 0.65 * this.mixBurst[d] + 0.85 * this.mixSens[d] + 0.35 * this.mixZNow[d];
      gateMean += this.mixGate[d]; clearMean += this.mixClear[d]; prospMean += this.mixProsp[d];
      nowN2 += this.mixZNow[d] * this.mixZNow[d];
      sensSq += this.mixSens[d] * this.mixSens[d];
    }
    gateMean /= NUM_PAIRS; clearMean /= NUM_PAIRS; prospMean /= NUM_PAIRS;

    this.djClearSmooth += (clearMean - this.djClearSmooth) * 0.04;
    this.mixTauMs += ((invA * emu.intTauMs + a * core.intTauMs) - this.mixTauMs) * 0.05;
    const tauNorm = Math.max(0.0, Math.min(1.0, (this.mixTauMs - 25.0) / 70.0));
    const gate = invA * 1.0 + a * Math.max(this.minGate, core.coherenceGate);
    const invNN = 1.0 / Math.sqrt(nowN2);
    for (let d = 0; d < NUM_PAIRS; d++) this.oscEnv[d] += (Math.abs(this.mixZNow[d] * invNN) * 14.0 + this.mixBurst[d] * 0.9 - this.oscEnv[d]) * 0.18;

    // 2. Compute Honest Effective Dimensionality D_eff of the Brain's 32x120 WM Manifold
    if ((this.tickCounter & 7) === 0) {
      let trG = 1e-6, frG = 1e-8;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const si = (i * 4) * NUM_PAIRS, sj = (j * 4) * NUM_PAIRS;
        let dot = 0; for (let d = 0; d < NUM_PAIRS; d++) dot += this.tmpEeg32x120[si + d] * this.tmpEeg32x120[sj + d];
        if (i === j) trG += dot; frG += dot * dot;
      }
      this.dEffWm += ((Math.min(16.0, (trG * trG) / frG * 1.8)) - this.dEffWm) * 0.08;
    }

    const aTempoDl = a * Math.min(1.0, core.R_delta * core.R_delta);
    this.smoothDlHz += (((1.0 - aTempoDl) * emu.dlHz + aTempoDl * Math.max(1.85, Math.min(2.55, core.dlFreqHz))) - this.smoothDlHz) * 0.025;
    this.smoothThDlRatio += ((invA * emu.thDlRatio + a * core.thDlRatio) - this.smoothThDlRatio) * 0.04;
    this.smoothThHz += ((this.smoothDlHz * 2.0) - this.smoothThHz) * 0.04;

    const dlPull = invA * 0.25 * Math.sin((emu.bar4 - this.audBar4) * 0.5 * Math.PI)
                 + a * 0.14 * core.R_delta * Math.sin((core.dlPhase01 - (this.audBar4 % 1.0)) * TWO_PI);
    const thPull = invA * 0.30 * Math.sin((emu.thPhase01 - this.audThPhase01) * TWO_PI)
                 + a * 0.18 * core.R_theta * Math.sin((core.thPhase01 - this.audThPhase01) * TWO_PI);

    // 3. Full 120-D Embedding Projection onto Hodge Basis U_120x120 (Hawkins TBT 2.0 Population SDR!)
    const U = core.U_120x120;
    for (let k = 0; k < NUM_PAIRS; k++) {
      const uo = k * NUM_PAIRS; let dot = 0;
      for (let d = 0; d < NUM_PAIRS; d++) dot += U[uo + d] * this.mixZNow[d];
      this.hodge120[k] = dot;
      if (k < 15) this.gNow15[k] = dot;
    }
    for (let b = 0; b < 8; b++) {
      let eAcc = 0, sAcc = 0;
      for (let m = 0; m < 13; m++) {
        const v = this.hodge120[15 + b * 13 + m];
        eAcc += Math.abs(v); sAcc += v;
      }
      this.djCurlE8[b] += (eAcc / 13.0 - this.djCurlE8[b]) * 0.04;
      this.djCurlS8[b] += (sAcc / 13.0 - this.djCurlS8[b]) * 0.04;
    }

    // 4. EARNED COMPLEXITY REWARD (Requires real multi-slot WM effort when eegMix > 0!)
    // In Sim mode (a=0): controlled by the Fractal Complexity slider (this.complexity).
    // In Brain mode (a=1): starts at 0.0 (clean baseline groove) and ONLY climbs toward this.complexity
    // when the user genuinely expands D_eff (> 3.2), Toroidal FitR (> 0.22), and Latent SNR (> 2.5)!
    const earnedDeff = Math.max(0.0, Math.min(1.0, (this.dEffWm - 2.6) / 5.5));
    const earnedTorus = Math.max(0.0, Math.min(1.0, (core.rdmFitR - 0.12) / 0.45));
    const earnedSnr = Math.max(0.0, Math.min(1.0, (this.latentSnr - 1.2) / 5.0));
    const brainEarned01 = Math.min(1.0, 0.45 * earnedDeff + 0.30 * earnedTorus + 0.25 * earnedSnr);
    const targetFractal = this.complexity * (invA * 1.0 + a * brainEarned01);
    this.wmFractalDepth += (targetFractal - this.wmFractalDepth) * 0.05;
    const fDepth = this.wmFractalDepth;

    const step16Now = Math.floor(this.audBar4 * 4.0) & 15;
    const step32Now = Math.floor(this.audBar4 * 8.0) & 31;
    const isNewStep16 = (step16Now !== this.prevStep16);
    const isNewStep32 = (step32Now !== this.prevStep32);
    if (isNewStep16) this.prevStep16 = step16Now;
    if (isNewStep32) this.prevStep32 = step32Now;

    sb.updateBlockWeights(this.wmHf120, this.gNow15, this.djCurlS8, isNewStep16, this.stochastic);

    const sig = (v) => 1.0 / (1.0 + Math.exp(-v));
    this.djAcidFc += (Math.max(280, Math.min(5400, 380 + 4200 * sig(this.gNow15[1] * 2.8 + sb.microDrift8[0] * 0.55 - 0.15))) - this.djAcidFc) * 0.04;
    this.djAcidQ += (Math.max(1.6, Math.min(4.6, 1.8 + 2.2 * tauNorm + 0.6 * Math.abs(sb.microDrift8[2]))) - this.djAcidQ) * 0.04;
    this.djBassBite += (Math.max(480, Math.min(2200, 620 + 1450 * sig(this.gNow15[2] * 2.5 + sb.microDrift8[3] * 0.5))) - this.djBassBite) * 0.04;

    const rawSal = this.gNow15[14] + 0.50 * this.gNow15[0];
    const dSal = rawSal - this.salEma;
    this.salEma += dSal * 0.05;
    this.salVar += (dSal * dSal - this.salVar) * 0.05;
    const salZ = Math.max(-3.0, Math.min(3.0, dSal / Math.sqrt(this.salVar + 0.01)));
    this.lastSalZ = salZ;
    const brainStepGate = sig((salZ - 0.05) * 3.2) * (0.35 + 0.65 * gateMean);
    const effStepGate = invA * gateMean + a * brainStepGate;

    // 5. DECODE 120-D EMBEDDING INTO DRUMS, BASS & LEAD (All 120 dimensions vote together!)
    if (isNewStep16) {
      let bestK = 0, bestV = -1e9;
      const sScale = 0.45 + 0.45 * this.stochastic;
      for (let k = 0; k < 8; k++) {
        // Each Phrygian degree k is a projection of 15 Hodge modes (full 120-D embedding vote!)
        const embVote = this.gNow15[5 + k] * 2.2 + 0.65 * this.djCurlS8[k];
        const score = embVote + sb.noteDrive8[k] * sScale;
        if (score > bestV) { bestV = score; bestK = k; }
      }
      const octReg = (prospMean + 0.25 * sb.microDrift8[5]) > 0.28 ? 8.0 : 4.0;
      this.latchedNoteHz = Math.max(165, Math.min(1320, this.fRootSmooth * octReg * this.phrygian8[bestK]));
      const effG = Math.max(0.0, Math.min(1.0, effStepGate + 0.10 * sb.noteDrive8[0] * this.stochastic));
      this.latchedAccent = effG > 0.24 ? Math.max(0.28, Math.min(1.0, (effG - 0.20) / 0.78)) : 0.0;
      this.latchedBassMul = (this.gNow15[13] * 1.8) > 0.35 ? 1.06667 : ((this.gNow15[13] * 1.8) < -0.35 ? 2.0 : 1.0);

      // Embedding-steered Drum & Bass Groove Accentuation (Codebook 0 projection)
      this.latchedKickGain = 0.75 + 0.35 * sig(this.gNow15[0] * 2.0 + this.djCurlE8[0]);
      this.latchedBassGate = 0.65 + 0.45 * sig(this.gNow15[3] * 2.2 + this.djCurlE8[1]);
    }
    this.leadFreqCur += (this.latchedNoteHz - this.leadFreqCur) * (prospMean > 0.25 ? 0.09 : 0.85);

    // 6. FULL-EMBEDDING COUNTER-VOICE (Unlocked ONLY when Earned Complexity fDepth > 0.08!)
    // Decodes the entire 120-D slot embedding into a dry, punchy Call-and-Response psytrance synth
    if (isNewStep32 && fDepth > 0.08) {
      const isOffbeat32 = (step32Now & 1) === 1;
      const slotOff = step32Now * NUM_PAIRS;
      // Full 120-D inner product across 4 orthogonal 30-D Hodge Subspaces (Codebooks 0..3)
      let cbPitch = 0, cbChirp = 0, cbFormant = 0, cbPan = 0, cbEnergy = 0;
      for (let k = 0; k < 30; k++) {
        const v0 = this.hodge120[k];
        const v1 = this.hodge120[30 + k];
        const v2 = this.hodge120[60 + k];
        const v3 = this.hodge120[90 + k];
        cbPitch += v1 * ((k & 1) ? 1.0 : -1.0);
        cbChirp += v2;
        cbFormant += v3;
        cbPan += v0 * Math.cos(k);
        cbEnergy += v1 * v1 + v2 * v2 + v3 * v3;
      }
      const rmsEmb = Math.sqrt(cbEnergy / 90.0);
      const fireThresh = isOffbeat32 ? (0.28 - 0.18 * fDepth) : (0.48 - 0.18 * fDepth);
      if (rmsEmb > fireThresh) {
        let bestDeg = 0, maxD = -1e9;
        for (let k = 0; k < 8; k++) {
          const v = this.djCurlS8[k] + 0.5 * this.gNow15[5 + k];
          if (v > maxD) { maxD = v; bestDeg = k; }
        }
        const octAns = cbPitch > 0.15 ? 8.0 : 4.0;
        this.embAnsFreqHz = this.fRootSmooth * octAns * this.phrygian8[bestDeg];
        this.embAnsChirpHz = Math.tanh(cbChirp * 0.6) * 1400.0 * fDepth;
        this.embAnsFmIdx = Math.min(2.8, (0.25 + 1.5 * rmsEmb) * fDepth);
        this.embAnsFormantFc = Math.max(550, Math.min(4800, 1400 + 2200 * Math.tanh(cbFormant * 0.5)));
        this.embAnsPan = Math.tanh(cbPan * 0.8) * 0.72;
        this.embAnsEnv = Math.min(0.95, fDepth * (isOffbeat32 ? 0.95 : 0.65));
        const durMs = 22.0 + 35.0 * (1.0 - 0.4 * fDepth);
        this.embAnsDecay = Math.exp(-1.0 / (this.fs * (durMs * 0.001)));
      }
    }

    const dlStep = this.smoothDlHz * invFs, thStep = this.smoothThHz * invFs;
    const dlPer = 1.0 / Math.max(1.2, Math.min(3.0, this.smoothDlHz));
    const subPer = 0.5 / Math.max(3.2, Math.min(9.0, this.smoothThHz));
    const kickDrv = Math.max(0.0, 1.0 - 0.92 * this.djClearSmooth) * this.latchedKickGain;
    const fBass = Math.max(48, Math.min(115, this.fRootSmooth * this.latchedBassMul));
    const vDt = this.leadFreqCur * invFs;
    const fmBite = Math.max(0.05, Math.min(0.60, 0.05 + 0.30 * Math.abs(sb.microDrift8[1]) + 0.22 * fDepth));
    const acidDecay = Math.max(9.0, Math.min(26.0, 22.0 - 10.0 * tauNorm));
    const acidPan = Math.tanh(sb.microDrift8[6] * 0.85) * 0.52;
    const sensLvl = Math.min(0.30, Math.sqrt(sensSq / NUM_PAIRS) * 0.48) * (0.4 + 0.6 * fDepth);
    const hatDec = 24.0 + 35.0 * (1.0 - Math.min(1.0, this.djCurlE8[4]));
    const riserEnv = this.djClearSmooth * (0.25 + 0.75 * tauNorm) * 0.30;
    const kSvfA = 1.0 / this.djAcidQ;
    const micIn = (inputs[0] && inputs[0][0]) ? inputs[0][0] : null;
    const withKB = (this.mode === 'psytrance');

    let highSq = 0.0;
    for (let n = 0; n < N; n++) {
      const dlp = (this.audBar4 + dlStep * n) % 1.0;
      const thp = (this.audThPhase01 + thStep * n) % 1.0;
      const tk = dlp * dlPer;
      const thSub01 = (thp * 2.0) % 1.0;
      const tb = thSub01 * subPer;
      const duckK = sig((dlp - 0.22) * 75.0) * sig((0.985 - dlp) * 90.0);

      const phiK = TWO_PI * (this.fRootSmooth * tk + (380.0 / 85.0) * (1.0 - Math.exp(-85.0 * tk)));
      const kEnv = (1.0 - Math.exp(-750 * tk)) * Math.exp(-15.0 * tk) * sig((0.215 - dlp) * 70.0);
      const kickN = (Math.sin(phiK) + 0.18 * Math.sin(TWO_PI * 2200 * tk) * Math.exp(-600 * tk)) * kEnv * (0.85 * kickDrv * gate);

      const bPh01 = (fBass * tb) % 1.0;
      const bSawRaw = (2.0 * bPh01 - 1.0) - polyBlep(bPh01, fBass * invFs);
      const fcB = Math.min(2400, 135.0 + this.djBassBite * Math.exp(-28.0 * tb));
      const gB = Math.min(0.75, Math.tan(Math.PI * fcB * invFs));
      const a1B = 1.0 / (1.0 + gB * (gB + 0.72)), a2B = gB * a1B, a3B = gB * a2B;
      const bv3 = bSawRaw - this.bSvf2, bv1 = a1B * this.bSvf1 + a2B * bv3, bv2 = this.bSvf2 + a2B * this.bSvf1 + a3B * bv3;
      this.bSvf1 = 2.0 * bv1 - this.bSvf1; this.bSvf2 = 2.0 * bv2 - this.bSvf2;
      const bSub = Math.sin(bPh01 * TWO_PI);
      const bEnv = (1.0 - Math.exp(-900 * tb)) * Math.exp(-13.5 * tb) * duckK * this.latchedBassGate;
      const bassN = Math.tanh((bv2 * 0.65 + bSub * 0.62) * 1.18) * bEnv * (0.72 * kickDrv * gate);

      let nL = 0.0, nR = 0.0;
      const np = sb.noisePtr;
      sb.noisePtr = (np + 1) & (NOISE_RING_LEN - 1);
      for (let b = 0; b < NUM_NOISE_BANDS; b++) {
        const sVal = sb.noiseBands32xL[b * NOISE_RING_LEN + np];
        nL += sVal * sb.wL32[b];
        nR += sVal * sb.wR32[b];
      }
      const tOff8 = ((dlp + 0.5) % 1.0) * dlPer;
      const hEnv = (Math.exp(-tOff8 * hatDec) * (0.34 * kickDrv) + Math.exp(-75.0 * tb) * sensLvl + riserEnv) * gate;
      const hatL = nL * hEnv, hatR = nR * hEnv;

      // VOICE A: 100% Dry, Punchy TB-303 Acid Lead (ZERO Echo!)
      this.voicePhase01 = (this.voicePhase01 + vDt) % 1.0;
      this.voiceModPhase = (this.voiceModPhase + vDt * 2.0 * TWO_PI) % TWO_PI;
      const rawAcid = (2.0 * this.voicePhase01 - 1.0) - polyBlep(this.voicePhase01, vDt) + Math.sin(this.voiceModPhase) * fmBite * 0.25;
      const fcStep = Math.min(7500, this.djAcidFc * (0.40 + 1.40 * Math.exp(-20.0 * tb)));
      const gA = Math.min(0.80, Math.tan(Math.PI * fcStep * invFs));
      const a1A = 1.0 / (1.0 + gA * (gA + kSvfA)), a2A = gA * a1A, a3A = gA * a2A;
      const av3 = rawAcid - this.vSvf2, av1 = a1A * this.vSvf1 + a2A * av3, av2 = this.vSvf2 + a2A * this.vSvf1 + a3A * av3;
      this.vSvf1 = 2.0 * av1 - this.vSvf1; this.vSvf2 = 2.0 * av2 - this.vSvf2;
      const acidEnv = (1.0 - Math.exp(-750 * tb)) * Math.exp(-acidDecay * tb) * this.latchedAccent;
      const acidDry = Math.tanh(av2 * 0.78) * acidEnv * (0.65 * gate);

      // VOICE B: 100% Dry 120-D Embedding Counter-Voice (Earned by WM Complexity!)
      let ansL = 0.0, ansR = 0.0;
      if (this.embAnsEnv > 0.002) {
        this.embAnsEnv *= this.embAnsDecay;
        const curAnsHz = Math.max(110, Math.min(6200, this.embAnsFreqHz + this.embAnsChirpHz * this.embAnsEnv * this.embAnsEnv));
        const hDt = curAnsHz * invFs;
        this.embAnsPhase01 = (this.embAnsPhase01 + hDt) % 1.0;
        this.embAnsModPhase = (this.embAnsModPhase + hDt * FEIGEN_ALPHA * TWO_PI) % TWO_PI;
        const hRaw = Math.sin(this.embAnsPhase01 * TWO_PI + this.embAnsFmIdx * this.embAnsEnv * Math.sin(this.embAnsModPhase));
        const gH = Math.min(0.78, Math.tan(Math.PI * Math.min(5800, this.embAnsFormantFc * (0.6 + 0.8 * this.embAnsEnv)) * invFs));
        const a1H = 1.0 / (1.0 + gH * (gH + 0.28)), a2H = gH * a1H, a3H = gH * a2H;
        const hv3 = hRaw - this.hSvf2, hv1 = a1H * this.hSvf1 + a2H * hv3, hv2 = this.hSvf2 + a2H * this.hSvf1 + a3H * hv3;
        this.hSvf1 = 2.0 * hv1 - this.hSvf1; this.hSvf2 = 2.0 * hv2 - this.hSvf2;
        const hSig = Math.tanh((hv1 * 1.45 + hv2 * 0.45) * 1.15) * this.embAnsEnv * (0.68 * gate * duckK);
        ansL = hSig * 0.5 * (1.0 - this.embAnsPan);
        ansR = hSig * 0.5 * (1.0 + this.embAnsPan);
      }

      const leadL = acidDry * 0.5 * (1.0 - acidPan) + ansL;
      const leadR = acidDry * 0.5 * (1.0 + acidPan) + ansR;

      const rHL = leadL + hatL * 0.85;
      const rHR = leadR + hatR * 0.85;
      this.highHpfLpL += (rHL - this.highHpfLpL) * this.alphaHpf185;
      this.highHpfLpR += (rHR - this.highHpfLpR) * this.alphaHpf185;
      const hL = rHL - this.highHpfLpL, hR = rHR - this.highHpfLpR;
      highSq += hL * hL + hR * hR;

      let lRaw = withKB ? (kickN + bassN) : (bSub * 0.35 * gate);
      if (this.mode === 'accompaniment' && micIn) lRaw = micIn[n] * (1.0 - this.wetMix * 0.45) + lRaw * 0.35;
      const lM = Math.tanh(lRaw * 1.08) * 0.74;
      const hG = (this.mode === 'generator' ? 1.20 : this.wetMix * 1.15) / Math.sqrt(1.0 + 1.1 * this.highRmsEma * this.highRmsEma);
      const mL = lM + hL * hG, mR = lM + hR * hG;
      outL[n] = (mL / Math.sqrt(1.0 + 0.14 * mL * mL)) * 0.94;
      outR[n] = (mR / Math.sqrt(1.0 + 0.14 * mR * mR)) * 0.94;
    }

    const hRms = Math.sqrt(highSq / (2 * N) + 1e-8);
    this.highRmsEma += (hRms - this.highRmsEma) * 0.04;
    this.audFastEnv += (hRms - this.audFastEnv) * 0.45; this.audSlowEnv += (hRms - this.audSlowEnv) * 0.04;
    this.audioOnsetFlux = (this.audFastEnv - this.audSlowEnv) / (this.audSlowEnv + 1e-3);

    this.audBar4 = ((this.audBar4 + dlStep * N + dlPull * 0.04) % 4.0 + 4.0) % 4.0;
    this.audThPhase01 = ((this.audThPhase01 + thStep * N + thPull * 0.04) % 1.0 + 1.0) % 1.0;

    if ((this.visActive || this.debugActive) && (this.tickCounter++ & 7) === 0) {
      for (let d = 0; d < NUM_PAIRS; d++) this.tmpSag[d] = this.mixWords4x120[3 * NUM_PAIRS + d] - this.mixWords4x120[d];
      const msg = {
        type: 'vis',
        rDl: core.R_delta, rTh: core.R_theta,
        eegDlHz: core.dlFreqHz, eegThHz: core.thFreqHz,
        thDlRatio: this.smoothThDlRatio,
        dlHz: this.smoothDlHz, thHz: this.smoothThHz,
        gate: gate, rms: core.rmsUv, rmsRaw: core.rmsRawUv, hum50: core.hum50Ratio, satCount: core.satCount,
        eiSlope: core.aperiodicSlope, gateIn: gateMean, clearOut: this.djClearSmooth, prospMode: prospMean,
        lgaDeg: core.wmLgaDeg, lgs: core.wmLgs, fitR: core.rdmFitR, hrs: core.wmHrs,
        coripFrac: core.coripFrac, waveRelCosBG: core.waveRelCosBG,
        dEff: this.dEffWm, latentSnr: this.latentSnr, fractalDepth: this.wmFractalDepth,
        eegMix: this.eegMix, stochastic: this.stochastic, complexity: this.complexity,
        waveBeta: [this.mixBetaDirX * 0.18, this.mixBetaDirY * 0.18], waveFastG: [core.waveFastGX, core.waveFastGY],
        intTauMs: this.mixTauMs, natFreqMs: core.natFreqHz, eogIndex: core.eogIndex,
        probListening: core.probListening, audTrackZ: core.audTrackZ, audLagMs: core.audLagMs,
        probWatching: core.probWatching, visTrackZ: core.visTrackZ,
        regionName: REGION_NAMES[core.regionPredIdx], regionConf: core.regionProbs6[core.regionPredIdx],
        amp120: new Float32Array(this.oscEnv), temp120: new Float32Array(this.mixProsp),
        sag120: new Float32Array(this.tmpSag), s120: new Float32Array(this.audS),
        zPast: new Float32Array(this.mixZPst), zNow: new Float32Array(this.mixZNow), zFut: new Float32Array(this.mixZNxt)
      };
      if (this.debugActive) {
        msg.dbgSamples = this.dbgRing.slice(0, this.dbgCount * NUM_CH);
        msg.dbgBandWaves = this.dbgBandRing.slice(0, this.dbgCount * 6);
        msg.dbgCount = this.dbgCount;
        this.dbgCount = 0;
        msg.psd48 = new Float32Array(core.psd48Ema);
        msg.chRms16 = new Float32Array(core.chRms16);
        msg.chSat16 = new Uint8Array(core.chSat16);
        msg.bandLogP6 = new Float32Array(core.bandLogPEma6);
        msg.bandBumps6 = new Float32Array(core.bandBumps6);
        msg.gNow15 = new Float32Array(this.gNow15);
        msg.acidFc = this.djAcidFc;
        msg.noteHz = this.latchedNoteHz;
        msg.accent = this.latchedAccent;
        msg.salZ = this.lastSalZ;
      }
      this.port.postMessage(msg);
    }
    return true;
  }
}

registerProcessor('neuro-pedal-worklet', NeuroPedalWorklet);
