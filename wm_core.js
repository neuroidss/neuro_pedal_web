export const NUM_CH = 16;
export const NUM_PAIRS = 120;
export const NUM_PAIRS_136 = 136;
export const NUM_BANDS = 7;          // 0:Delta, 1:Theta, 2:Alpha/Beta, 3:SlowG, 4:FastG, 5:Ripple90, 6:HighG 108-180Hz (500 SPS)
export const BINS_PER_GROUP = 8;
export const NUM_FREQS = NUM_BANDS * BINS_PER_GROUP; // 56
export const G_SLOTS = 4;
export const L_SLOTS = 16;
export const NUM_SLOTS = G_SLOTS * L_SLOTS; // 64 continuous FIFO slots (32 slots/s = 2.0s river)
export const TWO_PI = 2.0 * Math.PI;

export const COORDS_X16 = new Float32Array([
  10.14,  7.43,  2.75,  2.72, -2.72, -2.75, -7.42, -10.14,
 -10.14, -7.43, -2.75, -2.72,  2.72,  2.75,  7.43,  10.14
]);
export const COORDS_Y16 = new Float32Array([
  -2.72, -7.43, -4.77, -10.15, -10.14, -4.77, -7.42, -2.73,
   2.72,  7.43,  4.76,  10.14,  10.15,  4.77,  7.42,  2.71
]);
const REF_16_X = 5.50, REF_16_Y = 0.0;
export const REGION_NAMES = ['Oz', 'Pz', 'Cz', 'FCz', 'F3/F4', 'Fpz/AFz'];

function makeNotch(f0, fs, q) {
  if (f0 <= 0 || f0 >= 0.48 * fs) return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
  const w0 = TWO_PI * f0 / fs, cw = Math.cos(w0), alpha = Math.sin(w0) / (2.0 * q);
  const inv = 1.0 / (1.0 + alpha);
  return { b0: inv, b1: -2.0 * cw * inv, b2: inv, a1: -2.0 * cw * inv, a2: (1.0 - alpha) * inv };
}

export function buildHodge26mmBasis(pairI, pairJ, curlW136) {
  const U = new Float32Array(NUM_PAIRS * NUM_PAIRS);
  const phi16 = new Float32Array(15 * NUM_CH);
  for (let c = 0; c < NUM_CH; c++) {
    const x = COORDS_X16[c] / 10.6, y = COORDS_Y16[c] / 10.6;
    const r2 = x * x + y * y, ang = Math.atan2(y, x), r = Math.sqrt(r2);
    const vals = [
      x, y, r2 - 0.5, x * x - y * y, 2 * x * y,
      r * r2 * Math.cos(3 * ang), r * r2 * Math.sin(3 * ang),
      (2 * r2 - 1) * x, (2 * r2 - 1) * y,
      r2 * r2 * Math.cos(4 * ang), r2 * r2 * Math.sin(4 * ang),
      Math.cos(5 * ang), Math.sin(5 * ang), Math.cos(6 * ang), Math.sin(6 * ang)
    ];
    for (let m = 0; m < 15; m++) phi16[m * NUM_CH + c] = vals[m];
  }
  for (let m = 0; m < 15; m++) {
    const rOff = m * NUM_PAIRS, pOff = m * NUM_CH;
    for (let d = 0; d < NUM_PAIRS; d++) U[rOff + d] = phi16[pOff + pairJ[d]] - phi16[pOff + pairI[d]];
  }
  for (let k = 15; k < NUM_PAIRS; k++) {
    const rOff = k * NUM_PAIRS, m = k - 15;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = pairI[d], cj = pairJ[d];
      const mx = 0.5 * (COORDS_X16[ci] + COORDS_X16[cj]) / 10.6;
      const my = 0.5 * (COORDS_Y16[ci] + COORDS_Y16[cj]) / 10.6;
      const curlD = curlW136[d] * NUM_PAIRS_136;
      if (m === 0) U[rOff + d] = curlD;
      else if (m === 1) U[rOff + d] = curlD * mx;
      else if (m === 2) U[rOff + d] = curlD * my;
      else if (m === 3) U[rOff + d] = curlD * (mx * mx - my * my);
      else if (m === 4) U[rOff + d] = curlD * (2.0 * mx * my);
      else U[rOff + d] = Math.cos(Math.PI * (m + 0.5) * (d + 0.5) / NUM_PAIRS) + 0.35 * curlD * Math.sin(m * mx + my);
    }
  }
  for (let k = 0; k < NUM_PAIRS; k++) {
    const rOff = k * NUM_PAIRS;
    for (let pass = 0; pass < 2; pass++) {
      for (let prev = 0; prev < k; prev++) {
        const pOff = prev * NUM_PAIRS;
        let dot = 0.0;
        for (let d = 0; d < NUM_PAIRS; d++) dot += U[rOff + d] * U[pOff + d];
        for (let d = 0; d < NUM_PAIRS; d++) U[rOff + d] -= dot * U[pOff + d];
      }
    }
    let norm2 = 1e-12;
    for (let d = 0; d < NUM_PAIRS; d++) norm2 += U[rOff + d] * U[rOff + d];
    const inv = 1.0 / Math.sqrt(norm2);
    for (let d = 0; d < NUM_PAIRS; d++) U[rOff + d] *= inv;
  }
  return U;
}

export class WMCore {
  constructor(eegFs = 250.0, mainsHz = 50.0) {
    this.eegFs = eegFs;
    this.mainsHz = mainsHz;
    this.railUv = 0.98 * 1.2 * 1e6;
    this.signMatrixCiplv = false;
    this.highGammaActive = false;
    this.simStep = 0;
    this.tick = 0;

    this.pairI = new Uint8Array(NUM_PAIRS);
    this.pairJ = new Uint8Array(NUM_PAIRS);
    let p = 0;
    for (let i = 0; i < NUM_CH; i++) for (let j = i + 1; j < NUM_CH; j++) { this.pairI[p] = i; this.pairJ[p] = j; p++; }

    this.ux136 = new Float32Array(NUM_PAIRS_136);
    this.uy136 = new Float32Array(NUM_PAIRS_136);
    this.curlW136 = new Float32Array(NUM_PAIRS_136);
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      const dx = COORDS_X16[cj] - COORDS_X16[ci], dy = COORDS_Y16[cj] - COORDS_Y16[ci];
      const dist = Math.sqrt(dx * dx + dy * dy + 1e-6);
      this.ux136[d] = (dx / dist) / NUM_PAIRS_136;
      this.uy136[d] = (dy / dist) / NUM_PAIRS_136;
      this.curlW136[d] = ((COORDS_X16[ci] * dy - COORDS_Y16[ci] * dx) / 100.0) / NUM_PAIRS_136;
    }
    for (let c = 0; c < NUM_CH; c++) {
      const dx = REF_16_X - COORDS_X16[c], dy = REF_16_Y - COORDS_Y16[c];
      const dist = Math.sqrt(dx * dx + dy * dy + 1e-6);
      this.ux136[NUM_PAIRS + c] = (dx / dist) / NUM_PAIRS_136;
      this.uy136[NUM_PAIRS + c] = (dy / dist) / NUM_PAIRS_136;
      this.curlW136[NUM_PAIRS + c] = ((COORDS_X16[c] * dy - COORDS_Y16[c] * dx) / 100.0) / NUM_PAIRS_136;
    }

    this.U_120x120 = buildHodge26mmBasis(this.pairI, this.pairJ, this.curlW136);
    this._allocBuffers();
    this.setEegFs(eegFs);
  }

  setRailUv(railUv) { if (railUv > 1000.0) this.railUv = railUv; }
  setSignMatrixMode(enabled) { this.signMatrixCiplv = !!enabled; }

  _allocBuffers() {
    this.dcState = new Float32Array(NUM_CH);
    this.n50z1 = new Float32Array(NUM_CH); this.n50z2 = new Float32Array(NUM_CH);
    this.n100z1 = new Float32Array(NUM_CH); this.n100z2 = new Float32Array(NUM_CH);
    this.lp25State16 = new Float32Array(NUM_CH);
    this.chRms16 = new Float32Array(NUM_CH);
    this.chSat16 = new Uint8Array(NUM_CH);
    this.lastRaw16 = new Float32Array(NUM_CH);
    this.psd56Ema = new Float32Array(NUM_FREQS).fill(1e-4);
    this.bandWave6 = new Float32Array(6);
    this.tmpXAc = new Float32Array(NUM_CH);
    this.tmpSimOut = new Float32Array(NUM_CH);
    this.tmpPsd56 = new Float32Array(NUM_FREQS);
    this.tmpPlv56 = new Float32Array(NUM_FREQS);
    this.tmpSubW = new Float32Array(NUM_FREQS);

    // Laminar Predictive WM State -> Continuous 64-Slot Pure-Phase FIFO River
    this.C_7x120 = new Float32Array(NUM_BANDS * NUM_PAIRS);
    this.C_base7x120 = new Float32Array(NUM_BANDS * NUM_PAIRS);
    this.predDown120 = new Float32Array(NUM_PAIRS);
    this.M_word = new Float32Array(NUM_SLOTS * NUM_PAIRS);
    this.fifoAcc = 0.0;
    this.uMean120 = new Float32Array(NUM_PAIRS);
    this.uTmp120 = new Float32Array(NUM_PAIRS);
    this.prevU120 = new Float32Array(NUM_PAIRS);
    this.velEma120 = new Float32Array(NUM_PAIRS);
    this.velPow120 = new Float32Array(NUM_PAIRS).fill(1e-4);
    this.fastBurst120 = new Float32Array(NUM_PAIRS);

    this.hgThetaRe_120 = new Float32Array(NUM_PAIRS);
    this.hgThetaIm_120 = new Float32Array(NUM_PAIRS);
    this.hgThetaCoh = 0.0;

    this.sState = new Float32Array(NUM_PAIRS).fill(1.0 / Math.sqrt(NUM_PAIRS));
    this.prevPDlRe = 1.0; this.prevPDlIm = 0.0;
    this.prevPThRe = 1.0; this.prevPThIm = 0.0;

    this.phaseConsistency = 0.5;
    this.rWmBrain = 2.0;
    this.satCount = 0; this.rmsRawUv = 0.0; this.rmsUv = 0.0; this.hum50Ratio = 0.0;
    this.waveBetaX = 0.1; this.waveBetaY = 0.0; this.waveFastGX = -0.1; this.waveFastGY = 0.0;
    this.dlFreqHz = 2.25; this.thFreqHz = 5.80; this.thDlRatio = 2.5;
    this.dlPhase01 = 0.0; this.thPhase01 = 0.0;
    this.R_delta = 0.0; this.R_theta = 0.0; this.coherenceGate = 0.0;
  }

  setEegFs(fs) {
    this.eegFs = fs;
    this.highGammaActive = (fs >= 450.0);
    this.n50 = makeNotch(this.mainsHz, fs, 6.0);
    this.n100 = makeNotch(this.mainsHz * 2.0, fs, 12.0);
    this.dcState.fill(0);
    this.n50z1.fill(0); this.n50z2.fill(0); this.n100z1.fill(0); this.n100z2.fill(0);
    this.lp25State16.fill(0);

    const mk = (f, bw) => {
      const w = TWO_PI * f / fs, r = Math.min(0.9993, Math.max(0.5, Math.exp(-Math.PI * bw / fs)));
      return { c: r * Math.cos(w), s: r * Math.sin(w), g: 1.0 - r };
    };
    const dl = mk(2.1, 1.4), th = mk(5.8, 2.4);
    this.dlC = dl.c; this.dlS = dl.s; this.dlG = dl.g;
    this.thC = th.c; this.thS = th.s; this.thG = th.g;

    this.zDlRe = new Float32Array(NUM_CH); this.zDlIm = new Float32Array(NUM_CH);
    this.zThRe = new Float32Array(NUM_CH); this.zThIm = new Float32Array(NUM_CH);

    this.alphaDc = 1.0 - Math.exp(-TWO_PI * 0.5 / fs);
    this.alphaLp25 = Math.min(0.40, 1.0 - Math.exp(-TWO_PI * 2.8 / fs));

    const freqs = new Float32Array(NUM_FREQS), bws = new Float32Array(NUM_FREQS);
    const ab = [9.2, 10.6, 12.2, 14.5, 17.5, 21.0, 24.8, 28.8], abB = [2, 2, 2, 3, 3, 3, 3, 3];
    const sg = [31, 34, 37, 40, 43, 46, 53, 55], rf = [80, 83, 86, 88.5, 90.5, 93, 96, 99];
    for (let i = 0; i < 8; i++) {
      freqs[i] = 1.1 + 2.3 * (i / 7); bws[i] = 0.8;
      freqs[8 + i] = 3.8 + 4.6 * (i / 7); bws[8 + i] = 1.4;
      freqs[16 + i] = ab[i]; bws[16 + i] = abB[i];
      freqs[24 + i] = sg[i]; bws[24 + i] = 4.5;
      freqs[32 + i] = 58.0 + 36.0 * (i / 7); bws[32 + i] = 6.0;
      freqs[40 + i] = rf[i]; bws[40 + i] = 4.5;
      freqs[48 + i] = 108.0 + 72.0 * (i / 7); bws[48 + i] = 12.0;
    }
    this.freqs56 = freqs;

    const taus = [0.090, 0.045, 0.032, 0.022, 0.018, 0.016, 0.022];
    this.cRot = new Float32Array(NUM_FREQS); this.sRot = new Float32Array(NUM_FREQS);
    this.gIn = new Float32Array(NUM_FREQS); this.enbwGain56 = new Float32Array(NUM_FREQS);
    this.alphaPsi = new Float32Array(NUM_FREQS);

    for (let f = 0; f < NUM_FREQS; f++) {
      const fSafe = Math.min(freqs[f], fs * 0.44);
      const w = TWO_PI * fSafe / fs;
      const r = Math.min(0.9993, Math.max(0.45, Math.exp(-Math.PI * bws[f] / fs)));
      this.cRot[f] = r * Math.cos(w); this.sRot[f] = r * Math.sin(w);
      this.gIn[f] = 1.0 - r; this.enbwGain56[f] = Math.max(1e-5, (1.0 - r) / (1.0 + r));
      this.alphaPsi[f] = Math.min(0.75, Math.max(0.015, 1.0 - Math.exp(-1.0 / Math.max(1.0, fs * taus[(f / 8) | 0]))));
    }

    this.zRe = new Float32Array(NUM_FREQS * NUM_CH); this.zIm = new Float32Array(NUM_FREQS * NUM_CH);
    this.pRe = new Float32Array(NUM_FREQS * NUM_CH); this.pIm = new Float32Array(NUM_FREQS * NUM_CH);
    this.psiRe = new Float32Array(NUM_FREQS * NUM_PAIRS); this.psiIm = new Float32Array(NUM_FREQS * NUM_PAIRS);
  }

  synthSimEeg() {
    const t = (this.simStep++) / this.eegFs;
    const phiDl = TWO_PI * (2.25 * t + 0.08 * Math.sin(TWO_PI * 0.04 * t));
    const phiTh = 2.6 * phiDl;
    const thG = 0.5 + 0.5 * Math.cos(phiTh);
    const out = this.tmpSimOut;
    for (let c = 0; c < NUM_CH; c++) {
      const sx = COORDS_X16[c] * 0.08, sy = COORDS_Y16[c] * 0.08;
      const wf = sx * Math.cos(0.35 * t) + sy * Math.sin(0.35 * t);
      const wf2 = sx * Math.sin(0.22 * t) - sy * Math.cos(0.22 * t);
      out[c] = 22 * Math.sin(phiDl + 0.40 * wf)
             + 18 * Math.sin(phiTh + 0.50 * wf2)
             + 14 * Math.cos(TWO_PI * 20.0 * t - 0.65 * wf)
             + 13 * thG * Math.sin(TWO_PI * 72.0 * t + 0.70 * wf2)
             + (this.highGammaActive ? 9 * thG * Math.sin(TWO_PI * 142.0 * t + 0.5 * sx - 0.3 * sy) : 0.0);
    }
    return out;
  }

  step(x16) {
    let meanAc = 0.0, rawSqSum = 0.0, sqSum = 0.0, humSqSum = 0.0, satCnt = 0;
    const xAc = this.tmpXAc, n50 = this.n50, n100 = this.n100, rail = this.railUv;

    for (let c = 0; c < NUM_CH; c++) {
      const raw = x16[c];
      this.lastRaw16[c] = raw;
      const isSat = Math.abs(raw) >= rail ? 1 : 0;
      this.chSat16[c] = isSat; satCnt += isSat;

      this.dcState[c] += (raw - this.dcState[c]) * this.alphaDc;
      const rawAc = raw - this.dcState[c];
      rawSqSum += rawAc * rawAc;

      const y50 = n50.b0 * rawAc + this.n50z1[c];
      this.n50z1[c] = n50.b1 * rawAc - n50.a1 * y50 + this.n50z2[c];
      this.n50z2[c] = n50.b2 * rawAc - n50.a2 * y50;

      const ac = n100.b0 * y50 + this.n100z1[c];
      this.n100z1[c] = n100.b1 * y50 - n100.a1 * ac + this.n100z2[c];
      this.n100z2[c] = n100.b2 * y50 - n100.a2 * ac;

      const dh = rawAc - ac; humSqSum += dh * dh;
      xAc[c] = ac;
      this.chRms16[c] += (Math.abs(rawAc) - this.chRms16[c]) * 0.04;
      meanAc += ac; sqSum += ac * ac;
      this.lp25State16[c] += (ac - this.lp25State16[c]) * this.alphaLp25;
    }
    meanAc /= NUM_CH; this.satCount = satCnt;
    const rawRmsNow = Math.sqrt(rawSqSum / NUM_CH + 1e-6);
    const cleanRmsNow = Math.sqrt(sqSum / NUM_CH + 1e-6);
    this.rmsRawUv += (rawRmsNow - this.rmsRawUv) * 0.02;
    this.rmsUv += (cleanRmsNow - this.rmsUv) * 0.02;
    this.hum50Ratio += (Math.min(1.0, Math.sqrt(humSqSum / NUM_CH + 1e-6) / (rawRmsNow + 1e-3)) - this.hum50Ratio) * 0.02;

    const autoInv = 1.0 / (Math.max(8.0, this.rmsUv) * 1.5);
    let dlKRe = 0, dlKIm = 0, thKRe = 0, thKIm = 0;
    for (let c = 0; c < NUM_CH; c++) {
      const xg = Math.tanh(xAc[c] * autoInv);
      const xth = Math.tanh((xAc[c] - this.lp25State16[c]) * autoInv * 1.4);
      const ndr = this.dlC * this.zDlRe[c] - this.dlS * this.zDlIm[c] + this.dlG * xg;
      const ndi = this.dlS * this.zDlRe[c] + this.dlC * this.zDlIm[c];
      this.zDlRe[c] = ndr; this.zDlIm[c] = ndi;
      const invD = 1.0 / Math.sqrt(ndr * ndr + ndi * ndi + 1e-12);
      dlKRe += ndr * invD; dlKIm += ndi * invD;

      const ntr = this.thC * this.zThRe[c] - this.thS * this.zThIm[c] + this.thG * xth;
      const nti = this.thS * this.zThRe[c] + this.thC * this.zThIm[c];
      this.zThRe[c] = ntr; this.zThIm[c] = nti;
      const invT = 1.0 / Math.sqrt(ntr * ntr + nti * nti + 1e-12);
      thKRe += ntr * invT; thKIm += nti * invT;
    }
    dlKRe /= NUM_CH; dlKIm /= NUM_CH; thKRe /= NUM_CH; thKIm /= NUM_CH;
    const rDlN = Math.min(1.0, Math.hypot(dlKRe, dlKIm));
    const rThN = Math.min(1.0, Math.hypot(thKRe, thKIm));
    const pDlR = dlKRe / (rDlN + 1e-6), pDlI = dlKIm / (rDlN + 1e-6);
    const pThR = thKRe / (rThN + 1e-6), pThI = thKIm / (rThN + 1e-6);

    const dPhiDl = Math.atan2(pDlI * this.prevPDlRe - pDlR * this.prevPDlIm, pDlR * this.prevPDlRe + pDlI * this.prevPDlIm);
    const dPhiTh = Math.atan2(pThI * this.prevPThRe - pThR * this.prevPThIm, pThR * this.prevPThRe + pThI * this.prevPThIm);
    this.prevPDlRe = pDlR; this.prevPDlIm = pDlI; this.prevPThRe = pThR; this.prevPThIm = pThI;

    const instDlHz = Math.max(0.8, Math.min(3.5, Math.abs(dPhiDl) * this.eegFs / TWO_PI));
    const instThHz = Math.max(3.5, Math.min(9.5, Math.abs(dPhiTh) * this.eegFs / TWO_PI));
    this.R_delta += (rDlN - this.R_delta) * 0.05;
    this.R_theta += (rThN - this.R_theta) * 0.05;
    this.coherenceGate += (Math.min(1.0, Math.max(0.0, Math.sqrt(this.R_delta * this.R_theta + 1e-6) * 1.55 - 0.08)) - this.coherenceGate) * 0.08;

    const activeFreqs = this.highGammaActive ? NUM_FREQS : 48;
    const activeBands = this.highGammaActive ? NUM_BANDS : 6;
    const useSign = this.signMatrixCiplv;
    const INV_SQRT2 = 0.70710678;

    for (let f = 0; f < activeFreqs; f++) {
      let sumPRe = 0.0, sumPIm = 0.0, sumPsd = 0.0;
      const cf = this.cRot[f], sf = this.sRot[f], gf = this.gIn[f], eg = this.enbwGain56[f];
      for (let c = 0; c < NUM_CH; c++) {
        const xin = Math.tanh((xAc[c] - meanAc) * autoInv * 1.2);
        const idx = f * NUM_CH + c;
        const nr = cf * this.zRe[idx] - sf * this.zIm[idx] + gf * xin;
        const ni = sf * this.zRe[idx] + cf * this.zIm[idx];
        this.zRe[idx] = nr; this.zIm[idx] = ni;
        const m2 = nr * nr + ni * ni;
        sumPsd += m2 / eg;
        let pr, pi;
        if (useSign) {
          pr = nr >= 0.0 ? INV_SQRT2 : -INV_SQRT2;
          pi = ni >= 0.0 ? INV_SQRT2 : -INV_SQRT2;
        } else {
          const inv = 1.0 / Math.sqrt(m2 + 1e-12);
          pr = nr * inv; pi = ni * inv;
        }
        this.pRe[idx] = pr; this.pIm[idx] = pi;
        sumPRe += pr; sumPIm += pi;
      }
      this.tmpPsd56[f] = sumPsd / NUM_CH;
      this.psd56Ema[f] += (this.tmpPsd56[f] - this.psd56Ema[f]) * 0.08;
      this.tmpPlv56[f] = Math.hypot(sumPRe, sumPIm) / NUM_CH;
    }

    const bRanges = [[0, 8], [8, 16], [16, 19], [19, 24], [24, 32], [32, 40]];
    for (let b = 0; b < 6; b++) {
      let sW = 0, cnt = 0;
      for (let f = bRanges[b][0]; f < bRanges[b][1]; f++) {
        for (let c = 0; c < NUM_CH; c++) { sW += this.pRe[f * NUM_CH + c]; cnt++; }
      }
      this.bandWave6[b] = sW / cnt;
    }

    for (let b = 0; b < activeBands; b++) {
      let bs = 0.0; const fb = b * BINS_PER_GROUP;
      for (let k = 0; k < BINS_PER_GROUP; k++) bs += this.tmpPlv56[fb + k];
      for (let k = 0; k < BINS_PER_GROUP; k++) this.tmpSubW[fb + k] = (this.tmpPlv56[fb + k] + 1e-5) / (bs + 8e-5);
    }

    let dlWS = 0, dlFS = 0, thWS = 0, thFS = 0;
    for (let i = 0; i < 8; i++) {
      const wD = Math.exp(this.tmpPlv56[i] * 5.0); dlWS += wD; dlFS += wD * this.freqs56[i];
      const wT = Math.exp(this.tmpPlv56[8 + i] * 5.0); thWS += wT; thFS += wT * this.freqs56[8 + i];
    }
    this.dlFreqHz += (Math.max(0.9, Math.min(3.4, 0.65 * (dlFS / (dlWS + 1e-8)) + 0.35 * instDlHz)) - this.dlFreqHz) * 0.035;
    this.thFreqHz += (Math.max(3.8, Math.min(8.6, 0.65 * (thFS / (thWS + 1e-8)) + 0.35 * instThHz)) - this.thFreqHz) * 0.040;
    this.thDlRatio += (Math.max(1.5, Math.min(8.0, this.thFreqHz / Math.max(0.8, this.dlFreqHz))) - this.thDlRatio) * 0.05;

    let hgThCohSum = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      for (let b = 0; b < activeBands; b++) {
        let sR = 0, sI = 0; const fb = b * BINS_PER_GROUP;
        for (let k = 0; k < BINS_PER_GROUP; k++) {
          const f = fb + k, ii = f * NUM_CH + ci, ij = f * NUM_CH + cj, pi = f * NUM_PAIRS + d, ap = this.alphaPsi[f];
          this.psiRe[pi] += ((this.pRe[ii] * this.pRe[ij] + this.pIm[ii] * this.pIm[ij]) - this.psiRe[pi]) * ap;
          this.psiIm[pi] += ((this.pIm[ii] * this.pRe[ij] - this.pRe[ii] * this.pIm[ij]) - this.psiIm[pi]) * ap;
          const w = this.tmpSubW[f]; sR += w * this.psiRe[pi]; sI += w * this.psiIm[pi];
        }
        const rc = Math.max(-0.995, Math.min(0.995, sR));
        let ciVal = Math.max(-1.0, Math.min(1.0, sI / Math.sqrt(1.0 - rc * rc + 0.16)));
        if (b === 6) {
          this.hgThetaRe_120[d] += (ciVal * pThR - this.hgThetaRe_120[d]) * 0.04;
          this.hgThetaIm_120[d] += (ciVal * pThI - this.hgThetaIm_120[d]) * 0.04;
          const lockMag = Math.min(1.0, Math.hypot(this.hgThetaRe_120[d], this.hgThetaIm_120[d]) * 3.5);
          hgThCohSum += lockMag;
          ciVal *= lockMag;
        }
        this.C_7x120[b * NUM_PAIRS + d] = ciVal;
      }
      if (!this.highGammaActive) this.C_7x120[6 * NUM_PAIRS + d] = 0.0;
    }
    this.hgThetaCoh = this.highGammaActive ? (hgThCohSum / NUM_PAIRS) : 0.0;

    // LAMINAR PREDICTIVE ROUTING (Hawkins TBT 2.0 + Miller 2018 + Bieri & Colgin 2014):
    const C = this.C_7x120, CB = this.C_base7x120;
    let betaSq = 0.0, gamSq = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      for (let b = 0; b < NUM_BANDS; b++) {
        const idx = b * NUM_PAIRS + d;
        CB[idx] += (C[idx] - CB[idx]) * 0.0005;
      }
      const d2 = C[2 * NUM_PAIRS + d] - 0.85 * CB[2 * NUM_PAIRS + d];
      const d4 = C[4 * NUM_PAIRS + d] - 0.85 * CB[4 * NUM_PAIRS + d];
      const d5 = C[5 * NUM_PAIRS + d] - 0.85 * CB[5 * NUM_PAIRS + d];
      const d6 = C[6 * NUM_PAIRS + d] - 0.85 * CB[6 * NUM_PAIRS + d];
      const uf = 0.48 * d4 + 0.34 * d5 + 0.38 * d6;
      betaSq += d2 * d2;
      gamSq += uf * uf;
    }
    const cohBeta = Math.sqrt(betaSq / NUM_PAIRS + 1e-8);
    const cohGam = Math.sqrt(gamSq / NUM_PAIRS + 1e-8);
    const bgGate = Math.max(0.18, Math.min(1.0, cohGam / (cohGam + 0.85 * cohBeta + 1e-6)));

    let n2 = 1e-8;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const d0 = C[d] - 0.85 * CB[d];
      const d1 = C[NUM_PAIRS + d] - 0.85 * CB[NUM_PAIRS + d];
      const d2 = C[2 * NUM_PAIRS + d] - 0.85 * CB[2 * NUM_PAIRS + d];
      const d3 = C[3 * NUM_PAIRS + d] - 0.85 * CB[3 * NUM_PAIRS + d];
      const d4 = C[4 * NUM_PAIRS + d] - 0.85 * CB[4 * NUM_PAIRS + d];
      const d5 = C[5 * NUM_PAIRS + d] - 0.85 * CB[5 * NUM_PAIRS + d];
      const d6 = C[6 * NUM_PAIRS + d] - 0.85 * CB[6 * NUM_PAIRS + d];

      const pDownRaw = 0.24 * d0 + 0.28 * d1 + 0.22 * d2 + 0.26 * d3;
      this.predDown120[d] += (pDownRaw - this.predDown120[d]) * 0.14;
      const uFast = 0.48 * d4 + 0.34 * d5 + 0.38 * d6;
      const aUp = uFast - 0.55 * this.predDown120[d];

      const uComb = this.predDown120[d] + (0.45 + 0.85 * bgGate) * aUp;
      this.uMean120[d] += (uComb - this.uMean120[d]) * 0.001;
      const dyn = uComb - 0.70 * this.uMean120[d];
      this.uTmp120[d] = dyn;
      n2 += dyn * dyn;
      this.fastBurst120[d] = aUp * (0.60 + 0.65 * bgGate);
    }
    const uNorm = Math.sqrt(n2);
    const scaleNorm = Math.tanh(uNorm * 2.4) / uNorm;

    this.fifoAcc += 32.0 / this.eegFs;
    const doShift = this.fifoAcc >= 1.0;
    if (doShift) {
      this.fifoAcc -= 1.0;
      this.M_word.copyWithin(0, NUM_PAIRS);
    }
    const headOff = (NUM_SLOTS - 1) * NUM_PAIRS;
    const alphaHead = doShift ? 1.0 : 0.65;

    let velCohSum = 0.0, velPowSum = 1e-6, sN2 = 1e-6, wbx = 0, wby = 0, wgx = 0, wgy = 0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const u = this.uTmp120[d] * scaleNorm;
      this.M_word[headOff + d] += (u - this.M_word[headOff + d]) * alphaHead;

      const dv = u - this.prevU120[d];
      this.prevU120[d] = u;
      this.velEma120[d] += (dv - this.velEma120[d]) * 0.25;
      this.velPow120[d] += (dv * dv - this.velPow120[d]) * 0.08;
      velCohSum += this.velEma120[d] * this.velEma120[d];
      velPowSum += this.velPow120[d];

      const sn = this.sState[d] + 0.25 * (this.M_word[headOff + d] - this.M_word[d]) + 0.12 * (u - this.sState[d]);
      this.sState[d] = sn; sN2 += sn * sn;
      wbx += C[2 * NUM_PAIRS + d] * this.ux136[d]; wby += C[2 * NUM_PAIRS + d] * this.uy136[d];
      wgx += C[4 * NUM_PAIRS + d] * this.ux136[d]; wgy += C[4 * NUM_PAIRS + d] * this.uy136[d];
    }
    const iS = 1.0 / Math.sqrt(sN2);
    for (let d = 0; d < NUM_PAIRS; d++) this.sState[d] *= iS;
    this.waveBetaX += (wbx - this.waveBetaX) * 0.15; this.waveBetaY += (wby - this.waveBetaY) * 0.15;
    this.waveFastGX += (wgx - this.waveFastGX) * 0.15; this.waveFastGY += (wgy - this.waveFastGY) * 0.15;

    this.phaseConsistency += (Math.max(0.0, Math.min(1.0, (velCohSum / velPowSum) * 2.4)) - this.phaseConsistency) * 0.06;

    if ((this.tick++ & 7) === 0) {
      let trG = 1e-6, frG = 1e-8;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const si = (i * 8) * NUM_PAIRS, sj = (j * 8) * NUM_PAIRS;
        let dot = 0;
        for (let d = 0; d < NUM_PAIRS; d++) dot += this.M_word[si + d] * this.M_word[sj + d];
        if (i === j) trG += dot;
        frG += dot * dot;
      }
      const rawRank = Math.min(12.0, (trG * trG) / frG);
      const snrPhi = (this.phaseConsistency * this.phaseConsistency) / Math.max(0.04, 1.0 - this.phaseConsistency * 0.95);
      const cleanGate = Math.max(0.1, 1.0 - this.satCount * 0.25);
      const rNow = cleanGate * rawRank * 0.5 * Math.log2(1.0 + snrPhi * 4.5) * (1.0 + 0.25 * this.hgThetaCoh);
      this.rWmBrain += (Math.max(0.0, rNow) - this.rWmBrain) * 0.08;
    }
  }
}
