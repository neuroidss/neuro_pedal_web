import { WMCore, NUM_CH, NUM_PAIRS, G_SLOTS, L_SLOTS, TWO_PI, REGION_NAMES } from './wm_core.js';
import { IdealWMEmulator } from './wm_emulator.js';
import { SpectralStochasticBasisWeb, NOISE_RING_LEN, NUM_NOISE_BANDS } from './noise_basis.js';

const DELAY_LEN = 24000;

function polyBlep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1.0; }
  if (t > 1.0 - dt) { const x = (t - 1.0) / dt; return x * x + x + x + 1.0; }
  return 0.0;
}

function sblend120(emu, eeg, a, out, smooth) {
  let nE = 1e-8, nB = 1e-8;
  for (let d = 0; d < NUM_PAIRS; d++) { nE += emu[d] * emu[d]; nB += eeg[d] * eeg[d]; }
  const rE = Math.sqrt(nE), invE = 1.0 / rE, invB = 1.0 / Math.sqrt(nB);
  const invA = 1.0 - a;
  let nL = 1e-8;
  for (let d = 0; d < NUM_PAIRS; d++) {
    const v = invA * (emu[d] * invE) + a * (eeg[d] * invB);
    nL += v * v;
  }
  const sc = rE / Math.sqrt(nL);
  for (let d = 0; d < NUM_PAIRS; d++) {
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

    this.delayL = new Float32Array(DELAY_LEN);
    this.delayR = new Float32Array(DELAY_LEN);
    this.delayPtr = 0;

    this.eegZMean = new Float32Array(NUM_PAIRS);
    this.eegZVar = new Float32Array(NUM_PAIRS).fill(0.05);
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
    this.gNow15 = new Float32Array(15);
    this.djCurlE8 = new Float32Array(8).fill(0.25);
    this.djCurlS8 = new Float32Array(8);
    this.wGains4 = new Float32Array(4);
    this.wPans4 = new Float32Array(4);
    this.phrygian8 = [1.0, 1.06667, 1.25, 1.33333, 1.5, 1.6, 1.8, 2.0];
    this.wordHarm4 = [1.0, 1.5, 2.0, 2.5];

    this.djAcidFc = 950.0; this.djAcidQ = 2.6; this.djBassBite = 1050.0; this.djClearSmooth = 0.05;
    this.mixTauMs = 48.0; this.dEffWm = 8.0;
    this.mixBetaDirX = 1.0; this.mixBetaDirY = 0.0;
    this.salEma = 0.0; this.salVar = 0.15; this.lastSalZ = 0.0;

    this.prevStep16 = -1;
    this.latchedNoteHz = 220.0;
    this.latchedAccent = 0.0;
    this.latchedBassMul = 1.0;
    this.leadFreqCur = 220.0;

    this.audBar4 = 0.0; this.audThPhase01 = 0.0;
    this.smoothDlHz = 2.30; this.smoothThHz = 4.60;
    this.fRootSmooth = 55.0;
    this.voicePhase01 = 0.0; this.voiceModPhase = 0.0;
    this.vSvf1 = 0.0; this.vSvf2 = 0.0;
    this.bSvf1 = 0.0; this.bSvf2 = 0.0;
    this.wordPhases4 = new Float32Array(4); this.wordDetune4 = new Float32Array(4);
    this.wordFreqs4 = new Float32Array([110, 165, 220, 275]);
    this.ripShimmerPhase = 0.0; this.ripShimmerEnv = 0.0;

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
        if (d.wetMix !== undefined) this.wetMix = d.wetMix;
        if (d.useSim !== undefined) this.useSim = d.useSim;
        if (d.emuBpm !== undefined) { this.emu.dlHz = d.emuBpm / 60.0; this.emu.thHz = this.emu.dlHz * 2.0; }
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
      // Push 100% unaltered raw ADC sample for oscilloscope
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

    let sigE = 0, noiE = 1e-5;
    for (let d = 0; d < NUM_PAIRS; d++) {
      let zN = 0, zP = 0, zF = 0;
      for (let g = 0; g < G_SLOTS; g++) {
        const wg = core.wDelta[g];
        for (let l = 0; l < L_SLOTS; l++) {
          const v = core.M_word[(g * L_SLOTS + l) * NUM_PAIRS + d];
          zN += wg * core.wTheta[l] * v;
          zP += wg * core.wTheta[(l + 1) & 7] * v;
          zF += wg * core.wTheta[(l + 7) & 7] * v;
        }
      }
      const rawNow = zN + 0.30 * core.C_6x120[1 * NUM_PAIRS + d] + 0.25 * core.C_6x120[2 * NUM_PAIRS + d]
                   + 0.35 * core.C_6x120[3 * NUM_PAIRS + d] + 0.35 * core.C_6x120[4 * NUM_PAIRS + d];
      const dz = rawNow - this.eegZMean[d];
      this.eegZMean[d] += dz * 0.004;
      this.eegZVar[d] += (dz * dz + 1e-6 - this.eegZVar[d]) * 0.004;
      const invStd = 1.0 / Math.sqrt(this.eegZVar[d] + 1e-4);

      const wn = Math.max(-3.0, Math.min(3.0, dz * invStd));
      this.tmpEegNow[d] = wn;
      this.tmpEegNxt[d] = Math.max(-3.0, Math.min(3.0, (zF + 0.35 * core.C_6x120[3 * NUM_PAIRS + d] - this.eegZMean[d]) * invStd));
      this.tmpEegPst[d] = Math.max(-3.0, Math.min(3.0, (zP + 0.35 * core.C_6x120[4 * NUM_PAIRS + d] - this.eegZMean[d]) * invStd));
      this.tmpEegSens[d] = core.C_6x120[4 * NUM_PAIRS + d] - zN;

      this.eegZFast[d] += (wn - this.eegZFast[d]) * 0.15;
      sigE += this.eegZFast[d] * this.eegZFast[d];
      const dn = wn - this.eegZFast[d]; noiE += dn * dn;
    }
    this.latentSnr += (Math.min(20.0, sigE / noiE) - this.latentSnr) * 0.03;

    sblend120(emu.zNow120, this.tmpEegNow, a, this.mixZNow, 0.25);
    sblend120(emu.zNext120, this.tmpEegNxt, a, this.mixZNxt, 0.25);
    sblend120(emu.zPast120, this.tmpEegPst, a, this.mixZPst, 0.25);
    sblend120(emu.sens120, this.tmpEegSens, a, this.mixSens, 0.25);
    sblend120(emu.cFastG120, core.C_6x120.subarray(4 * NUM_PAIRS, 5 * NUM_PAIRS), a, this.mixCFastG, 0.14);
    sblend120(emu.zNow120, core.sState, a, this.audS, 0.10);

    const wbN = Math.sqrt(core.waveBetaX * core.waveBetaX + core.waveBetaY * core.waveBetaY + 1e-8);
    const bxT = invA * emu.betaDirX + a * (core.waveBetaX / wbN);
    const byT = invA * emu.betaDirY + a * (core.waveBetaY / wbN);
    const bTN = Math.sqrt(bxT * bxT + byT * byT + 1e-8);
    this.mixBetaDirX += ((bxT / bTN) - this.mixBetaDirX) * 0.05;
    this.mixBetaDirY += ((byT / bTN) - this.mixBetaDirY) * 0.05;

    for (let g = 0; g < G_SLOTS; g++) {
      const wo = g * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) {
        let wAcc = 0;
        for (let l = 0; l < L_SLOTS; l++) wAcc += core.wTheta[l] * core.M_word[(g * L_SLOTS + l) * NUM_PAIRS + d];
        const invStd = 1.0 / Math.sqrt(this.eegZVar[d] + 1e-4);
        this.tmpEegW[d] = Math.max(-3.0, Math.min(3.0, (wAcc - this.eegZMean[d]) * invStd));
      }
      sblend120(emu.uG4x120.subarray(wo, wo + NUM_PAIRS), this.tmpEegW, a, this.mixWords4x120.subarray(wo, wo + NUM_PAIRS), 0.10);
    }

    let gateMean = 0, clearMean = 0, prospMean = 0, nowN2 = 1e-6, ripSq = 1e-8, sensSq = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) {
      this.mixGate[d] += ((invA * emu.gateVal + a * core.gateIn120[d]) - this.mixGate[d]) * 0.25;
      this.mixClear[d] += ((invA * emu.clearVal + a * core.clearOut120[d]) - this.mixClear[d]) * 0.08;
      this.mixProsp[d] += ((invA * emu.prospVal + a * core.prosp120[d]) - this.mixProsp[d]) * 0.08;
      this.mixBurst[d] += ((invA * emu.burstZ120[d] + a * core.burstZ[d]) - this.mixBurst[d]) * 0.20;
      this.wmHf120[d] = this.mixCFastG[d] + 0.65 * this.mixBurst[d] + 0.85 * this.mixSens[d] + 0.35 * this.mixZNow[d];
      gateMean += this.mixGate[d]; clearMean += this.mixClear[d]; prospMean += this.mixProsp[d];
      nowN2 += this.mixZNow[d] * this.mixZNow[d];
      ripSq += this.mixBurst[d] * this.mixBurst[d]; sensSq += this.mixSens[d] * this.mixSens[d];
    }
    gateMean /= NUM_PAIRS; clearMean /= NUM_PAIRS; prospMean /= NUM_PAIRS;

    this.djClearSmooth += (clearMean - this.djClearSmooth) * 0.04;
    this.mixTauMs += ((invA * emu.intTauMs + a * core.intTauMs) - this.mixTauMs) * 0.05;
    const tauNorm = Math.max(0.0, Math.min(1.0, (this.mixTauMs - 25.0) / 70.0));
    const gate = invA * 1.0 + a * Math.max(this.minGate, core.coherenceGate);
    const invNN = 1.0 / Math.sqrt(nowN2);
    for (let d = 0; d < NUM_PAIRS; d++) this.oscEnv[d] += (Math.abs(this.mixZNow[d] * invNN) * 14.0 + this.mixBurst[d] * 0.9 - this.oscEnv[d]) * 0.18;
    this.ripShimmerEnv += (Math.max(0.0, Math.min(1.0, Math.sqrt(ripSq / NUM_PAIRS) - 0.15)) - this.ripShimmerEnv) * 0.14;

    if ((this.tickCounter & 7) === 0) {
      let trG = 1e-6, frG = 1e-8;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        let dot = 0; for (let d = 0; d < NUM_PAIRS; d++) dot += this.mixWords4x120[i * NUM_PAIRS + d] * this.mixWords4x120[j * NUM_PAIRS + d];
        if (i === j) trG += dot; frG += dot * dot;
      }
      this.dEffWm += ((Math.min(16.0, (trG * trG) / frG * 2.2)) - this.dEffWm) * 0.08;
    }

    const aTempoDl = a * Math.min(1.0, core.R_delta * core.R_delta);
    this.smoothDlHz += (((1.0 - aTempoDl) * emu.dlHz + aTempoDl * Math.max(1.85, Math.min(2.55, core.dlFreqHz))) - this.smoothDlHz) * 0.02;
    this.smoothThHz += ((this.smoothDlHz * 2.0) - this.smoothThHz) * 0.03;

    const dlPull = invA * 0.25 * Math.sin((emu.bar4 - this.audBar4) * 0.5 * Math.PI)
                 + a * 0.12 * core.R_delta * Math.sin((core.dlPhase01 - (this.audBar4 % 1.0)) * TWO_PI);
    const thPull = invA * 0.30 * Math.sin((emu.thPhase01 - this.audThPhase01) * TWO_PI)
                 + a * 0.15 * core.R_theta * Math.sin((core.thPhase01 - this.audThPhase01) * TWO_PI);

    const U = core.U_120x120;
    for (let k = 0; k < 15; k++) {
      const uo = k * NUM_PAIRS; let dot = 0;
      for (let d = 0; d < NUM_PAIRS; d++) dot += U[uo + d] * this.mixZNow[d];
      this.gNow15[k] = dot;
    }
    for (let b = 0; b < 8; b++) {
      const uo = (15 + b * 13) * NUM_PAIRS; let dot = 0;
      for (let d = 0; d < NUM_PAIRS; d++) dot += U[uo + d] * (this.mixCFastG[d] + this.mixZNow[d]);
      this.djCurlE8[b] += (Math.abs(dot) - this.djCurlE8[b]) * 0.015;
      this.djCurlS8[b] += (dot - this.djCurlS8[b]) * 0.015;
    }

    const step16Now = Math.floor(this.audBar4 * 4.0) & 15;
    const isNewStep = (step16Now !== this.prevStep16);
    if (isNewStep) this.prevStep16 = step16Now;

    sb.updateBlockWeights(this.wmHf120, this.gNow15, this.djCurlS8, isNewStep, this.stochastic);

    const sig = (v) => 1.0 / (1.0 + Math.exp(-v));
    this.djAcidFc += (Math.max(280, Math.min(5600, 380 + 4200 * sig(this.gNow15[1] * 2.8 + sb.microDrift8[0] * 0.55 - 0.2))) - this.djAcidFc) * 0.025;
    this.djAcidQ += (Math.max(1.6, Math.min(4.8, 1.8 + 2.4 * tauNorm + 0.7 * Math.abs(sb.microDrift8[2]))) - this.djAcidQ) * 0.025;
    this.djBassBite += (Math.max(480, Math.min(2200, 620 + 1450 * sig(this.gNow15[2] * 2.5 + sb.microDrift8[3] * 0.5))) - this.djBassBite) * 0.025;

    const rawSal = this.gNow15[14] + 0.50 * this.gNow15[0];
    const dSal = rawSal - this.salEma;
    this.salEma += dSal * 0.04;
    this.salVar += (dSal * dSal - this.salVar) * 0.04;
    const salZ = Math.max(-3.0, Math.min(3.0, dSal / Math.sqrt(this.salVar + 0.01)));
    this.lastSalZ = salZ;
    const brainStepGate = sig((salZ - 0.05) * 3.2) * (0.35 + 0.65 * gateMean);
    const effStepGate = invA * gateMean + a * brainStepGate;

    if (isNewStep) {
      let bestK = 0, bestV = -1e9;
      const sScale = 0.45 + 0.45 * this.stochastic;
      for (let k = 0; k < 8; k++) {
        const score = this.gNow15[5 + k] * 2.4 + sb.noteDrive8[k] * sScale;
        if (score > bestV) { bestV = score; bestK = k; }
      }
      const octReg = (prospMean + 0.25 * sb.microDrift8[5]) > 0.30 ? 8.0 : 4.0;
      this.latchedNoteHz = Math.max(165, Math.min(1100, this.fRootSmooth * octReg * this.phrygian8[bestK]));
      const effG = Math.max(0.0, Math.min(1.0, effStepGate + 0.10 * sb.noteDrive8[0] * this.stochastic));
      this.latchedAccent = effG > 0.26 ? Math.max(0.25, Math.min(1.0, (effG - 0.22) / 0.78)) : 0.0;
      this.latchedBassMul = (this.gNow15[13] * 1.8) > 0.35 ? 1.06667 : ((this.gNow15[13] * 1.8) < -0.35 ? 2.0 : 1.0);
    }
    this.leadFreqCur += (this.latchedNoteHz - this.leadFreqCur) * (prospMean > 0.30 ? 0.08 : 0.85);

    let wgES = 1e-6;
    for (let g = 0; g < G_SLOTS; g++) {
      let g0 = 0, g1 = 0, e2 = 1e-6; const wo = g * NUM_PAIRS;
      for (let d = 0; d < NUM_PAIRS; d++) { const wv = this.mixWords4x120[wo + d]; g0 += U[d] * wv; g1 += U[NUM_PAIRS + d] * wv; e2 += wv * wv; }
      const we = Math.sqrt(e2); this.wGains4[g] = we; wgES += we;
      this.wPans4[g] = Math.tanh(g1 * 1.8) * 0.78;
      this.wordFreqs4[g] += (Math.max(95, Math.min(900, this.fRootSmooth * 2.0 * this.wordHarm4[g] * (1.0 + 0.04 * Math.tanh(g0 * 1.4)))) - this.wordFreqs4[g]) * 0.008;
    }
    const padBoost = 0.22 + 0.18 * tauNorm + 0.22 * this.djClearSmooth;
    for (let g = 0; g < G_SLOTS; g++) this.wGains4[g] = (this.wGains4[g] / wgES) * padBoost;

    const dlStep = this.smoothDlHz * invFs, thStep = this.smoothThHz * invFs;
    const dlPer = 1.0 / Math.max(1.2, Math.min(3.0, this.smoothDlHz));
    const subPer = 0.5 / Math.max(3.2, Math.min(9.0, this.smoothThHz));
    const kickDrv = Math.max(0.0, 1.0 - 0.92 * this.djClearSmooth);
    const fBass = Math.max(48, Math.min(115, this.fRootSmooth * this.latchedBassMul));
    const vDt = this.leadFreqCur * invFs;
    const fmBite = Math.max(0.05, Math.min(0.55, 0.05 + 0.38 * Math.abs(sb.microDrift8[1])));
    const acidDecay = Math.max(7.0, Math.min(24.0, 22.0 - 13.0 * tauNorm));
    const acidPan = Math.tanh(sb.microDrift8[6] * 0.85) * 0.58;
    const dLen = Math.max(256, Math.min(DELAY_LEN - N - 1, Math.round(0.75 * this.fs / Math.max(1.2, Math.min(3.0, this.smoothDlHz)))));
    const delayFb = Math.max(0.18, Math.min(0.68, 0.28 + 0.32 * tauNorm + 0.14 * Math.abs(sb.microDrift8[7])));
    const sensLvl = Math.min(0.28, Math.sqrt(sensSq / NUM_PAIRS) * 0.48);
    const hatDec = 22.0 + 35.0 * (1.0 - Math.min(1.0, this.djCurlE8[4]));
    const riserEnv = this.djClearSmooth * (0.25 + 0.75 * tauNorm) * 0.32;
    const detMul = 1.003 + 0.004 * Math.min(1.0, Math.abs(sb.microDrift8[4]));
    const fRipInc = Math.max(1600, Math.min(6400, this.fRootSmooth * 32.0)) * TWO_PI * invFs;
    const kSvfA = 1.0 / this.djAcidQ;
    const micIn = (inputs[0] && inputs[0][0]) ? inputs[0][0] : null;
    const withKB = (this.mode === 'psytrance');

    let highSq = 0.0;
    for (let n = 0; n < N; n++) {
      const dlp = (this.audBar4 + dlStep * n) % 1.0;
      const thp = (this.audThPhase01 + thStep * n) % 1.0;
      const tk = dlp * dlPer, tb = ((thp * 2.0) % 1.0) * subPer;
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
      const bEnv = (1.0 - Math.exp(-900 * tb)) * Math.exp(-13.5 * tb) * duckK;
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
      const hEnv = (Math.exp(-tOff8 * hatDec) * (0.34 * kickDrv) + Math.exp(-65.0 * tb) * sensLvl + riserEnv) * gate;
      const hatL = nL * hEnv, hatR = nR * hEnv;

      this.voicePhase01 = (this.voicePhase01 + vDt) % 1.0;
      this.voiceModPhase = (this.voiceModPhase + vDt * 2.0 * TWO_PI) % TWO_PI;
      const rawAcid = (2.0 * this.voicePhase01 - 1.0) - polyBlep(this.voicePhase01, vDt) + Math.sin(this.voiceModPhase) * fmBite * 0.25;
      const fcStep = Math.min(7500, this.djAcidFc * (0.45 + 1.35 * Math.exp(-18.0 * tb)));
      const gA = Math.min(0.80, Math.tan(Math.PI * fcStep * invFs));
      const a1A = 1.0 / (1.0 + gA * (gA + kSvfA)), a2A = gA * a1A, a3A = gA * a2A;
      const av3 = rawAcid - this.vSvf2, av1 = a1A * this.vSvf1 + a2A * av3, av2 = this.vSvf2 + a2A * this.vSvf1 + a3A * av3;
      this.vSvf1 = 2.0 * av1 - this.vSvf1; this.vSvf2 = 2.0 * av2 - this.vSvf2;
      const acidEnv = (1.0 - Math.exp(-650 * tb)) * Math.exp(-acidDecay * tb) * this.latchedAccent;
      const acidDry = Math.tanh(av2 * 0.72) * acidEnv * (0.58 * gate);

      const dL = acidDry * 0.5 * (1.0 - acidPan), dR = acidDry * 0.5 * (1.0 + acidPan);
      const rPtr = (this.delayPtr - dLen + DELAY_LEN) % DELAY_LEN;
      const delL = this.delayL[rPtr], delR = this.delayR[rPtr];
      this.delayL[this.delayPtr] = dL + delR * delayFb;
      this.delayR[this.delayPtr] = dR + delL * delayFb;
      this.delayPtr = (this.delayPtr + 1) % DELAY_LEN;
      const leadL = dL + delL * 0.58, leadR = dR + delR * 0.58;

      let padL = 0, padR = 0; const pDk = (0.55 + 0.45 * duckK) * gate;
      for (let g = 0; g < G_SLOTS; g++) {
        const pi = this.wordFreqs4[g] * TWO_PI * invFs;
        this.wordPhases4[g] = (this.wordPhases4[g] + pi) % TWO_PI;
        this.wordDetune4[g] = (this.wordDetune4[g] + pi * detMul) % TWO_PI;
        const pw = (Math.sin(this.wordPhases4[g]) * 0.65 + Math.sin(this.wordDetune4[g]) * 0.35) * this.wGains4[g] * pDk;
        padL += pw * 0.5 * (1.0 - this.wPans4[g]); padR += pw * 0.5 * (1.0 + this.wPans4[g]);
      }

      this.ripShimmerPhase = (this.ripShimmerPhase + fRipInc) % TWO_PI;
      const ripAir = (Math.sin(this.ripShimmerPhase) * 0.6 + Math.sin(this.ripShimmerPhase * 1.5) * 0.4) * this.ripShimmerEnv * (0.20 * gate);

      const rHL = leadL + padL + hatL * 0.85 + ripAir;
      const rHR = leadR + padR + hatR * 0.85 - ripAir;
      this.highHpfLpL += (rHL - this.highHpfLpL) * this.alphaHpf185;
      this.highHpfLpR += (rHR - this.highHpfLpR) * this.alphaHpf185;
      const hL = rHL - this.highHpfLpL, hR = rHR - this.highHpfLpR;
      highSq += hL * hL + hR * hR;

      let lRaw = withKB ? (kickN + bassN) : (bSub * 0.35 * gate);
      if (this.mode === 'accompaniment' && micIn) lRaw = micIn[n] * (1.0 - this.wetMix * 0.45) + lRaw * 0.35;
      const lM = Math.tanh(lRaw * 1.08) * 0.72;
      const hG = (this.mode === 'generator' ? 1.20 : this.wetMix * 1.15) / Math.sqrt(1.0 + 1.2 * this.highRmsEma * this.highRmsEma);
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
        dlHz: this.smoothDlHz, thHz: this.smoothThHz,
        gate: gate, rms: core.rmsUv, rmsRaw: core.rmsRawUv, hum50: core.hum50Ratio, satCount: core.satCount,
        eiSlope: core.aperiodicSlope, gateIn: gateMean, clearOut: this.djClearSmooth, prospMode: prospMean,
        lgaDeg: core.wmLgaDeg, lgs: core.wmLgs, fitR: core.rdmFitR, hrs: core.wmHrs,
        coripFrac: core.coripFrac, waveRelCosBG: core.waveRelCosBG,
        dEff: this.dEffWm, latentSnr: this.latentSnr, eegMix: this.eegMix, stochastic: this.stochastic,
        waveBeta: [this.mixBetaDirX * 0.18, this.mixBetaDirY * 0.18], waveFastG: [core.waveFastGX, core.waveFastGY],
        intTauMs: this.mixTauMs, natFreqHz: core.natFreqHz, eogIndex: core.eogIndex,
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
