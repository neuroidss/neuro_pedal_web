import { WMCore, NUM_CH, NUM_PAIRS, NUM_SLOTS, TWO_PI } from './wm_core.js';
import { PsytranceHeterarchyWorld, BlindHeterarchySolver } from './wm_emulator.js';
import { SpectralStochasticBasisWeb, NOISE_RING_LEN, NUM_NOISE_BANDS } from './noise_basis.js';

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
    const rA = Math.sqrt(nA), rB = Math.sqrt(nB);
    const iA = 1.0 / rA, iB = 1.0 / rB;
    const rBlend = invA * rA + mix * rB;
    let nL = 1e-8;
    for (let d = 0; d < dim; d++) {
      const m = invA * (aArr[off + d] * iA) + mix * (bArr[off + d] * iB);
      nL += m * m;
    }
    const sc = rBlend / Math.sqrt(nL);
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
    this.Q_120x120 = this.solver.Q;
    this.stochBasis = new SpectralStochasticBasisWeb(this.core.U_120x120, this.fs);

    this.eegRing = new Float32Array(128 * NUM_CH);
    this.eegWrite = 0; this.eegRead = 0;
    this.tmpSample16 = new Float32Array(NUM_CH);

    this.M_agent = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.mBase120 = new Float32Array(NUM_PAIRS);
    this.mStep120 = new Float32Array(NUM_PAIRS);
    this.sSent120 = new Float32Array(NUM_PAIRS);
    this.sWord120 = new Float32Array(NUM_PAIRS);
    this.sStrk120 = new Float32Array(NUM_PAIRS);
    this.H_macro120 = new Float32Array(NUM_PAIRS);
    this.H_word120 = new Float32Array(NUM_PAIRS);
    this.H_live120 = new Float32Array(NUM_PAIRS);
    this.H_burst120 = new Float32Array(NUM_PAIRS);
    this.H_step120 = new Float32Array(NUM_PAIRS);
    this.fastBurst120 = new Float32Array(NUM_PAIRS);
    this.wmHf120 = new Float32Array(NUM_PAIRS);

    this.wSent64 = new Float32Array(NUM_SLOTS);
    this.wWord64 = new Float32Array(NUM_SLOTS);
    this.wLett64 = new Float32Array(NUM_SLOTS);
    let sS = 0, sW = 0, sL = 0;
    for (let s = 0; s < NUM_SLOTS; s++) {
      this.wSent64[s] = Math.exp(-(63 - s) / 36.0); sS += this.wSent64[s];
      this.wWord64[s] = Math.exp(-(63 - s) / 10.0); sW += this.wWord64[s];
      this.wLett64[s] = Math.exp(-(63 - s) / 2.2);  sL += this.wLett64[s];
    }
    for (let s = 0; s < NUM_SLOTS; s++) {
      this.wSent64[s] /= sS; this.wWord64[s] /= sW; this.wLett64[s] /= sL;
    }

    this.z12 = new Float32Array(12);
    this.zNow8 = new Float32Array(8);
    this.gNow15 = new Float32Array(15);
    this.djCurlS8 = new Float32Array(8);

    this.scales5x8 = new Float32Array(40);
    const sList = [
      [0, 1, 4, 5, 7, 8, 10, 12],
      [0, 1, 3, 5, 7, 8, 10, 12],
      [0, 2, 3, 6, 7, 8, 11, 12],
      [0, 2, 3, 7, 8, 10, 12, 14],
      [0, 2, 3, 5, 7, 9, 10, 12]
    ];
    for (let s = 0; s < 5; s++) this.scales5x8.set(makeScaleRatios(sList[s]), s * 8);
    this.roots5 = new Float32Array([46.249, 48.999, 51.913, 55.000, 58.270]);
    this.fm2Ratios4 = new Float32Array([1.0, 1.5, 2.0, 3.0]);

    this.audBar4 = 0.0; this.smoothDlHz = 2.30; this.fRootSmooth = 51.913;
    this.scaleIdx = 0; this.bassPat = 0; this.genBurstEnv = 0.0;
    this.prevStep16 = -1; this.prevBeat4 = -1;

    this.kGateLat = 1.0; this.kDoubleLat = 0.0;
    this.kRootLat = 51.913; this.kPunchLat = 340.0; this.kSweepLat = 82.0;
    this.kDecayLat = 14.5; this.kClickLat = 1950.0;

    this.bPhase = 0.0; this.bGateLat = 0.0; this.bFreqLat = 51.913; this.bDecayLat = 15.0;
    this.bSvf1 = 0.0; this.bSvf2 = 0.0;

    this.snGateLat = 0.0; this.snFreqLat = 185.0;
    this.hatChLat = 0.0; this.hatOhLat = 0.0;
    this.woodGateLat = 0.0; this.woodFreqLat = 311.0;

    this.v1Freq = 207.65; this.v1Gate = 0.0; this.v1Ratchet = 0.0; this.v1DecayLat = 15.0;
    this.v1Phase = 0.0; this.v1Cutoff = 1100.0;
    this.v1Svf1 = 0.0; this.v1Svf2 = 0.0; this.v1Svf3 = 0.0; this.v1Svf4 = 0.0;

    this.v2Freq = 311.13; this.v2Gate = 0.0; this.v2FmRatio = 1.5;
    this.v2Phase = 0.0; this.v2ModPh = 0.0;
    this.v2FormantF1 = 650.0; this.v2FormantF2 = 1600.0;
    this.v2F1Svf1 = 0.0; this.v2F1Svf2 = 0.0; this.v2F2Svf1 = 0.0; this.v2F2Svf2 = 0.0;

    this.alphaHpf185 = 1.0 - Math.exp(-TWO_PI * 185.0 / this.fs);
    this.highHpfLpL = 0.0; this.highHpfLpR = 0.0; this.highRmsEma = 0.20;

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

  _projectHolographic120(slotNow) {
    const M = this.M_agent, B = this.mBase120, Q = this.Q_120x120;
    const wS = this.wSent64, wW = this.wWord64, wL = this.wLett64, fb = this.fastBurst120;
    const headOff = 63 * NUM_PAIRS;
    const offNow = slotNow * NUM_PAIRS, offPrev = ((slotNow - 4) & 63) * NUM_PAIRS;

    let eSum = 0.0, mSum = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      B[d] += (M[headOff + d] - B[d]) * 0.00035;
      const baseD = 0.80 * B[d];
      const vm = M[offNow + d] - baseD;
      const vp = M[offPrev + d] - baseD;
      const dv = vm - vp;
      this.mStep120[d] = vm;
      eSum += vm * vm;
      mSum += dv * dv;

      let sSent = 0.0, sWord = 0.0, sLett = 0.0;
      for (let s = 0; s < NUM_SLOTS; s++) {
        const v = M[s * NUM_PAIRS + d] - baseD;
        sSent += v * wS[s];
        sWord += v * wW[s];
        sLett += v * wL[s];
      }
      sWord -= 0.30 * sSent;
      sLett -= 0.25 * sWord;
      this.sSent120[d] = sSent;
      this.sWord120[d] = sWord;
      this.sStrk120[d] = (M[headOff + d] - baseD) + 0.95 * fb[d] + 0.35 * sLett;
    }

    const Hm = this.H_macro120, Hw = this.H_word120, Hl = this.H_live120, Hb = this.H_burst120, Hs = this.H_step120;
    const sS120 = this.sSent120, sW120 = this.sWord120, sSt120 = this.sStrk120, mSt = this.mStep120;
    for (let k = 0; k < NUM_PAIRS; k++) {
      const qOff = k * NUM_PAIRS;
      let dm = 0.0, dw = 0.0, dl = 0.0, db = 0.0, ds = 0.0;
      for (let d = 0; d < NUM_PAIRS; d++) {
        const q = Q[qOff + d];
        dm += q * sS120[d];
        dw += q * sW120[d];
        dl += q * sSt120[d];
        db += q * fb[d];
        ds += q * mSt[d];
      }
      Hm[k] += (2.0 * Math.tanh(dm * 2.0) - Hm[k]) * 0.14;
      Hw[k] += (2.0 * Math.tanh(dw * 2.0) - Hw[k]) * 0.25;
      Hl[k] += (2.2 * Math.tanh(dl * 2.2) - Hl[k]) * 0.55;
      Hb[k] = db;
      Hs[k] = ds;
    }

    for (let i = 0; i < 3; i++) {
      this.z12[i] = Hm[i];
      this.z12[3 + i] = Hw[3 + i];
      this.z12[6 + i] = Hl[6 + i];
      this.z12[9 + i] = Hl[9 + i];
    }
    this.stepEnergy = Math.tanh(Math.sqrt(eSum + 1e-8) * 1.8);
    this.stepMotion = Math.tanh(Math.sqrt(mSum + 1e-8) * 2.2);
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
    sblendSlots(solver.M_word, core.M_word, a, this.M_agent, NUM_SLOTS, NUM_PAIRS, 0.45);

    let burstSq = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const fb = invA * solver.fastBurst120[d] + a * core.fastBurst120[d];
      this.fastBurst120[d] = fb;
      this.wmHf120[d] = fb + 0.65 * this.M_agent[(NUM_SLOTS - 1) * NUM_PAIRS + d];
      burstSq += fb * fb;
    }
    const burstPeak = Math.min(1.5, Math.sqrt(burstSq / NUM_PAIRS) * 4.2);
    this.genBurstEnv = Math.max(this.genBurstEnv * 0.92, Math.max(0.0, Math.min(1.0, burstPeak - 0.18)));

    const phaseQual = invA * 1.0 + a * core.phaseConsistency;
    const rNow = invA * solver.rWmSim + a * core.rWmBrain;
    this.rWmActive += (rNow - this.rWmActive) * 0.06;
    const targC = this.autoComplexity ? Math.max(this.cFloor, this.rWmActive) : this.cFloor;
    this.complexityC += (targC - this.complexityC) * 0.04;
    const epsNow = Math.min(1.0, Math.max(0.0, this.complexityC - this.rWmActive) / Math.max(1.0, this.complexityC));
    this.distortionEps += (epsNow - this.distortionEps) * 0.06;
    this.ckaFidelity += (phaseQual - this.ckaFidelity) * 0.06;

    const rad = Math.max(0.0, Math.min(1.0, (this.complexityC - 0.50) / 7.5));
    const thetaR = rad * (Math.PI * 0.46);
    const c_R = Math.cos(thetaR), s_R = Math.sin(thetaR);
    const wmMastery = Math.max(0.20, Math.min(1.0, (1.0 - 0.65 * this.distortionEps) * (0.4 + 0.6 * phaseQual)));

    const slotNow = Math.floor(this.audBar4 * 16.0) & 63;
    this._projectHolographic120(slotNow);
    const Hm = this.H_macro120, Hw = this.H_word120, Hl = this.H_live120, Hb = this.H_burst120, Hs = this.H_step120;
    const stepEnergy = this.stepEnergy, stepMotion = this.stepMotion;

    const targetBpm = Math.max(124.0, Math.min(164.0, 140.0 + (4.0 * c_R + 22.0 * s_R) * Math.tanh(Hm[0] * 0.85)));
    this.smoothDlHz += ((targetBpm / 60.0) - this.smoothDlHz) * 0.015;
    this.world.stepBlock(dtSec, this.smoothDlHz);

    const beat4 = Math.floor(this.audBar4) & 3;
    const isNewBeat = (beat4 !== this.prevBeat4);
    this.prevBeat4 = beat4;

    const step16 = Math.floor(this.audBar4 * 4.0) & 15;
    const isNew16 = (step16 !== this.prevStep16);
    this.prevStep16 = step16;

    if (isNewBeat) {
      const rIdx = Math.max(0, Math.min(4, Math.floor((0.5 + 0.49 * Math.tanh(Hw[3] * 0.95)) * 4.99)));
      const targRoot = (1.0 - 0.65 * s_R) * 51.913 + 0.65 * s_R * this.roots5[rIdx];
      this.fRootSmooth += (targRoot - this.fRootSmooth) * 0.45;
      const candScale = Math.max(0, Math.min(4, Math.floor((0.5 + 0.49 * Math.tanh(Hw[4] * 0.95)) * 4.99)));
      this.scaleIdx = s_R > 0.20 ? candScale : 0;

      const hKbeat = Hs[beat4];
      const kAnchorB = beat4 === 0 ? 1.0 : 0.92;
      const kWmB = sig(hKbeat * 2.2 + stepMotion * 1.4 + 0.4);
      const candKgate = c_R * kAnchorB + s_R * kWmB;
      this.kGateLat = candKgate > 0.42 ? candKgate : 0.0;
      this.kDoubleLat = (s_R > 0.35 && stepMotion > 0.55 && beat4 === 3) ? 1.0 : 0.0;
      this.kRootLat = this.fRootSmooth;
      this.kPunchLat = 330.0 + (40.0 * c_R + 130.0 * s_R) * sig(Hs[6]);
      this.kSweepLat = 78.0 + 28.0 * s_R * Math.tanh(Hs[7]);
      this.kDecayLat = 14.0 + 4.0 * s_R * Math.tanh(Hs[8]);
      this.kClickLat = 1950.0 + 750.0 * s_R * Math.tanh(Hs[9]);
    }

    const scOff = this.scaleIdx * 8;
    const isOffKick = (step16 & 3) !== 0 ? 1.0 : 0.0;
    const isOffAnd = (step16 & 3) === 2 ? 1.0 : 0.0;

    if (isNew16) {
      const bAnchor = isOffKick * (0.94 + 0.06 * isOffAnd);
      const bWmVel = isOffKick * sig(Hs[16] * 1.8 + stepEnergy * 1.4 + 0.5 * isOffAnd);
      this.bGateLat = c_R * bAnchor + s_R * (bWmVel > 0.36 ? bWmVel : 0.0);
      let bIntIdx = 0;
      if (s_R > 0.28 && Hs[20] > 0.65) bIntIdx = 4;
      else if (s_R > 0.45 && Hs[20] < -0.75) bIntIdx = 1;
      this.bFreqLat = this.fRootSmooth * this.scales5x8[scOff + bIntIdx];
      this.bDecayLat = 16.0 - 5.0 * s_R * Math.tanh(Hs[21]);

      let bestB = 0, bestBV = -1.0;
      for (let i = 0; i < 4; i++) {
        const av = Math.abs(Hw[16 + i]);
        if (av > bestBV) { bestBV = av; bestB = i; }
      }
      this.bassPat = bestB;

      const isBb = (step16 === 4 || step16 === 12) ? 1.0 : 0.0;
      this.hatChLat = c_R * (0.45 * isOffAnd + 0.15 * isOffKick) + s_R * (Hs[24] > 0.05 ? sig(Hs[24] * 2.0) * 0.55 : 0.0);
      this.hatOhLat = c_R * isOffAnd * 0.55 + s_R * ((Hs[25] > 0.55 && isOffKick > 0.5) ? 0.65 : 0.0);
      this.snGateLat = c_R * isBb * 0.65 + s_R * (Hs[26] > 0.42 ? sig(Hs[26] * 2.2) * 0.85 : 0.0);
      this.snFreqLat = 175.0 + 70.0 * sig(Hs[28]);
      this.woodGateLat = s_R * (stepMotion > 0.48 && Hs[27] > 0.35 ? 1.0 : 0.0) * (1.0 - isBb);
      const wDeg = Math.max(0, Math.min(7, Math.floor((0.5 + 0.49 * Math.tanh(Hs[29])) * 7.99)));
      this.woodFreqLat = this.fRootSmooth * 4.0 * this.scales5x8[scOff + wDeg];
    }

    for (let k = 0; k < 8; k++) { this.gNow15[5 + k] = Hl[64 + k]; this.djCurlS8[k] = Hl[72 + k]; this.zNow8[k] = this.z12[k]; }
    sb.updateBlockWeights(this.wmHf120, this.gNow15, this.djCurlS8, isNew16, this.stochastic);

    let bestDeg1 = 0, bestVal1 = -99.0, bestDeg2 = 0, bestVal2 = -99.0;
    for (let k = 0; k < 8; k++) {
      const l1 = Hl[32 + k] * 1.6 + 0.5 * Hw[32 + k];
      if (l1 > bestVal1) { bestVal1 = l1; bestDeg1 = k; }
      const l2 = Hl[49 + k] * 1.6 - 0.35 * l1;
      if (l2 > bestVal2) { bestVal2 = l2; bestDeg2 = k; }
    }
    const v1Oct = (Hw[40] > 0.65 && (step16 & 3) === 2) ? 8.0 : 4.0;
    const candV1Hz = Math.max(110.0, Math.min(1650.0, this.fRootSmooth * v1Oct * this.scales5x8[scOff + bestDeg1]));
    const candV1Gate = (Hl[41] > (0.15 - 0.35 * s_R) ? 1.0 : 0.0) * (0.45 + 0.55 * sig(Hl[42] * 2.0));
    const candRatchet = (s_R > 0.35 && Hl[43] > 0.55 && candV1Gate > 0.2) ? 1.0 : 0.0;

    const withKB = (this.mode === 'psytrance');
    if (withKB) {
      if (isNew16) {
        this.v1Freq = candV1Hz;
        this.v1Gate = candV1Gate;
        this.v1Ratchet = candRatchet;
        this.v1DecayLat = Math.max(8.0, Math.min(24.0, 19.0 - 9.0 * sig(Hl[44] * 1.4)));
      }
    } else {
      this.v1Freq += (candV1Hz - this.v1Freq) * 0.25;
      this.v1Gate += (Math.max(candV1Gate * 0.65, this.genBurstEnv) - this.v1Gate) * 0.35;
    }

    const targFc1 = Math.max(260.0, Math.min(5600.0, 320.0 + 4400.0 * sig(Hl[45] * 1.6 + 0.75 * Hb[45])));
    this.v1Cutoff += (targFc1 - this.v1Cutoff) * 0.45;

    const strokeE = Math.sqrt(0.5 * (Hl[46] * Hl[46] + Hl[47] * Hl[47]) + 1e-8);
    const v2Cap = sig((strokeE - (0.30 - 0.15 * s_R)) * 5.5);
    const hocket = Math.max(0.0, 1.0 - (0.85 * c_R + 0.50 * s_R * wmMastery) * (this.v1Gate > 0.2 ? 1.0 : 0.0));
    const candV2Gate = hocket * v2Cap * sig(Hl[48] * 2.2 + 0.4) * (s_R > 0.12 ? 1.0 : 0.0);
    const candV2Hz = Math.max(150.0, Math.min(1750.0, this.fRootSmooth * 4.0 * this.scales5x8[scOff + bestDeg2]));
    const fm2Idx = Math.max(0, Math.min(3, Math.floor((0.5 + 0.49 * Math.tanh(Hl[57] * 1.4)) * 3.99)));
    const candFm2R = this.fm2Ratios4[fm2Idx];

    if (withKB) {
      if (isNew16) {
        this.v2Freq = candV2Hz;
        this.v2Gate = candV2Gate;
        this.v2FmRatio = candFm2R;
      }
    } else {
      this.v2Freq += (candV2Hz - this.v2Freq) * 0.25;
      this.v2Gate += (candV2Gate - this.v2Gate) * 0.35;
      this.v2FmRatio = candFm2R;
    }
    this.v2FormantF1 += (Math.max(320.0, Math.min(950.0, 360.0 + 550.0 * sig(Hl[58] * 1.5))) - this.v2FormantF1) * 0.45;
    this.v2FormantF2 += (Math.max(750.0, Math.min(3200.0, 850.0 + 2150.0 * sig(Hl[59] * 1.5 + 0.5 * Hb[59]))) - this.v2FormantF2) * 0.45;

    const dlStep = this.smoothDlHz * invFs, dlPer = 1.0 / this.smoothDlHz;
    const useDbl = (step16 === 15 && this.kDoubleLat > 0.5);
    const kGate = this.kGateLat, kRoot = this.kRootLat, kPunch = this.kPunchLat, kSweep = this.kSweepLat, kDecay = this.kDecayLat, kClick = this.kClickLat;
    const bDt = this.bFreqLat * invFs, bGate = this.bGateLat, bDecay = this.bDecayLat;
    const fcBTop = 500.0 + 2100.0 * sig(Hl[60] * 1.4);
    const sqBlend = sig(Hl[63] * 1.8) * s_R;
    const v1Q = 0.28 - 0.16 * sig(Hl[62] * (c_R + 2.0 * s_R));
    const pan1 = Math.tanh(Hl[81] * 0.9) * 0.42;
    const pan2 = c_R * (-pan1 * 1.25) + s_R * (Math.tanh(Hl[107] * 1.1) * 0.60);
    const woodPan = Math.tanh(Hl[108]) * 0.55;
    const fm2 = 0.25 + 0.70 * sig(Hl[106]);
    const v1Dt = this.v1Freq * invFs, v2Dt = this.v2Freq * invFs;
    const genBurstAir = this.genBurstEnv * this.genBurstEnv * 0.16;
    const micIn = (inputs[0] && inputs[0][0]) ? inputs[0][0] : null;

    let highSq = 0.0;
    for (let n = 0; n < N; n++) {
      const dlp = (this.audBar4 + dlStep * n) % 1.0;
      const tk = dlp * dlPer;
      const s16p = (dlp * 4.0) % 1.0;
      const t16 = s16p * (dlPer * 0.25);
      const t32 = ((dlp * 8.0) % 1.0) * (dlPer * 0.125);
      const sidechain = withKB ? (sig((dlp - 0.17) * 65.0) * sig((0.985 - dlp) * 85.0)) : 1.0;

      const tkEff = useDbl ? t16 : tk;
      const kWin = useDbl ? (sig((0.24 - s16p) * 75.0) * 0.85) : sig((0.25 - dlp) * 75.0);
      const phiK = TWO_PI * (kRoot * tkEff + (kPunch / kSweep) * (1.0 - Math.exp(-kSweep * tkEff)));
      const kEnv = (1.0 - Math.exp(-950 * tkEff)) * Math.exp(-kDecay * tkEff) * kWin * kGate;
      const kickN = (Math.sin(phiK) + 0.20 * Math.sin(TWO_PI * kClick * tkEff) * Math.exp(-560 * tkEff)) * kEnv * 0.96;

      this.bPhase = (this.bPhase + bDt) % 1.0;
      const bPh01 = withKB ? ((this.bFreqLat * t16) % 1.0) : this.bPhase;
      const bSaw = (2.0 * bPh01 - 1.0) - polyBlep(bPh01, bDt);
      const fcB = withKB ? Math.min(2800, 130.0 + fcBTop * Math.exp(-23.0 * t16)) : (140.0 + 750.0 * sig(Hl[60]));
      const gB = Math.min(0.75, Math.tan(Math.PI * fcB * invFs));
      const a1B = 1.0 / (1.0 + gB * (gB + 0.70)), a2B = gB * a1B, a3B = gB * a2B;
      const bv3 = bSaw - this.bSvf2, bv1 = a1B * this.bSvf1 + a2B * bv3, bv2 = this.bSvf2 + a2B * this.bSvf1 + a3B * bv3;
      this.bSvf1 = 2.0 * bv1 - this.bSvf1; this.bSvf2 = 2.0 * bv2 - this.bSvf2;
      const bEnv = withKB ? ((1.0 - Math.exp(-980 * t16)) * Math.exp(-bDecay * t16) * sidechain * bGate) : (0.25 + 0.55 * stepEnergy);
      const bassN = Math.tanh((bv2 * 0.65 + Math.sin(bPh01 * TWO_PI) * 0.78) * 1.22) * bEnv * (withKB ? 0.85 : 0.45);

      const tAcid = this.v1Ratchet > 0.5 ? t32 : t16;
      this.v1Phase = (this.v1Phase + v1Dt) % 1.0;
      const v1Saw = (2.0 * this.v1Phase - 1.0) - polyBlep(this.v1Phase, v1Dt);
      const v1Sq = this.v1Phase < 0.5 ? 0.75 : -0.75;
      const v1Raw = (1.0 - sqBlend) * v1Saw + sqBlend * v1Sq;
      const fc1 = withKB ? Math.min(5600, this.v1Cutoff * (0.45 + 1.25 * Math.exp(-this.v1DecayLat * tAcid))) : this.v1Cutoff;
      const g1 = Math.min(0.78, Math.tan(Math.PI * fc1 * invFs));
      const a11 = 1.0 / (1.0 + g1 * (g1 + v1Q)), a21 = g1 * a11, a31 = g1 * a21;
      const u31 = v1Raw - this.v1Svf2, u11 = a11 * this.v1Svf1 + a21 * u31, u21 = this.v1Svf2 + a21 * this.v1Svf1 + a31 * u31;
      this.v1Svf1 = 2.0 * u11 - this.v1Svf1; this.v1Svf2 = 2.0 * u21 - this.v1Svf2;
      const u31b = u21 - this.v1Svf4, u11b = a11 * this.v1Svf3 + a21 * u31b, u21b = this.v1Svf4 + a21 * this.v1Svf3 + a31 * u31b;
      this.v1Svf3 = 2.0 * u11b - this.v1Svf3; this.v1Svf4 = 2.0 * u21b - this.v1Svf4;
      const env1 = withKB ? ((1.0 - Math.exp(-950 * tAcid)) * Math.exp(-this.v1DecayLat * tAcid) * this.v1Gate * sidechain) : this.v1Gate;
      const sig1 = Math.tanh(u21b * 0.85) * env1 * 0.58;

      this.v2Phase = (this.v2Phase + v2Dt) % 1.0;
      this.v2ModPh = (this.v2ModPh + v2Dt * this.v2FmRatio * TWO_PI) % TWO_PI;
      const v2Raw = Math.sin(this.v2Phase * TWO_PI + fm2 * Math.sin(this.v2ModPh));
      const gF1 = Math.min(0.78, Math.tan(Math.PI * this.v2FormantF1 * invFs));
      const a1F1 = 1.0 / (1.0 + gF1 * (gF1 + 0.26)), a2F1 = gF1 * a1F1, a3F1 = gF1 * a2F1;
      const u3F1 = v2Raw - this.v2F1Svf2, u1F1 = a1F1 * this.v2F1Svf1 + a2F1 * u3F1, u2F1 = this.v2F1Svf2 + a2F1 * this.v2F1Svf1 + a3F1 * u3F1;
      this.v2F1Svf1 = 2.0 * u1F1 - this.v2F1Svf1; this.v2F1Svf2 = 2.0 * u2F1 - this.v2F1Svf2;
      const gF2 = Math.min(0.78, Math.tan(Math.PI * this.v2FormantF2 * invFs));
      const a1F2 = 1.0 / (1.0 + gF2 * (gF2 + 0.24)), a2F2 = gF2 * a1F2, a3F2 = gF2 * a2F2;
      const u3F2 = v2Raw - this.v2F2Svf2, u1F2 = a1F2 * this.v2F2Svf1 + a2F2 * u3F2, u2F2 = this.v2F2Svf2 + a2F2 * this.v2F2Svf1 + a3F2 * u3F2;
      this.v2F2Svf1 = 2.0 * u1F2 - this.v2F2Svf1; this.v2F2Svf2 = 2.0 * u2F2 - this.v2F2Svf2;
      const env2 = withKB ? ((1.0 - Math.exp(-950 * t16)) * Math.exp(-21.0 * t16) * this.v2Gate * sidechain) : this.v2Gate;
      const sig2 = Math.tanh((u1F1 + u1F2) * 1.15) * env2 * 0.46;

      let nL = 0.0, nR = 0.0;
      const np = sb.noisePtr; sb.noisePtr = (np + 1) & (NOISE_RING_LEN - 1);
      for (let b = 0; b < NUM_NOISE_BANDS; b++) {
        const sv = sb.noiseBands32xL[b * NOISE_RING_LEN + np];
        nL += sv * sb.wL32[b]; nR += sv * sb.wR32[b];
      }

      let hatL = 0.0, hatR = 0.0, snL = 0.0, snR = 0.0, woodSig = 0.0;
      if (withKB) {
        const hEnv = Math.exp(-64.0 * t16) * this.hatChLat * 0.20 + Math.exp(-26.0 * t16) * this.hatOhLat * 0.16;
        hatL = nL * hEnv; hatR = nR * hEnv;
        const snBody = Math.sin(TWO_PI * (this.snFreqLat * t16 + 2.0 * (1.0 - Math.exp(-110.0 * t16)))) * Math.exp(-38.0 * t16) * this.snGateLat * 0.26;
        const snSnap = Math.exp(-36.0 * t16) * this.snGateLat * 0.28;
        snL = (snBody + nL * snSnap) * sidechain;
        snR = (snBody + nR * snSnap) * sidechain;
        woodSig = Math.sin(TWO_PI * this.woodFreqLat * t16 + 1.5 * Math.sin(TWO_PI * this.woodFreqLat * 1.414 * t16) * Math.exp(-90.0 * t16)) * Math.exp(-55.0 * t16) * this.woodGateLat * 0.24;
      } else {
        hatL = nL * genBurstAir; hatR = nR * genBurstAir;
      }

      const rHL = sig1 * 0.5 * (1.0 - pan1) + sig2 * 0.5 * (1.0 - pan2) + woodSig * 0.5 * (1.0 - woodPan) + snL + hatL;
      const rHR = sig1 * 0.5 * (1.0 + pan1) + sig2 * 0.5 * (1.0 + pan2) + woodSig * 0.5 * (1.0 + woodPan) + snR + hatR;
      this.highHpfLpL += (rHL - this.highHpfLpL) * this.alphaHpf185;
      this.highHpfLpR += (rHR - this.highHpfLpR) * this.alphaHpf185;
      const hL = rHL - this.highHpfLpL, hR = rHR - this.highHpfLpR;
      highSq += hL * hL + hR * hR;

      let lRaw = withKB ? (kickN + bassN) : bassN;
      if (this.mode === 'accompaniment' && micIn) lRaw = micIn[n] * (1.0 - this.wetMix * 0.45) + lRaw * 0.35;
      const lM = Math.tanh(lRaw * 1.12) * 0.82;
      const hG = (this.mode === 'generator' ? 1.25 : this.wetMix * 1.05) / Math.sqrt(1.0 + 1.1 * this.highRmsEma * this.highRmsEma);
      const mL = lM + hL * hG, mR = lM + hR * hG;
      outL[n] = (mL / Math.sqrt(1.0 + 0.14 * mL * mL)) * 0.94;
      outR[n] = (mR / Math.sqrt(1.0 + 0.14 * mR * mR)) * 0.94;
    }

    this.highRmsEma += (Math.sqrt(highSq / (2 * N) + 1e-8) - this.highRmsEma) * 0.04;
    this.audBar4 = ((this.audBar4 + dlStep * N) % 4.0 + 4.0) % 4.0;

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

        const ampNow = Math.min(2.5, Math.abs(sF) * 14.0 + Math.abs(this.fastBurst120[d]) * 2.4);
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
        formantF1: this.v1Cutoff, formantF2: this.v2FormantF2, noteHz: this.v1Freq,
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
