export const NUM_CH = 16;
export const NUM_PAIRS = 120;
export const NUM_PAIRS_136 = 136;
export const NUM_BANDS = 6;
export const BINS_PER_GROUP = 8;
export const NUM_FREQS = 48;
export const G_SLOTS = 4;
export const L_SLOTS = 8;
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
const REF_RING_IDX = new Uint8Array([0, 1, 14, 15]);
const GND_RING_IDX = new Uint8Array([6, 7, 8, 9]);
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
    this.railUv = 0.98 * 1.2 * 1e6; // Read-only ADC rail threshold (updated from real confirmed PGA)
    this.simStep = 0;
    this.tick = 0;

    this.pairI = new Uint8Array(NUM_PAIRS);
    this.pairJ = new Uint8Array(NUM_PAIRS);
    let p = 0;
    for (let i = 0; i < NUM_CH; i++) for (let j = i + 1; j < NUM_CH; j++) { this.pairI[p] = i; this.pairJ[p] = j; p++; }

    this.ux120 = new Float32Array(NUM_PAIRS);
    this.ux136 = new Float32Array(NUM_PAIRS_136);
    this.uy136 = new Float32Array(NUM_PAIRS_136);
    this.curlW136 = new Float32Array(NUM_PAIRS_136);
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      const dx = COORDS_X16[cj] - COORDS_X16[ci], dy = COORDS_Y16[cj] - COORDS_Y16[ci];
      const dist = Math.sqrt(dx * dx + dy * dy + 1e-6);
      this.ux120[d] = (dx / dist) * 0.45;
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
    this._initToroidalRdmBank();
    this._allocBuffers();
    this.setEegFs(eegFs);
  }

  setRailUv(railUv) {
    if (railUv > 1000.0) this.railUv = railUv;
  }

  _allocBuffers() {
    this.dcState = new Float32Array(NUM_CH);
    this.n50z1 = new Float32Array(NUM_CH); this.n50z2 = new Float32Array(NUM_CH);
    this.n100z1 = new Float32Array(NUM_CH); this.n100z2 = new Float32Array(NUM_CH);
    this.lp25State16 = new Float32Array(NUM_CH);
    this.lp30State16 = new Float32Array(NUM_CH);
    this.chTrfVar16 = new Float32Array(NUM_CH).fill(100.0);
    this.chRms16 = new Float32Array(NUM_CH);
    this.chSat16 = new Uint8Array(NUM_CH);
    this.lastRaw16 = new Float32Array(NUM_CH); // 100% untouched raw ADC signal in uV!
    this.psd48Ema = new Float32Array(NUM_FREQS).fill(1e-4);
    this.bandWave6 = new Float32Array(6);
    this.tmpXAc = new Float32Array(NUM_CH);
    this.tmpXTrf16 = new Float32Array(NUM_CH);
    this.tmpSimOut = new Float32Array(NUM_CH);
    this.tmpPsd48x16 = new Float32Array(NUM_FREQS * NUM_CH);
    this.tmpPsd48 = new Float32Array(NUM_FREQS);
    this.tmpSubW = new Float32Array(NUM_FREQS);
    this.tmpLp4x16 = new Float32Array(4 * NUM_CH);
    this.paPos12 = new Float32Array(12); this.paNeg12 = new Float32Array(12);
    this.pvPos12 = new Float32Array(12); this.pvNeg12 = new Float32Array(12);

    this.C_6x120 = new Float32Array(NUM_BANDS * NUM_PAIRS);
    this.C_ref_6x16 = new Float32Array(NUM_BANDS * NUM_CH);
    this.M_bar = new Float32Array(NUM_BANDS * G_SLOTS * L_SLOTS * NUM_PAIRS);
    this.M_word = new Float32Array(G_SLOTS * L_SLOTS * NUM_PAIRS);
    this.dipLogP4x120 = new Float32Array(4 * NUM_PAIRS);
    this.dipOscMean4x120 = new Float32Array(4 * NUM_PAIRS);
    this.dipOscVar4x120 = new Float32Array(4 * NUM_PAIRS).fill(0.25);
    this.gateIn120 = new Float32Array(NUM_PAIRS).fill(0.5);
    this.clearOut120 = new Float32Array(NUM_PAIRS);
    this.prosp120 = new Float32Array(NUM_PAIRS);
    this.sState = new Float32Array(NUM_PAIRS).fill(1.0 / Math.sqrt(NUM_PAIRS));
    this.pBeta = new Float32Array(NUM_PAIRS).fill(1.0 / Math.sqrt(NUM_PAIRS));
    this.ripLogMean16 = new Float32Array(NUM_CH).fill(-6.0);
    this.ripLogVar16 = new Float32Array(NUM_CH).fill(0.5);
    this.flankLogMean16 = new Float32Array(NUM_CH).fill(-6.0);
    this.flankLogVar16 = new Float32Array(NUM_CH).fill(0.5);
    this.coripCh16 = new Float32Array(NUM_CH);
    this.tmpRipPlv120 = new Float32Array(NUM_PAIRS);
    this.burstZ = new Float32Array(NUM_PAIRS);

    this.bandLogPEma6 = new Float32Array(6);
    this.bandBumps6 = new Float32Array(6);
    this.dipVar120 = new Float32Array(NUM_PAIRS).fill(0.05);
    this.tmpM16w = new Float32Array(16 * NUM_PAIRS);
    this.tmpRdmVec120 = new Float32Array(NUM_PAIRS);
    this.acHist64x16 = new Float32Array(64 * NUM_CH);
    this.acfCov6 = new Float32Array(6);
    this.trfHist256x16 = new Float32Array(256 * NUM_CH);
    this.audTagHist256 = new Float32Array(256);
    this.visTagHist256 = new Float32Array(256);
    this.audTrfPos12x16 = new Float32Array(12 * NUM_CH);
    this.audTrfNeg12x16 = new Float32Array(12 * NUM_CH);
    this.visTrfPos12x16 = new Float32Array(12 * NUM_CH);
    this.visTrfNeg12x16 = new Float32Array(12 * NUM_CH);
    this.regionProbs6 = new Float32Array(6).fill(1.0 / 6.0);

    this.satCount = 0; this.refGndAsym = 0.0; this.rmsRawUv = 0.0; this.rmsUv = 0.0; this.hum50Ratio = 0.0;
    this.aperiodicSlope = 1.2; this.wmGateIn = 0.5; this.wmClearOut = 0.0; this.prospMode = 0.0;
    this.waveBetaX = 1.0; this.waveBetaY = 0.0; this.waveFastGX = -1.0; this.waveFastGY = 0.0; this.waveRelCosBG = 0.0;
    this.coripFrac = 0.0; this.wmLgaDeg = 90.0; this.wmLgs = 0.8; this.rdmFitR = 0.0; this.wmHrs = 0.0;
    this.acPtr = 0; this.acfVar0 = 1.0; this.intTauMs = 45.0; this.natFreqHz = 10.0; this.eogBase = 0.08; this.eogIndex = 0.0;
    this.trfPtr = 0; this.audTagVar = 1e-6; this.visTagVar = 1e-6;
    this.audTrackZ = 0.0; this.audLagMs = 130.0; this.probListening = 0.0;
    this.visTrackZ = 0.0; this.visLagMs = 120.0; this.probWatching = 0.0;
    this.regionPredIdx = 3;
  }

  setEegFs(fs) {
    this.eegFs = fs;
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
    this.R_delta = 0.0; this.R_theta = 0.0; this.coherenceGate = 0.0;
    this.dlFreqHz = 2.15; this.thFreqHz = 5.80; this.dlPhase01 = 0.0; this.thPhase01 = 0.0;

    this.cosMu = new Float32Array(G_SLOTS); this.sinMu = new Float32Array(G_SLOTS);
    for (let g = 0; g < G_SLOTS; g++) { const a = TWO_PI * g / G_SLOTS; this.cosMu[g] = Math.cos(a); this.sinMu[g] = Math.sin(a); }
    this.cosNu = new Float32Array(L_SLOTS); this.sinNu = new Float32Array(L_SLOTS);
    for (let l = 0; l < L_SLOTS; l++) { const a = TWO_PI * l / L_SLOTS; this.cosNu[l] = Math.cos(a); this.sinNu[l] = Math.sin(a); }
    this.wDelta = new Float32Array(G_SLOTS).fill(0.25);
    this.wTheta = new Float32Array(L_SLOTS).fill(0.125);

    const aTau = (sec, cap) => Math.min(cap, 1.0 - Math.exp(-1.0 / Math.max(1.0, fs * sec)));
    this.alphaDc = 1.0 - Math.exp(-TWO_PI * 0.5 / fs);
    this.alphaLp25 = Math.min(0.40, 1.0 - Math.exp(-TWO_PI * 2.8 / fs));
    this.alphaLp30 = Math.min(0.65, 1.0 - Math.exp(-TWO_PI * 28.0 / fs));
    this.etaWrite = aTau(0.025, 0.45); this.etaClear = aTau(0.180, 0.12);
    this.alphaBurst = aTau(0.80, 0.06); this.alphaBandEnv = aTau(0.030, 0.20);
    this.alphaBandBase = aTau(2.0, 0.02); this.alphaSlope = aTau(0.25, 0.10);
    this.alphaProsp = aTau(0.12, 0.12); this.alphaCorip = aTau(0.025, 0.35);
    this.alphaAcf = aTau(1.5, 0.04); this.alphaTrf = aTau(3.0, 0.025);
    this.alphaEogBase = aTau(3.0, 0.02); this.alphaEogIdx = aTau(4.0, 0.02);
    this.alphaRegion = aTau(1.5, 0.03);

    const acfMs = [4, 8, 16, 32, 56, 96];
    this.acfLags6 = new Uint8Array(6); this.acfDtW6 = new Float32Array([4, 6, 12, 20, 32, 44]);
    for (let i = 0; i < 6; i++) this.acfLags6[i] = Math.min(63, Math.max(1, Math.round(acfMs[i] * fs / 1000.0)));
    this.trackLagsMs12 = new Float32Array(12); this.trackK12 = new Uint8Array(12);
    for (let i = 0; i < 12; i++) {
      const ms = 48.0 + (224.0 - 48.0) * (i / 11.0);
      this.trackLagsMs12[i] = ms; this.trackK12[i] = Math.min(120, Math.max(1, Math.round(ms * fs / 1000.0)));
    }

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
    }
    this.freqs24 = freqs.slice(0, 24);
    const mf6 = [2.25, 6.10, 10.667, 21.32, 42.375, 76.0], lf6 = new Float32Array(6);
    let mlf = 0.0; for (let b = 0; b < 6; b++) { lf6[b] = Math.log(mf6[b]); mlf += lf6[b]; } mlf /= 6.0;
    this.xF6 = new Float32Array(6); this.slopeW6 = new Float32Array(6);
    let xSq = 0.0; for (let b = 0; b < 6; b++) { this.xF6[b] = lf6[b] - mlf; xSq += this.xF6[b] * this.xF6[b]; }
    for (let b = 0; b < 6; b++) this.slopeW6[b] = -this.xF6[b] / xSq;
    this.xF24 = new Float32Array(24); for (let f = 0; f < 24; f++) this.xF24[f] = Math.log(freqs[f]) - mlf;

    this.cRot = new Float32Array(NUM_FREQS); this.sRot = new Float32Array(NUM_FREQS);
    this.gIn = new Float32Array(NUM_FREQS); this.enbwGain48 = new Float32Array(NUM_FREQS);
    this.alphaPsi = new Float32Array(NUM_FREQS);
    const taus = [0.110, 0.060, 0.040, 0.025, 0.020, 0.018];
    for (let f = 0; f < NUM_FREQS; f++) {
      const w = TWO_PI * freqs[f] / fs, r = Math.min(0.9993, Math.max(0.5, Math.exp(-Math.PI * bws[f] / fs)));
      this.cRot[f] = r * Math.cos(w); this.sRot[f] = r * Math.sin(w);
      this.gIn[f] = 1.0 - r; this.enbwGain48[f] = Math.max(1e-5, (1.0 - r) / (1.0 + r));
      this.alphaPsi[f] = Math.min(0.65, Math.max(0.015, 1.0 - Math.exp(-1.0 / Math.max(1.0, fs * taus[(f / 8) | 0]))));
    }
    this.zRe = new Float32Array(NUM_FREQS * NUM_CH); this.zIm = new Float32Array(NUM_FREQS * NUM_CH);
    this.pRe = new Float32Array(NUM_FREQS * NUM_CH); this.pIm = new Float32Array(NUM_FREQS * NUM_CH);
    this.psiRe = new Float32Array(NUM_FREQS * NUM_PAIRS); this.psiIm = new Float32Array(NUM_FREQS * NUM_PAIRS);
    this.psiRefRe = new Float32Array(NUM_FREQS * NUM_CH); this.psiRefIm = new Float32Array(NUM_FREQS * NUM_CH);
  }

  _initToroidalRdmBank() {
    const dg2 = new Float32Array(NUM_PAIRS), dl2 = new Float32Array(NUM_PAIRS), dotGl = new Float32Array(NUM_PAIRS), dec2 = new Float32Array(NUM_PAIRS);
    for (let d = 0; d < NUM_PAIRS; d++) {
      const i = this.pairI[d], j = this.pairJ[d];
      const gi = (TWO_PI / 4) * ((i / 4) | 0), gj = (TWO_PI / 4) * ((j / 4) | 0);
      const li = (TWO_PI / 4) * (i & 3), lj = (TWO_PI / 4) * (j & 3);
      const ci = (TWO_PI / 16) * i, cj = (TWO_PI / 16) * j;
      const dgx = Math.cos(gj) - Math.cos(gi), dgy = Math.sin(gj) - Math.sin(gi);
      const dlx = Math.cos(lj) - Math.cos(li), dly = Math.sin(lj) - Math.sin(li);
      const dcx = Math.cos(cj) - Math.cos(ci), dcy = Math.sin(cj) - Math.sin(ci);
      dg2[d] = dgx * dgx + dgy * dgy; dl2[d] = dlx * dlx + dly * dly; dotGl[d] = dgx * dlx + dgy * dly; dec2[d] = dcx * dcx + dcy * dcy;
    }
    const normV = (arr) => {
      let m = 0.0; for (let d = 0; d < NUM_PAIRS; d++) m += arr[d]; m /= NUM_PAIRS;
      let s2 = 1e-8; const out = new Float32Array(NUM_PAIRS);
      for (let d = 0; d < NUM_PAIRS; d++) { const v = arr[d] - m; out[d] = v; s2 += v * v; }
      const inv = 1.0 / Math.sqrt(s2); for (let d = 0; d < NUM_PAIRS; d++) out[d] *= inv;
      return out;
    };
    const tC = new Float32Array(NUM_PAIRS), tO = new Float32Array(NUM_PAIRS);
    for (let d = 0; d < NUM_PAIRS; d++) { tC[d] = Math.sqrt(Math.max(1e-8, dec2[d])); tO[d] = Math.sqrt(Math.max(1e-8, dg2[d] + dl2[d])); }
    this.rdmChain120 = normV(tC); this.rdmOrth120 = normV(tO);
    this.numRdmModels = 19 * 9;
    this.rdmModels = new Float32Array(this.numRdmModels * NUM_PAIRS);
    this.rdmLgaTable = new Float32Array(this.numRdmModels); this.rdmLgsTable = new Float32Array(this.numRdmModels);
    let mIdx = 0; const tmpM = new Float32Array(NUM_PAIRS);
    for (let a = 0; a < 19; a++) {
      const ang = a * 10.0, ca = Math.cos(ang * Math.PI / 180.0);
      for (let s = 0; s < 9; s++) {
        const sv = 0.2 + s * 0.2;
        for (let d = 0; d < NUM_PAIRS; d++) tmpM[d] = Math.sqrt(Math.max(1e-8, dg2[d] + sv * sv * dl2[d] + 2.0 * sv * ca * dotGl[d]));
        this.rdmModels.set(normV(tmpM), mIdx * NUM_PAIRS);
        this.rdmLgaTable[mIdx] = ang; this.rdmLgsTable[mIdx] = sv; mIdx++;
      }
    }
  }

  synthSimEeg() {
    const t = (this.simStep++) / this.eegFs;
    const phiDl = TWO_PI * (2.25 * t + 0.08 * Math.sin(TWO_PI * 0.05 * t));
    const phiTh = 2.0 * phiDl;
    const betaEnv = 0.45 + 0.55 * Math.max(0, -Math.cos(0.5 * phiDl));
    const gammaGate = 1.0 - 0.50 * betaEnv;
    const rot = Math.sin(TWO_PI * 0.09 * t);
    const ripBurst = Math.pow(Math.max(0, Math.sin(TWO_PI * 0.75 * t)), 16.0);
    const out = this.tmpSimOut;
    for (let c = 0; c < NUM_CH; c++) {
      const sx = COORDS_X16[c] * 0.08, sy = COORDS_Y16[c] * 0.08;
      const wf = sx * Math.cos(0.3 * t) + sy * Math.sin(0.3 * t);
      const spot = Math.exp(-0.5 * Math.pow((c - (7.5 + 5.5 * rot)) / 2.6, 2));
      out[c] = 24 * Math.sin(phiDl + 0.35 * wf) + 20 * Math.sin(phiTh + 0.45 * sy * Math.cos(TWO_PI * 0.06 * t))
             + 12 * betaEnv * Math.sin(TWO_PI * 10.6 * t - 0.55 * wf) + 14 * betaEnv * Math.cos(TWO_PI * 20.0 * t - 0.65 * wf)
             + 13 * gammaGate * Math.sin(TWO_PI * 74.0 * t + 0.70 * wf) + 14 * gammaGate * Math.sin(TWO_PI * 40.0 * t + 0.50 * (sx * rot + sy))
             + 20 * ripBurst * spot * Math.sin(TWO_PI * 89.5 * t + 0.20 * sx);
    }
    return out;
  }

  step(x16, audioOnsetFlux, visOnsetFlux, visActive) {
    // STRICT SCIENTIFIC DATA INTEGRITY:
    // Save 100% unaltered raw ADC signal (x16). NEVER zero, clip, or mute any channel!
    let meanAc = 0.0, rawSqSum = 0.0, sqSum = 0.0, humSqSum = 0.0, satCnt = 0;
    const xAc = this.tmpXAc, xTrf = this.tmpXTrf16;
    const n50 = this.n50, n100 = this.n100, rail = this.railUv;

    for (let c = 0; c < NUM_CH; c++) {
      const raw = x16[c];
      this.lastRaw16[c] = raw;

      // Read-only ADC rail diagnostic flag (does NOT alter signal!)
      const isSat = Math.abs(raw) >= rail ? 1 : 0;
      this.chSat16[c] = isSat;
      satCnt += isSat;

      this.dcState[c] += (raw - this.dcState[c]) * this.alphaDc;
      const rawAc = raw - this.dcState[c];
      rawSqSum += rawAc * rawAc;

      // Analysis-only 50 Hz + 100 Hz IIR Notch (raw signal in lastRaw16 remains 100% untouched)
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
      this.lp30State16[c] += (ac - this.lp30State16[c]) * this.alphaLp30;
      const lp = this.lp30State16[c];
      this.chTrfVar16[c] += (lp * lp + 1.0 - this.chTrfVar16[c]) * 0.01;
      xTrf[c] = lp / Math.sqrt(this.chTrfVar16[c] + 1.0);
    }
    meanAc /= NUM_CH; this.satCount = satCnt;
    const rawRmsNow = Math.sqrt(rawSqSum / NUM_CH + 1e-6);
    const cleanRmsNow = Math.sqrt(sqSum / NUM_CH + 1e-6);
    const humNow = Math.min(1.0, Math.sqrt(humSqSum / NUM_CH + 1e-6) / (rawRmsNow + 1e-3));
    this.rmsRawUv += (rawRmsNow - this.rmsRawUv) * 0.02;
    this.rmsUv += (cleanRmsNow - this.rmsUv) * 0.02;
    this.hum50Ratio += (humNow - this.hum50Ratio) * 0.02;

    let refSq = 1e-6, gndSq = 1e-6;
    for (let i = 0; i < 4; i++) { const vr = xAc[REF_RING_IDX[i]], vg = xAc[GND_RING_IDX[i]]; refSq += vr * vr; gndSq += vg * vg; }
    const rR = Math.sqrt(refSq * 0.25), rG = Math.sqrt(gndSq * 0.25);
    this.refGndAsym += (((rG - rR) / (rG + rR + 1e-3)) - this.refGndAsym) * 0.02;

    this.acPtr = (this.acPtr + 63) & 63;
    const acBase = this.acPtr * NUM_CH;
    for (let c = 0; c < NUM_CH; c++) this.acHist64x16[acBase + c] = xAc[c];
    this.acfVar0 += ((sqSum / NUM_CH) - this.acfVar0) * this.alphaAcf;
    let intMsNow = 0.0;
    for (let k = 0; k < 6; k++) {
      const lp = ((this.acPtr + this.acfLags6[k]) & 63) * NUM_CH;
      let cov = 0.0; for (let c = 0; c < NUM_CH; c++) cov += this.acHist64x16[lp + c] * xAc[c];
      this.acfCov6[k] += ((cov / NUM_CH) - this.acfCov6[k]) * this.alphaAcf;
      intMsNow += Math.max(0.0, Math.min(1.0, this.acfCov6[k] / (this.acfVar0 + 1e-4))) * this.acfDtW6[k];
    }
    this.intTauMs += (Math.max(5.0, Math.min(140.0, intMsNow)) - this.intTauMs) * 0.05;

    const autoInv = 1.0 / (Math.max(8.0, this.rmsUv) * 1.5);
    let dlKRe = 0, dlKIm = 0, thKRe = 0, thKIm = 0, dlM2S = 0;
    for (let c = 0; c < NUM_CH; c++) {
      const xg = Math.tanh(xAc[c] * autoInv);
      const xth = Math.tanh((xAc[c] - this.lp25State16[c]) * autoInv * 1.4);
      const ndr = this.dlC * this.zDlRe[c] - this.dlS * this.zDlIm[c] + this.dlG * xg;
      const ndi = this.dlS * this.zDlRe[c] + this.dlC * this.zDlIm[c];
      this.zDlRe[c] = ndr; this.zDlIm[c] = ndi;
      const dm2 = ndr * ndr + ndi * ndi; dlM2S += dm2;
      const invD = 1.0 / Math.sqrt(dm2 + 1e-8); dlKRe += ndr * invD; dlKIm += ndi * invD;
      const ntr = this.thC * this.zThRe[c] - this.thS * this.zThIm[c] + this.thG * xth;
      const nti = this.thS * this.zThRe[c] + this.thC * this.zThIm[c];
      this.zThRe[c] = ntr; this.zThIm[c] = nti;
      const invT = 1.0 / Math.sqrt(ntr * ntr + nti * nti + 1e-8); thKRe += ntr * invT; thKIm += nti * invT;
    }
    dlKRe /= NUM_CH; dlKIm /= NUM_CH; thKRe /= NUM_CH; thKIm /= NUM_CH;
    const rDlN = Math.min(1.0, Math.sqrt(dlKRe * dlKRe + dlKIm * dlKIm + 1e-8));
    const rThN = Math.min(1.0, Math.sqrt(thKRe * thKRe + thKIm * thKIm + 1e-8));
    const pDlR = dlKRe / (rDlN + 1e-6), pDlI = dlKIm / (rDlN + 1e-6), pThR = thKRe / (rThN + 1e-6), pThI = thKIm / (rThN + 1e-6);

    this.R_delta += (rDlN - this.R_delta) * 0.05; this.R_theta += (rThN - this.R_theta) * 0.05;
    this.coherenceGate += (Math.min(1.0, Math.max(0.0, Math.sqrt(this.R_delta * this.R_theta + 1e-6) * 1.45 - 0.12)) * Math.tanh(this.rmsUv * 0.15) - this.coherenceGate) * 0.08;
    const eogA = Math.sqrt(dlM2S / NUM_CH + 1e-8);
    this.eogBase += (eogA - this.eogBase) * this.alphaEogBase;
    this.eogIndex += (Math.min(1.0, Math.max(0.0, (eogA / (this.eogBase + 1e-4)) - 1.85) * (1.0 / (1.0 + Math.exp(-5.0 * (rDlN - 0.70)))) * Math.tanh(this.rmsUv / 42.0)) - this.eogIndex) * this.alphaEogIdx;

    this.tmpPsd48.fill(0.0);
    for (let c = 0; c < NUM_CH; c++) {
      const xin = Math.tanh((xAc[c] - meanAc) * autoInv * 1.2);
      for (let f = 0; f < NUM_FREQS; f++) {
        const idx = f * NUM_CH + c;
        const nr = this.cRot[f] * this.zRe[idx] - this.sRot[f] * this.zIm[idx] + this.gIn[f] * xin;
        const ni = this.sRot[f] * this.zRe[idx] + this.cRot[f] * this.zIm[idx];
        this.zRe[idx] = nr; this.zIm[idx] = ni;
        const m2 = nr * nr + ni * ni, psd = m2 / this.enbwGain48[f];
        this.tmpPsd48x16[idx] = psd; this.tmpPsd48[f] += psd;
        const inv = 1.0 / Math.sqrt(m2 + 1e-8);
        this.pRe[idx] = nr * inv; this.pIm[idx] = ni * inv;
      }
    }
    for (let f = 0; f < NUM_FREQS; f++) {
      this.tmpPsd48[f] /= NUM_CH;
      this.psd48Ema[f] += (this.tmpPsd48[f] - this.psd48Ema[f]) * 0.08;
    }

    const bRanges = [[0, 8], [8, 16], [16, 19], [19, 24], [24, 32], [32, 40]];
    for (let b = 0; b < 6; b++) {
      let sW = 0, cnt = 0;
      for (let f = bRanges[b][0]; f < bRanges[b][1]; f++) {
        for (let c = 0; c < NUM_CH; c++) { sW += this.zRe[f * NUM_CH + c]; cnt++; }
      }
      this.bandWave6[b] = sW / cnt;
    }

    for (let b = 0; b < NUM_BANDS; b++) {
      let bs = 0.0; const fb = b * BINS_PER_GROUP;
      for (let k = 0; k < BINS_PER_GROUP; k++) bs += this.tmpPsd48[fb + k];
      for (let k = 0; k < BINS_PER_GROUP; k++) this.tmpSubW[fb + k] = (this.tmpPsd48[fb + k] + 1e-7) / (bs + 8e-7);
    }

    let pDl = 0, pTh = 0, pAl = 0, pBe = 0, pSg = 0, pFg = 0;
    for (let i = 0; i < 8; i++) { pDl += this.tmpPsd48[i]; pTh += this.tmpPsd48[8 + i]; pSg += this.tmpPsd48[24 + i]; pFg += this.tmpPsd48[32 + i]; }
    for (let i = 16; i < 19; i++) pAl += this.tmpPsd48[i];
    for (let i = 19; i < 24; i++) pBe += this.tmpPsd48[i];
    const bP6 = [pDl / 8, pTh / 8, pAl / 3, pBe / 5, pSg / 8, pFg / 8];
    let lm6 = 0, slR = 0;
    for (let b = 0; b < 6; b++) { this.bandLogPEma6[b] += (Math.log(bP6[b] + 1e-7) - this.bandLogPEma6[b]) * this.alphaBandEnv; lm6 += this.bandLogPEma6[b]; slR += this.bandLogPEma6[b] * this.slopeW6[b]; }
    lm6 /= 6.0; this.aperiodicSlope += (Math.max(-1.0, Math.min(4.5, slR)) - this.aperiodicSlope) * this.alphaSlope;
    for (let b = 0; b < 6; b++) this.bandBumps6[b] = Math.max(0.0, this.bandLogPEma6[b] - (lm6 - this.aperiodicSlope * this.xF6[b]));

    let dlWS = 0, dlFS = 0, thWS = 0, thFS = 0;
    for (let i = 0; i < 8; i++) {
      const fD = Math.log(this.tmpPsd48[i] + 1e-7) - (lm6 - this.aperiodicSlope * this.xF24[i]);
      const wD = Math.exp(Math.max(-10, Math.min(10, fD * 3.5))); dlWS += wD; dlFS += wD * this.freqs24[i];
      const fT = Math.log(this.tmpPsd48[8 + i] + 1e-7) - (lm6 - this.aperiodicSlope * this.xF24[8 + i]);
      const wT = Math.exp(Math.max(-10, Math.min(10, fT * 3.5))); thWS += wT; thFS += wT * this.freqs24[8 + i];
    }
    this.dlFreqHz += (Math.max(1.1, Math.min(3.4, dlFS / (dlWS + 1e-8))) - this.dlFreqHz) * 0.025;
    this.thFreqHz += (Math.max(3.8, Math.min(8.4, thFS / (thWS + 1e-8))) - this.thFreqHz) * 0.030;

    const da = this.dlPhase01 * TWO_PI, ta = this.thPhase01 * TWO_PI;
    this.dlPhase01 = ((this.dlPhase01 + this.dlFreqHz / this.eegFs + 0.045 * this.R_delta * (pDlI * Math.cos(da) - pDlR * Math.sin(da))) % 1.0 + 1.0) % 1.0;
    this.thPhase01 = ((this.thPhase01 + this.thFreqHz / this.eegFs + 0.060 * this.R_theta * (pThI * Math.cos(ta) - pThR * Math.sin(ta))) % 1.0 + 1.0) % 1.0;

    const dcP = Math.cos(this.dlPhase01 * TWO_PI), dsP = Math.sin(this.dlPhase01 * TWO_PI);
    const tcP = Math.cos(this.thPhase01 * TWO_PI), tsP = Math.sin(this.thPhase01 * TWO_PI);
    let sWD = 0, sWT = 0;
    for (let g = 0; g < G_SLOTS; g++) { this.wDelta[g] = Math.exp(3.5 * (dcP * this.cosMu[g] + dsP * this.sinMu[g])); sWD += this.wDelta[g]; }
    for (let g = 0; g < G_SLOTS; g++) this.wDelta[g] /= sWD;
    for (let l = 0; l < L_SLOTS; l++) { this.wTheta[l] = Math.exp(4.0 * (tcP * this.cosNu[l] + tsP * this.sinNu[l])); sWT += this.wTheta[l]; }
    for (let l = 0; l < L_SLOTS; l++) this.wTheta[l] /= sWT;

    for (let c = 0; c < NUM_CH; c++) {
      let cAl = 0, cBe = 0, cSg = 0, cFg = 0;
      for (let f = 16; f < 19; f++) cAl += this.tmpPsd48x16[f * NUM_CH + c];
      for (let f = 19; f < 24; f++) cBe += this.tmpPsd48x16[f * NUM_CH + c];
      for (let f = 24; f < 32; f++) cSg += this.tmpPsd48x16[f * NUM_CH + c];
      for (let f = 32; f < 40; f++) cFg += this.tmpPsd48x16[f * NUM_CH + c];
      this.tmpLp4x16[c] = Math.log(cAl / 3 + 1e-7); this.tmpLp4x16[NUM_CH + c] = Math.log(cBe / 5 + 1e-7);
      this.tmpLp4x16[2 * NUM_CH + c] = Math.log(cSg / 8 + 1e-7); this.tmpLp4x16[3 * NUM_CH + c] = Math.log(cFg / 8 + 1e-7);
    }

    let gS = 0, cS = 0, pS = 0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d]; let m4 = 0.0;
      for (let k = 0; k < 4; k++) {
        const idx = k * NUM_PAIRS + d;
        this.dipLogP4x120[idx] += (0.5 * (this.tmpLp4x16[k * NUM_CH + ci] + this.tmpLp4x16[k * NUM_CH + cj]) - this.dipLogP4x120[idx]) * this.alphaBandEnv;
        m4 += this.dipLogP4x120[idx];
      }
      m4 *= 0.25; let zAl = 0, zBe = 0, zSg = 0, zFg = 0;
      for (let k = 0; k < 4; k++) {
        const idx = k * NUM_PAIRS + d, df = (this.dipLogP4x120[idx] - m4) - this.dipOscMean4x120[idx];
        this.dipOscMean4x120[idx] += df * this.alphaBandBase; this.dipOscVar4x120[idx] += (df * df - this.dipOscVar4x120[idx]) * this.alphaBandBase;
        const z = Math.max(-3.5, Math.min(3.5, df / Math.sqrt(this.dipOscVar4x120[idx] + 0.05)));
        if (k === 0) zAl = z; else if (k === 1) zBe = z; else if (k === 2) zSg = z; else zFg = z;
      }
      const zG = Math.max(zFg, zSg);
      this.gateIn120[d] += ((1.0 / (1.0 + Math.exp(-1.2 * (zG - 0.55 * zBe - 0.35 * zAl)))) - this.gateIn120[d]) * 0.15;
      this.clearOut120[d] += (Math.min(1.0, Math.max(0.0, zBe - 0.45) * Math.max(0.0, 0.65 - zG)) - this.clearOut120[d]) * 0.15;
      this.prosp120[d] += (Math.tanh(0.9 * (zSg - zFg)) - this.prosp120[d]) * this.alphaProsp;
      gS += this.gateIn120[d]; cS += this.clearOut120[d]; pS += this.prosp120[d];
    }
    this.wmGateIn = gS / NUM_PAIRS; this.wmClearOut = cS / NUM_PAIRS; this.prospMode = pS / NUM_PAIRS;

    const bumpTh = this.bandBumps6[1], bumpAl = this.bandBumps6[2];
    const bumpLoB = Math.max(0.0, Math.log(0.5 * (this.tmpPsd48[19] + this.tmpPsd48[20]) + 1e-7) - (lm6 - this.aperiodicSlope * 0.5 * (this.xF24[19] + this.xF24[20])));
    const bumpHiB = Math.max(0.0, Math.log((this.tmpPsd48[21] + this.tmpPsd48[22] + this.tmpPsd48[23]) / 3 + 1e-7) - (lm6 - this.aperiodicSlope * this.xF24[22]));
    const bumpGam = 0.5 * (this.bandBumps6[4] + this.bandBumps6[5]);
    let nWS = 0, nFS = 0;
    for (let f = 0; f < 24; f++) { const w = Math.exp(Math.min(10, Math.max(0, Math.log(this.tmpPsd48[f] + 1e-7) - (lm6 - this.aperiodicSlope * this.xF24[f])) * 3.5)); nWS += w; nFS += w * this.freqs24[f]; }
    this.natFreqHz += ((nFS / (nWS + 1e-6)) - this.natFreqHz) * 0.04;

    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      for (let b = 0; b < NUM_BANDS; b++) {
        let sR = 0, sI = 0; const fb = b * BINS_PER_GROUP;
        for (let k = 0; k < BINS_PER_GROUP; k++) {
          const f = fb + k, ii = f * NUM_CH + ci, ij = f * NUM_CH + cj, pi = f * NUM_PAIRS + d, ap = this.alphaPsi[f];
          this.psiRe[pi] += ((this.pRe[ii] * this.pRe[ij] + this.pIm[ii] * this.pIm[ij]) - this.psiRe[pi]) * ap;
          this.psiIm[pi] += ((this.pIm[ii] * this.pRe[ij] - this.pRe[ii] * this.pIm[ij]) - this.psiIm[pi]) * ap;
          const w = this.tmpSubW[f]; sR += w * this.psiRe[pi]; sI += w * this.psiIm[pi];
        }
        const rc = Math.max(-0.995, Math.min(0.995, sR));
        this.C_6x120[b * NUM_PAIRS + d] = Math.max(-1.0, Math.min(1.0, sI / Math.sqrt(1.0 - rc * rc + 0.16)));
        if (b === 5) this.tmpRipPlv120[d] = Math.min(1.0, Math.sqrt(sR * sR + sI * sI + 1e-8));
      }
    }
    for (let f = 0; f < NUM_FREQS; f++) {
      const fo = f * NUM_CH; let pr = 0, pi = 0;
      for (let i = 0; i < 4; i++) { const rc = REF_RING_IDX[i]; pr += this.pRe[fo + rc]; pi += this.pIm[fo + rc]; }
      const iv = 1.0 / Math.sqrt(pr * pr + pi * pi + 1e-8); pr *= iv; pi *= iv; const ap = this.alphaPsi[f];
      for (let c = 0; c < NUM_CH; c++) { const idx = fo + c; this.psiRefRe[idx] += ((this.pRe[idx] * pr + this.pIm[idx] * pi) - this.psiRefRe[idx]) * ap; this.psiRefIm[idx] += ((this.pIm[idx] * pr - this.pRe[idx] * pi) - this.psiRefIm[idx]) * ap; }
    }
    for (let b = 0; b < NUM_BANDS; b++) {
      const fb = b * BINS_PER_GROUP;
      for (let c = 0; c < NUM_CH; c++) {
        let sr = 0, si = 0;
        for (let k = 0; k < BINS_PER_GROUP; k++) { const f = fb + k, w = this.tmpSubW[f]; sr += w * this.psiRefRe[f * NUM_CH + c]; si += w * this.psiRefIm[f * NUM_CH + c]; }
        const rc = Math.max(-0.995, Math.min(0.995, sr));
        this.C_ref_6x16[b * NUM_CH + c] = Math.max(-1.0, Math.min(1.0, si / Math.sqrt(1.0 - rc * rc + 0.16)));
      }
    }

    let wbx = 0, wby = 0, wgx = 0, wgy = 0;
    for (let d = 0; d < NUM_PAIRS; d++) { const cb = this.C_6x120[2 * NUM_PAIRS + d], cg = this.C_6x120[4 * NUM_PAIRS + d]; wbx += cb * this.ux136[d]; wby += cb * this.uy136[d]; wgx += cg * this.ux136[d]; wgy += cg * this.uy136[d]; }
    for (let c = 0; c < NUM_CH; c++) { const cb = this.C_ref_6x16[2 * NUM_CH + c], cg = this.C_ref_6x16[4 * NUM_CH + c]; wbx += cb * this.ux136[NUM_PAIRS + c]; wby += cb * this.uy136[NUM_PAIRS + c]; wgx += cg * this.ux136[NUM_PAIRS + c]; wgy += cg * this.uy136[NUM_PAIRS + c]; }
    const iWb = 1.0 / Math.sqrt(wbx * wbx + wby * wby + 1e-8), iWg = 1.0 / Math.sqrt(wgx * wgx + wgy * wgy + 1e-8);
    this.waveBetaX += (wbx - this.waveBetaX) * 0.15; this.waveBetaY += (wby - this.waveBetaY) * 0.15;
    this.waveFastGX += (wgx - this.waveFastGX) * 0.15; this.waveFastGY += (wgy - this.waveFastGY) * 0.15;
    this.waveRelCosBG += (Math.max(-1.0, Math.min(1.0, (wbx * iWb) * (wgx * iWg) + (wby * iWb) * (wgy * iWg))) - this.waveRelCosBG) * 0.08;

    let bN2 = 1e-6, fN2 = 1e-6;
    for (let d = 0; d < NUM_PAIRS; d++) { bN2 += this.C_6x120[2 * NUM_PAIRS + d] ** 2; fN2 += this.C_6x120[4 * NUM_PAIRS + d] ** 2; }
    const iB = 1.0 / Math.sqrt(bN2), iF = 1.0 / Math.sqrt(fN2), sqP = Math.sqrt(NUM_PAIRS);
    const tauScale = Math.max(0.40, Math.min(2.20, 45.0 / Math.max(15.0, Math.min(120.0, this.intTauMs))));

    for (let g = 0; g < G_SLOTS; g++) {
      const wg = this.wDelta[g];
      for (let l = 0; l < L_SLOTS; l++) {
        const wgl = wg * this.wTheta[l], wBase = (g * L_SLOTS + l) * NUM_PAIRS;
        for (let d = 0; d < NUM_PAIRS; d++) {
          this.M_word[wBase + d] *= (1.0 - Math.min(0.06, this.etaClear * 0.45 * this.clearOut120[d] * tauScale));
          if (wgl < 1e-4) continue;
          const pb = this.C_6x120[2 * NUM_PAIRS + d] * iB; this.pBeta[d] = pb;
          const errD = Math.min(1.6, Math.max(0.25, Math.abs(this.C_6x120[4 * NUM_PAIRS + d] * iF - pb) * sqP));
          const wGate = 0.20 + 0.80 / (1.0 + Math.exp(-4.0 * (this.gateIn120[d] - 0.45)));
          const w2d = wgl * this.etaWrite * errD * wGate;
          for (let b = 0; b < NUM_BANDS; b++) { const mi = ((b * G_SLOTS + g) * L_SLOTS + l) * NUM_PAIRS + d; this.M_bar[mi] += w2d * (this.C_6x120[b * NUM_PAIRS + d] - this.M_bar[mi]); }
          const pn = 0.5 * (1.0 + this.prosp120[d]);
          const vg = (1.0 - pn) * this.C_6x120[4 * NUM_PAIRS + d] + pn * this.C_6x120[3 * NUM_PAIRS + d];
          const vWm = 0.28 * this.C_6x120[1 * NUM_PAIRS + d] + 0.24 * this.C_6x120[2 * NUM_PAIRS + d] + 0.48 * vg;
          this.M_word[wBase + d] += w2d * (vWm - this.M_word[wBase + d]);
        }
      }
    }

    let sN2 = 1e-6;
    for (let d = 0; d < NUM_PAIRS; d++) {
      let zp = 0, zf = 0;
      for (let g = 0; g < G_SLOTS; g++) { const wg = this.wDelta[g]; zp += wg * 0.5 * (this.M_word[(g * L_SLOTS) * NUM_PAIRS + d] + this.M_word[(g * L_SLOTS + 1) * NUM_PAIRS + d]); zf += wg * 0.5 * (this.M_word[(g * L_SLOTS + 6) * NUM_PAIRS + d] + this.M_word[(g * L_SLOTS + 7) * NUM_PAIRS + d]); }
      const sn = this.sState[d] + 0.22 * (zf - zp) + 0.08 * (this.pBeta[d] - this.sState[d]);
      this.sState[d] = sn; sN2 += sn * sn;
    }
    const iS = 1.0 / Math.sqrt(sN2); for (let d = 0; d < NUM_PAIRS; d++) this.sState[d] *= iS;

    let coripS = 0;
    for (let c = 0; c < NUM_CH; c++) {
      let eR = 0, eFl = 0;
      for (let f = 41; f <= 46; f++) eR += this.tmpPsd48x16[f * NUM_CH + c] * this.enbwGain48[f];
      for (let f = 32; f <= 34; f++) eFl += this.tmpPsd48x16[f * NUM_CH + c] * this.enbwGain48[f];
      const lR = Math.log(eR / 6 + 1e-7), lF = Math.log(Math.max(eFl / 3, this.tmpPsd48x16[47 * NUM_CH + c] * this.enbwGain48[47]) + 1e-7);
      const dR = lR - this.ripLogMean16[c]; this.ripLogMean16[c] += dR * this.alphaBurst; this.ripLogVar16[c] += (dR * dR - this.ripLogVar16[c]) * this.alphaBurst;
      const zR = Math.max(-3.5, Math.min(5.0, dR / Math.sqrt(this.ripLogVar16[c] + 0.05)));
      const dF = lF - this.flankLogMean16[c]; this.flankLogMean16[c] += dF * this.alphaBurst; this.flankLogVar16[c] += (dF * dF - this.flankLogVar16[c]) * this.alphaBurst;
      const zF = Math.max(-3.5, Math.min(5.0, dF / Math.sqrt(this.flankLogVar16[c] + 0.05)));
      this.coripCh16[c] += ((1.0 / (1.0 + Math.exp(-2.2 * (Math.max(0.0, zR - 0.85 * Math.max(0.0, zF)) - 1.6)))) - this.coripCh16[c]) * this.alphaCorip;
      coripS += this.coripCh16[c];
    }
    this.coripFrac = coripS / NUM_CH;
    const cb = 1.0 + 2.0 * this.coripFrac;
    for (let d = 0; d < NUM_PAIRS; d++) this.burstZ[d] = Math.min(3.0, Math.max(0.0, 3.0 * this.coripCh16[this.pairI[d]] * this.coripCh16[this.pairJ[d]] * this.tmpRipPlv120[d] * cb));

    this.trfPtr = (this.trfPtr + 255) & 255;
    const tBase = this.trfPtr * NUM_CH;
    for (let c = 0; c < NUM_CH; c++) this.trfHist256x16[tBase + c] = xTrf[c];
    this.audTagHist256[this.trfPtr] = audioOnsetFlux; this.visTagHist256[this.trfPtr] = visOnsetFlux;
    this.audTagVar += (audioOnsetFlux * audioOnsetFlux - this.audTagVar) * this.alphaTrf;
    this.visTagVar += (visOnsetFlux * visOnsetFlux - this.visTagVar) * this.alphaTrf;
    const midP = (this.trfPtr + 128) & 255, midB = midP * NUM_CH;
    let paM = 0, paNM = 0, pvM = 0, pvNM = 0;
    for (let k = 0; k < 12; k++) {
      const lag = this.trackK12[k], pI = (midP + lag) & 255, nI = (midP + 256 - lag) & 255;
      const aP = this.audTagHist256[pI], aN = this.audTagHist256[nI], vP = this.visTagHist256[pI], vN = this.visTagHist256[nI];
      let saP = 0, saN = 0, svP = 0, svN = 0; const kO = k * NUM_CH;
      for (let c = 0; c < NUM_CH; c++) {
        const ym = this.trfHist256x16[midB + c];
        this.audTrfPos12x16[kO + c] += (aP * ym - this.audTrfPos12x16[kO + c]) * this.alphaTrf;
        this.audTrfNeg12x16[kO + c] += (aN * ym - this.audTrfNeg12x16[kO + c]) * this.alphaTrf;
        this.visTrfPos12x16[kO + c] += (vP * ym - this.visTrfPos12x16[kO + c]) * this.alphaTrf;
        this.visTrfNeg12x16[kO + c] += (vN * ym - this.visTrfNeg12x16[kO + c]) * this.alphaTrf;
        saP += this.audTrfPos12x16[kO + c] ** 2; saN += this.audTrfNeg12x16[kO + c] ** 2;
        svP += this.visTrfPos12x16[kO + c] ** 2; svN += this.visTrfNeg12x16[kO + c] ** 2;
      }
      this.paPos12[k] = saP / NUM_CH; this.paNeg12[k] = saN / NUM_CH; this.pvPos12[k] = svP / NUM_CH; this.pvNeg12[k] = svN / NUM_CH;
      if (this.paPos12[k] > paM) paM = this.paPos12[k]; if (this.pvPos12[k] > pvM) pvM = this.pvPos12[k];
      paNM += this.paNeg12[k]; pvNM += this.pvNeg12[k];
    }
    paNM /= 12; pvNM /= 12;
    let paNV = 1e-10, pvNV = 1e-10, aLW = 0, aLS = 0, vLW = 0, vLS = 0;
    for (let k = 0; k < 12; k++) {
      paNV += (this.paNeg12[k] - paNM) ** 2; pvNV += (this.pvNeg12[k] - pvNM) ** 2;
      const wa = Math.exp(Math.min(10, (this.paPos12[k] / (paNM + 1e-6)) * 1.8)), wv = Math.exp(Math.min(10, (this.pvPos12[k] / (pvNM + 1e-6)) * 1.8));
      aLW += wa; aLS += wa * this.trackLagsMs12[k]; vLW += wv; vLS += wv * this.trackLagsMs12[k];
    }
    const hA = 1.0 / (1.0 + Math.exp(-40.0 * (Math.sqrt(this.audTagVar + 1e-8) - 0.02)));
    const hV = (visActive ? 1.0 : 0.0) / (1.0 + Math.exp(-40.0 * (Math.sqrt(this.visTagVar + 1e-8) - 0.01)));
    this.audTrackZ += (Math.max(-2, Math.min(12, (paM - paNM) / (Math.sqrt(paNV / 12) + paNM * 0.25 + 1e-6))) * hA - this.audTrackZ) * 0.06;
    this.visTrackZ += (Math.max(-2, Math.min(12, (pvM - pvNM) / (Math.sqrt(pvNV / 12) + pvNM * 0.25 + 1e-6))) * hV - this.visTrackZ) * 0.06;
    this.audLagMs += ((aLS / (aLW + 1e-6)) - this.audLagMs) * 0.06; this.visLagMs += ((vLS / (vLW + 1e-6)) - this.visLagMs) * 0.06;
    this.probListening += ((1.0 / (1.0 + Math.exp(-1.25 * (this.audTrackZ - 1.35)))) * hA - this.probListening) * 0.06;
    this.probWatching += ((1.0 / (1.0 + Math.exp(-1.25 * (this.visTrackZ - 1.35)))) * hV - this.probWatching) * 0.06;

    const fI = (this.intTauMs - 45) / 30, fS = this.aperiodicSlope - 1, nf = this.natFreqHz;
    const aE = this.probListening * Math.min(2, Math.max(0, this.audTrackZ / 3)), vE = this.probWatching * Math.min(2, Math.max(0, this.visTrackZ / 3));
    const v1 = vE * Math.exp(-0.5 * ((this.visLagMs - 85) / 30) ** 2), v2 = vE * Math.exp(-0.5 * ((this.visLagMs - 140) / 35) ** 2), v3 = vE * Math.exp(-0.5 * ((this.visLagMs - 190) / 40) ** 2);
    const a1 = aE * Math.exp(-0.5 * ((this.audLagMs - 115) / 35) ** 2), a2 = aE * Math.exp(-0.5 * ((this.audLagMs - 180) / 40) ** 2);
    const sc = [
      2.1 * bumpAl - 1.4 * fI - 2.4 * this.eogIndex - 0.7 * bumpHiB - 0.6 * fS + 0.4 * bumpGam - 0.45 * Math.abs(nf - 10) / 4 + 2.8 * v1 - 0.6 * a1,
      1.4 * bumpAl + 1.3 * bumpLoB - 0.4 * Math.abs(fI) - 1.9 * this.eogIndex - 0.40 * Math.abs(nf - 12.5) / 5 + 2.2 * v2 + 0.6 * a1,
      1.6 * bumpLoB + 1.6 * bumpHiB - 1.5 * this.eogIndex - 0.4 * Math.abs(fI) - 0.40 * Math.abs(nf - 18) / 6 + 1.4 * a1,
      1.7 * bumpTh + 0.5 * fI - 0.5 * Math.abs(this.eogIndex - 0.22) - 0.7 * bumpAl - 0.35 * Math.abs(nf - 6.5) / 4 + 2.4 * a1 + 0.6 * v3,
      1.9 * bumpHiB + 0.9 * fI + 0.6 * fS + 0.5 * this.eogIndex - 1.0 * bumpAl - 0.40 * Math.abs(nf - 22) / 6 + 1.5 * a2 + 1.2 * v3,
      2.6 * this.eogIndex + 1.5 * fI + 1.1 * bumpTh + 0.8 * fS - 1.3 * bumpAl - 0.8 * bumpHiB + 1.2 * a2 + 1.2 * v3
    ];
    let scS = 0, bP = -1, bI = 3;
    for (let r = 0; r < 6; r++) { sc[r] = Math.exp(Math.max(-10, Math.min(10, sc[r]))); scS += sc[r]; }
    for (let r = 0; r < 6; r++) { this.regionProbs6[r] += ((sc[r] / scS) - this.regionProbs6[r]) * this.alphaRegion; if (this.regionProbs6[r] > bP) { bP = this.regionProbs6[r]; bI = r; } }
    this.regionPredIdx = bI;

    if ((this.tick++ & 3) === 0) {
      for (let d = 0; d < NUM_PAIRS; d++) {
        let m = 0; for (let s = 0; s < 32; s++) m += this.M_word[s * NUM_PAIRS + d]; m /= 32;
        let v = 0; for (let s = 0; s < 32; s++) { const df = this.M_word[s * NUM_PAIRS + d] - m; v += df * df; }
        this.dipVar120[d] += ((v / 32 + 0.01) - this.dipVar120[d]) * 0.05;
        const iw = 1.0 / Math.sqrt(this.dipVar120[d] + 0.015);
        for (let q = 0; q < 16; q++) this.tmpM16w[q * NUM_PAIRS + d] = 0.5 * (this.M_word[(q * 2) * NUM_PAIRS + d] + this.M_word[(q * 2 + 1) * NUM_PAIRS + d]) * iw;
      }
      let rm = 0;
      for (let pi = 0; pi < NUM_PAIRS; pi++) {
        const qi = this.pairI[pi] * NUM_PAIRS, qj = this.pairJ[pi] * NUM_PAIRS; let d2 = 1e-6;
        for (let d = 0; d < NUM_PAIRS; d++) { const df = this.tmpM16w[qi + d] - this.tmpM16w[qj + d]; d2 += df * df; }
        const ds = Math.sqrt(d2); this.tmpRdmVec120[pi] = ds; rm += ds;
      }
      rm /= NUM_PAIRS; let rn2 = 1e-6;
      for (let pi = 0; pi < NUM_PAIRS; pi++) { const c = this.tmpRdmVec120[pi] - rm; this.tmpRdmVec120[pi] = c; rn2 += c * c; }
      const ir = 1.0 / Math.sqrt(rn2); let rO = 0, rC = 0;
      for (let pi = 0; pi < NUM_PAIRS; pi++) { const u = this.tmpRdmVec120[pi] * ir; this.tmpRdmVec120[pi] = u; rO += u * this.rdmOrth120[pi]; rC += u * this.rdmChain120[pi]; }
      this.wmHrs += ((rO - rC) - this.wmHrs) * 0.12;
      let bR = 0, wS = 0, lgaS = 0, lgsS = 0;
      for (let m = 0; m < this.numRdmModels; m++) {
        const mo = m * NUM_PAIRS; let cr = 0; for (let pi = 0; pi < NUM_PAIRS; pi++) cr += this.rdmModels[mo + pi] * this.tmpRdmVec120[pi];
        if (cr > bR) bR = cr;
        const wm = Math.exp(Math.max(-15, Math.min(15, cr * 12))); wS += wm; lgaS += wm * this.rdmLgaTable[m]; lgsS += wm * this.rdmLgsTable[m];
      }
      this.rdmFitR += (Math.min(1, Math.max(0, bR)) - this.rdmFitR) * 0.12;
      this.wmLgaDeg += ((lgaS / (wS + 1e-8)) - this.wmLgaDeg) * 0.12;
      this.wmLgs += ((lgsS / (wS + 1e-8)) - this.wmLgs) * 0.12;
    }
  }
}
