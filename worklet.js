const NUM_CH = 16;
const NUM_PAIRS = 120;
const NUM_PAIRS_136 = 136;
const NUM_BANDS = 6;
const BINS_PER_GROUP = 8;
const NUM_FREQS = 48;
const G_SLOTS = 4;
const L_SLOTS = 8;
const TWO_PI = 2.0 * Math.PI;

// Physical 26-mm FreeEEG16-alpha2 coordinates (mm) + REF (+5.50, 0) + GND (-5.49, 0)
const COORDS_X16 = new Float32Array([
  10.14,  7.43,  2.75,  2.72, -2.72, -2.75, -7.42, -10.14,
 -10.14, -7.43, -2.75, -2.72,  2.72,  2.75,  7.43,  10.14
]);
const COORDS_Y16 = new Float32Array([
  -2.72, -7.43, -4.77, -10.15, -10.14, -4.77, -7.42, -2.73,
   2.72,  7.43,  4.76,  10.14,  10.15,  4.77,  7.42,  2.71
]);
const REF_16_X = 5.50, REF_16_Y = 0.0;
const GND_16_X = -5.49, GND_16_Y = 0.0;
const REF_RING_IDX = new Uint8Array([0, 1, 14, 15]);
const GND_RING_IDX = new Uint8Array([6, 7, 8, 9]);
const REGION_NAMES = ['Oz', 'Pz', 'Cz', 'FCz', 'F3/F4', 'Fpz/AFz'];

class NeuroPedalWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fs = sampleRate;
    this.eegFs = 250.0;
    this.mode = 'psytrance';
    this.style = 'forest';
    this.styleAssist = 0.55;
    this.wetMix = 0.74;
    this.minGate = 0.15;
    this.useSim = false;
    this.visActive = true;
    this.simStep = 0;

    this.eegQueue = [];
    this.qHead = 0;

    this.pairI = new Uint8Array(NUM_PAIRS);
    this.pairJ = new Uint8Array(NUM_PAIRS);
    let p = 0;
    for (let i = 0; i < NUM_CH; i++) {
      for (let j = i + 1; j < NUM_CH; j++) {
        this.pairI[p] = i;
        this.pairJ[p] = j;
        p++;
      }
    }

    // 136-dipole physical directional & curl basis (120 inter-electrode + 16 electrode-to-REF)
    this.ux120 = new Float32Array(NUM_PAIRS);
    this.uy120 = new Float32Array(NUM_PAIRS);
    this.ux136 = new Float32Array(NUM_PAIRS_136);
    this.uy136 = new Float32Array(NUM_PAIRS_136);
    this.curlW136 = new Float32Array(NUM_PAIRS_136);
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      const dx = COORDS_X16[cj] - COORDS_X16[ci];
      const dy = COORDS_Y16[cj] - COORDS_Y16[ci];
      const dist = Math.sqrt(dx * dx + dy * dy + 1e-6);
      this.ux120[d] = (dx / dist) / NUM_PAIRS;
      this.uy120[d] = (dy / dist) / NUM_PAIRS;
      this.ux136[d] = (dx / dist) / NUM_PAIRS_136;
      this.uy136[d] = (dy / dist) / NUM_PAIRS_136;
      this.curlW136[d] = ((COORDS_X16[ci] * dy - COORDS_Y16[ci] * dx) / 100.0) / NUM_PAIRS_136;
    }
    for (let c = 0; c < NUM_CH; c++) {
      const dx = REF_16_X - COORDS_X16[c];
      const dy = REF_16_Y - COORDS_Y16[c];
      const dist = Math.sqrt(dx * dx + dy * dy + 1e-6);
      this.ux136[NUM_PAIRS + c] = (dx / dist) / NUM_PAIRS_136;
      this.uy136[NUM_PAIRS + c] = (dy / dist) / NUM_PAIRS_136;
      this.curlW136[NUM_PAIRS + c] = ((COORDS_X16[c] * dy - COORDS_Y16[c] * dx) / 100.0) / NUM_PAIRS_136;
    }

    // Topological neighbor lookup on the 32-cell (4 Delta x 8 Theta) torus
    this.idxThPrev32 = new Uint8Array(32);
    this.idxThNext32 = new Uint8Array(32);
    this.idxDlPrev32 = new Uint8Array(32);
    for (let g = 0; g < G_SLOTS; g++) {
      for (let l = 0; l < L_SLOTS; l++) {
        const s = g * L_SLOTS + l;
        this.idxThPrev32[s] = g * L_SLOTS + ((l + L_SLOTS - 1) % L_SLOTS);
        this.idxThNext32[s] = g * L_SLOTS + ((l + 1) % L_SLOTS);
        this.idxDlPrev32[s] = ((g + G_SLOTS - 1) % G_SLOTS) * L_SLOTS + l;
      }
    }

    this._initCarriers();
    this._initResonators();
    this._initToroidalRdmBank();

    // Pre-allocated zero-GC scratch & state buffers
    this.dcState = new Float32Array(NUM_CH);
    this.lp30State16 = new Float32Array(NUM_CH);
    this.chTrfVar16 = new Float32Array(NUM_CH).fill(100.0);
    this.satMask16 = new Float32Array(NUM_CH);
    this.satCount = 0;
    this.refGndAsym = 0.0;
    this.rmsUv = 0.0;

    this.tmpXAc = new Float32Array(NUM_CH);
    this.tmpGoodCh = new Float32Array(NUM_CH);
    this.tmpXTrf16 = new Float32Array(NUM_CH);
    this.tmpSimOut = new Float32Array(NUM_CH);
    this.tmpPsd48x16 = new Float32Array(NUM_FREQS * NUM_CH);
    this.tmpPsd48 = new Float32Array(NUM_FREQS);
    this.tmpSubW = new Float32Array(NUM_FREQS);
    this.tmpLp4x16 = new Float32Array(4 * NUM_CH);
    this.tmpSlotW8 = new Float32Array(L_SLOTS);
    this.tmpSlotW4 = new Float32Array(G_SLOTS);
    this.tmpW32 = new Float32Array(32);
    this.tmpRaw120 = new Float32Array(NUM_PAIRS);
    this.tmpGamma120 = new Float32Array(NUM_PAIRS);
    this.tmpMeaning120 = new Float32Array(NUM_PAIRS);
    this.tmpZNow120 = new Float32Array(NUM_PAIRS);
    this.tmpZThPrev120 = new Float32Array(NUM_PAIRS);
    this.tmpZThNext120 = new Float32Array(NUM_PAIRS);
    this.tmpZDlPrev120 = new Float32Array(NUM_PAIRS);
    this.tmpVThFlow120 = new Float32Array(NUM_PAIRS);
    this.tmpVDlFlow120 = new Float32Array(NUM_PAIRS);
    this.tmpCrossDlLock120 = new Float32Array(NUM_PAIRS);

    this.C_6x120 = new Float32Array(NUM_BANDS * NUM_PAIRS);
    this.C_ref_6x16 = new Float32Array(NUM_BANDS * NUM_CH);
    this.M_bar = new Float32Array(NUM_BANDS * G_SLOTS * L_SLOTS * NUM_PAIRS);
    this.M_word = new Float32Array(G_SLOTS * L_SLOTS * NUM_PAIRS);

    // Full-rank 120-D per-dipole Push-Pull & Prosp/Retro working memory state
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
    this.coripFrac = 0.0;
    this.tmpRipPlv120 = new Float32Array(NUM_PAIRS);
    this.burstZ = new Float32Array(NUM_PAIRS);

    // Audio-rate 6x120-D full-rank mirrors at current (g_Delta, l_Theta) and previous Delta (g_Delta-1, l_Theta)
    this.audS = new Float32Array(this.sState);
    this.audW_6x120 = new Float32Array(NUM_BANDS * NUM_PAIRS);
    this.audWDlPrev_6x120 = new Float32Array(NUM_BANDS * NUM_PAIRS);
    this.audBurst = new Float32Array(NUM_PAIRS);
    this.audGate120 = new Float32Array(NUM_PAIRS).fill(0.5);
    this.audClear120 = new Float32Array(NUM_PAIRS);
    this.audProsp120 = new Float32Array(NUM_PAIRS);

    // Passive diagnostic observers (NEVER used in audio synthesis!)
    this.bandLogPEma6 = new Float32Array(6);
    this.aperiodicSlope = 1.2;
    this.wmGateIn = 0.5;
    this.wmClearOut = 0.0;
    this.prospMode = 0.0;
    this.waveBetaX = 0.0; this.waveBetaY = 0.0;
    this.waveFastGX = 0.0; this.waveFastGY = 0.0;
    this.waveRelCosBG = 0.0;

    this.dipVar120 = new Float32Array(NUM_PAIRS).fill(0.05);
    this.tmpM16w = new Float32Array(16 * NUM_PAIRS);
    this.tmpRdmVec120 = new Float32Array(NUM_PAIRS);
    this.wmLgaDeg = 90.0;
    this.wmLgs = 0.8;
    this.rdmFitR = 0.0;
    this.wmHrs = 0.0;

    // Passive 16-ch ACF (INT_ms), NatF, EOG, and 16-ch Multivariate Audio/Visual TRF
    this.acHist64x16 = new Float32Array(64 * NUM_CH);
    this.acPtr = 0;
    this.acfVar0 = 1.0;
    this.acfCov6 = new Float32Array(6);
    this.intTauMs = 45.0;
    this.natFreqHz = 10.0;
    this.eogBase = 0.08;
    this.eogIndex = 0.0;

    this.trfHist256x16 = new Float32Array(256 * NUM_CH);
    this.audTagHist256 = new Float32Array(256);
    this.visTagHist256 = new Float32Array(256);
    this.trfPtr = 0;
    this.audTagVar = 1e-6;
    this.visTagVar = 1e-6;
    this.audTrfPos12x16 = new Float32Array(12 * NUM_CH);
    this.audTrfNeg12x16 = new Float32Array(12 * NUM_CH);
    this.visTrfPos12x16 = new Float32Array(12 * NUM_CH);
    this.visTrfNeg12x16 = new Float32Array(12 * NUM_CH);
    this.audTrackZ = 0.0;
    this.audLagMs = 130.0;
    this.probListening = 0.0;
    this.visTrackZ = 0.0;
    this.visLagMs = 120.0;
    this.probWatching = 0.0;
    this.regionProbs6 = new Float32Array(6).fill(1.0 / 6.0);
    this.regionPredIdx = 3;

    this.audFastEnv = 0.02;
    this.audSlowEnv = 0.02;
    this.audioOnsetFlux = 0.0;
    this.visFastEnv = 0.10;
    this.visSlowEnv = 0.10;
    this.visOnsetFlux = 0.0;

    this.freqs120 = new Float32Array(NUM_PAIRS);
    this.wModes120 = new Float32Array(NUM_PAIRS);
    this.oscPhases = new Float32Array(NUM_PAIRS);
    this.modPhases = new Float32Array(NUM_PAIRS);
    this.oscEnv = new Float32Array(NUM_PAIRS);

    this.micRe = new Float32Array(NUM_PAIRS);
    this.micIm = new Float32Array(NUM_PAIRS);
    this.micCRot = new Float32Array(NUM_PAIRS);
    this.micSRot = new Float32Array(NUM_PAIRS);
    this.micGIn = new Float32Array(NUM_PAIRS);
    this.micSpecEma = new Float32Array(NUM_PAIRS);
    this.micEnergyEma = 0.01;
    this.micOnset = 0.0;

    for (let m = 0; m < NUM_PAIRS; m++) {
      const f = 50.0 * Math.pow(2.0, m * (7.0 / NUM_PAIRS));
      this.freqs120[m] = f;
      this.wModes120[m] = TWO_PI * f / this.fs;
      const bw = f * 0.038 + 4.5;
      const r = Math.min(0.9993, Math.max(0.5, Math.exp(-Math.PI * bw / this.fs)));
      this.micCRot[m] = r * Math.cos(this.wModes120[m]);
      this.micSRot[m] = r * Math.sin(this.wModes120[m]);
      this.micGIn[m] = (1.0 - r) * 0.72;
    }

    this.priorKick32 = new Float32Array(32);
    this.priorBass32 = new Float32Array(32);
    this._buildStylePriors(this.style);

    this.audBarPhase4 = 0.0;
    this.audThPhase = 0.0;
    this.smoothDlHz = 2.00;
    this.smoothThHz = 5.20;
    this.smoothKMain = 1.0;
    this.smoothBVel = 0.95;
    this.smoothBMult = 1.0;
    this.bassPhase = 0.0;
    this.fRootSmooth = 52.0;
    this.bassIntervals = [1.0, 1.0, 1.05946, 1.33484, 1.49831, 2.0];

    this.tickCounter = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'eeg') {
        if (this.eegQueue.length - this.qHead > 96) {
          this.eegQueue = this.eegQueue.slice(this.qHead);
          this.qHead = 0;
        }
        this.eegQueue.push(d.sample);
      } else if (d.type === 'vis_active') {
        this.visActive = !!d.active;
      } else if (d.type === 'cfg') {
        if (d.mode !== undefined) this.mode = d.mode;
        if (d.style !== undefined) {
          this.style = d.style;
          this._buildStylePriors(this.style);
        }
        if (d.styleAssist !== undefined) this.styleAssist = d.styleAssist;
        if (d.wetMix !== undefined) this.wetMix = d.wetMix;
        if (d.useSim !== undefined) this.useSim = d.useSim;
        if (d.eegFs !== undefined && d.eegFs !== this.eegFs) {
          this.eegFs = d.eegFs;
          this.eegQueue = [];
          this.qHead = 0;
          this._initCarriers();
          this._initResonators();
        }
      }
    };
  }

  _initCarriers() {
    const mk = (f, bw) => {
      const w = TWO_PI * f / this.eegFs;
      const r = Math.min(0.9993, Math.max(0.5, Math.exp(-Math.PI * bw / this.eegFs)));
      return { c: r * Math.cos(w), s: r * Math.sin(w), g: 1.0 - r };
    };
    const dl = mk(2.1, 1.8);
    const th = mk(5.2, 3.0);
    this.dlC = dl.c; this.dlS = dl.s; this.dlG = dl.g;
    this.thC = th.c; this.thS = th.s; this.thG = th.g;

    this.zDlRe = new Float32Array(NUM_CH);
    this.zDlIm = new Float32Array(NUM_CH);
    this.zThRe = new Float32Array(NUM_CH);
    this.zThIm = new Float32Array(NUM_CH);
    this.prevPDlRe = 1.0; this.prevPDlIm = 0.0;
    this.prevPThRe = 1.0; this.prevPThIm = 0.0;
    this.R_delta = 0.0;
    this.R_theta = 0.0;
    this.coherenceGate = 0.0;
    this.dlFreqHz = 2.0;
    this.thFreqHz = 5.2;
    this.dlPhase01 = 0.0;
    this.thPhase01 = 0.0;

    this.cosMu = new Float32Array(G_SLOTS);
    this.sinMu = new Float32Array(G_SLOTS);
    for (let g = 0; g < G_SLOTS; g++) {
      const a = TWO_PI * g / G_SLOTS;
      this.cosMu[g] = Math.cos(a);
      this.sinMu[g] = Math.sin(a);
    }
    this.cosNu = new Float32Array(L_SLOTS);
    this.sinNu = new Float32Array(L_SLOTS);
    for (let l = 0; l < L_SLOTS; l++) {
      const a = TWO_PI * l / L_SLOTS;
      this.cosNu[l] = Math.cos(a);
      this.sinNu[l] = Math.sin(a);
    }
    this.wDelta = new Float32Array(G_SLOTS).fill(0.25);
    this.wTheta = new Float32Array(L_SLOTS).fill(0.125);

    this.alphaDc = 1.0 - Math.exp(-TWO_PI * 0.5 / this.eegFs);
    this.alphaLp30 = Math.min(0.65, 1.0 - Math.exp(-TWO_PI * 28.0 / this.eegFs));
    this.etaWrite = Math.min(0.45, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.025)));
    this.etaClear = Math.min(0.12, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.180)));
    this.alphaBurst = Math.min(0.06, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.80)));
    this.alphaBandEnv = Math.min(0.20, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.030)));
    this.alphaBandBase = Math.min(0.02, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 2.0)));
    this.alphaSlope = Math.min(0.10, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.25)));
    this.alphaProsp = Math.min(0.12, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.12)));
    this.alphaCorip = Math.min(0.35, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 0.025)));
    this.alphaAcf = Math.min(0.04, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 1.5)));
    this.alphaTrf = Math.min(0.025, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 3.0)));
    this.alphaEogBase = Math.min(0.02, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 3.0)));
    this.alphaEogIdx = Math.min(0.02, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 4.0)));
    this.alphaRegion = Math.min(0.03, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * 1.5)));

    const acfMs = [4, 8, 16, 32, 56, 96];
    this.acfLags6 = new Uint8Array(6);
    this.acfDtW6 = new Float32Array([4, 6, 12, 20, 32, 44]);
    for (let i = 0; i < 6; i++) {
      this.acfLags6[i] = Math.min(63, Math.max(1, Math.round(acfMs[i] * this.eegFs / 1000.0)));
    }
    this.trackLagsMs12 = new Float32Array(12);
    this.trackK12 = new Uint8Array(12);
    for (let i = 0; i < 12; i++) {
      const ms = 48.0 + (224.0 - 48.0) * (i / 11.0);
      this.trackLagsMs12[i] = ms;
      this.trackK12[i] = Math.min(120, Math.max(1, Math.round(ms * this.eegFs / 1000.0)));
    }
  }

  _initResonators() {
    const freqs = new Float32Array(NUM_FREQS);
    const bws = new Float32Array(NUM_FREQS);
    const alphaBeta = [9.2, 10.6, 12.2, 14.5, 17.5, 21.0, 24.8, 28.8];
    const abBws = [2.0, 2.0, 2.0, 3.0, 3.0, 3.0, 3.0, 3.0];
    const slowG = [31.0, 34.0, 37.0, 40.0, 43.0, 46.0, 53.0, 55.0];
    const ripF = [80.0, 83.0, 86.0, 88.5, 90.5, 93.0, 96.0, 99.0];

    for (let i = 0; i < 8; i++) {
      freqs[i] = 1.1 + (3.4 - 1.1) * (i / 7); bws[i] = 0.8;
      freqs[8 + i] = 3.8 + (8.4 - 3.8) * (i / 7); bws[8 + i] = 1.5;
      freqs[16 + i] = alphaBeta[i]; bws[16 + i] = abBws[i];
      freqs[24 + i] = slowG[i]; bws[24 + i] = 4.5;
      freqs[32 + i] = 58.0 + (94.0 - 58.0) * (i / 7); bws[32 + i] = 6.0;
      freqs[40 + i] = ripF[i]; bws[40 + i] = 4.5;
    }
    this.freqs24 = freqs.slice(0, 24);

    const meanF6 = [2.25, 6.10, 10.667, 21.32, 42.375, 76.0];
    let meanLogF6 = 0.0;
    const logF6 = new Float32Array(6);
    for (let b = 0; b < 6; b++) {
      logF6[b] = Math.log(meanF6[b]);
      meanLogF6 += logF6[b];
    }
    meanLogF6 /= 6.0;
    this.xF6 = new Float32Array(6);
    this.slopeW6 = new Float32Array(6);
    let xSq = 0.0;
    for (let b = 0; b < 6; b++) {
      this.xF6[b] = logF6[b] - meanLogF6;
      xSq += this.xF6[b] * this.xF6[b];
    }
    for (let b = 0; b < 6; b++) this.slopeW6[b] = -this.xF6[b] / xSq;
    this.xF24 = new Float32Array(24);
    for (let f = 0; f < 24; f++) this.xF24[f] = Math.log(freqs[f]) - meanLogF6;

    this.cRot = new Float32Array(NUM_FREQS);
    this.sRot = new Float32Array(NUM_FREQS);
    this.gIn = new Float32Array(NUM_FREQS);
    this.enbwGain48 = new Float32Array(NUM_FREQS);
    this.alphaPsi = new Float32Array(NUM_FREQS);
    const taus = [0.110, 0.060, 0.040, 0.025, 0.020, 0.018];
    for (let f = 0; f < NUM_FREQS; f++) {
      const w = TWO_PI * freqs[f] / this.eegFs;
      const r = Math.min(0.9993, Math.max(0.5, Math.exp(-Math.PI * bws[f] / this.eegFs)));
      this.cRot[f] = r * Math.cos(w);
      this.sRot[f] = r * Math.sin(w);
      this.gIn[f] = 1.0 - r;
      this.enbwGain48[f] = Math.max(1e-5, (1.0 - r) / (1.0 + r));
      const tau = taus[Math.floor(f / 8)];
      this.alphaPsi[f] = Math.min(0.65, Math.max(0.015, 1.0 - Math.exp(-1.0 / Math.max(1.0, this.eegFs * tau))));
    }
    this.zRe = new Float32Array(NUM_FREQS * NUM_CH);
    this.zIm = new Float32Array(NUM_FREQS * NUM_CH);
    this.pRe = new Float32Array(NUM_FREQS * NUM_CH);
    this.pIm = new Float32Array(NUM_FREQS * NUM_CH);
    this.psiRe = new Float32Array(NUM_FREQS * NUM_PAIRS);
    this.psiIm = new Float32Array(NUM_FREQS * NUM_PAIRS);
    this.psiRefRe = new Float32Array(NUM_FREQS * NUM_CH);
    this.psiRefIm = new Float32Array(NUM_FREQS * NUM_CH);
  }

  _initToroidalRdmBank() {
    const dg2 = new Float32Array(NUM_PAIRS);
    const dl2 = new Float32Array(NUM_PAIRS);
    const dotGl = new Float32Array(NUM_PAIRS);
    const dec2 = new Float32Array(NUM_PAIRS);

    for (let d = 0; d < NUM_PAIRS; d++) {
      const i = this.pairI[d], j = this.pairJ[d];
      const gi = (TWO_PI / 4.0) * Math.floor(i / 4), gj = (TWO_PI / 4.0) * Math.floor(j / 4);
      const li = (TWO_PI / 4.0) * (i % 4), lj = (TWO_PI / 4.0) * (j % 4);
      const ci = (TWO_PI / 16.0) * i, cj = (TWO_PI / 16.0) * j;
      const dgx = Math.cos(gj) - Math.cos(gi), dgy = Math.sin(gj) - Math.sin(gi);
      const dlx = Math.cos(lj) - Math.cos(li), dly = Math.sin(lj) - Math.sin(li);
      const dcx = Math.cos(cj) - Math.cos(ci), dcy = Math.sin(cj) - Math.sin(ci);
      dg2[d] = dgx * dgx + dgy * dgy;
      dl2[d] = dlx * dlx + dly * dly;
      dotGl[d] = dgx * dlx + dgy * dly;
      dec2[d] = dcx * dcx + dcy * dcy;
    }

    const normVec = (arr) => {
      let m = 0.0;
      for (let d = 0; d < NUM_PAIRS; d++) m += arr[d];
      m /= NUM_PAIRS;
      let s2 = 1e-8;
      const out = new Float32Array(NUM_PAIRS);
      for (let d = 0; d < NUM_PAIRS; d++) {
        const v = arr[d] - m;
        out[d] = v;
        s2 += v * v;
      }
      const inv = 1.0 / Math.sqrt(s2);
      for (let d = 0; d < NUM_PAIRS; d++) out[d] *= inv;
      return out;
    };

    const tmpC = new Float32Array(NUM_PAIRS);
    const tmpO = new Float32Array(NUM_PAIRS);
    for (let d = 0; d < NUM_PAIRS; d++) {
      tmpC[d] = Math.sqrt(Math.max(1e-8, dec2[d]));
      tmpO[d] = Math.sqrt(Math.max(1e-8, dg2[d] + dl2[d]));
    }
    this.rdmChain120 = normVec(tmpC);
    this.rdmOrth120 = normVec(tmpO);

    this.numRdmModels = 19 * 9;
    this.rdmModels = new Float32Array(this.numRdmModels * NUM_PAIRS);
    this.rdmLgaTable = new Float32Array(this.numRdmModels);
    this.rdmLgsTable = new Float32Array(this.numRdmModels);
    let mIdx = 0;
    const tmpM = new Float32Array(NUM_PAIRS);
    for (let a = 0; a < 19; a++) {
      const angDeg = a * 10.0;
      const cosA = Math.cos(angDeg * Math.PI / 180.0);
      for (let s = 0; s < 9; s++) {
        const sVal = 0.2 + s * 0.2;
        for (let d = 0; d < NUM_PAIRS; d++) {
          tmpM[d] = Math.sqrt(Math.max(1e-8, dg2[d] + sVal * sVal * dl2[d] + 2.0 * sVal * cosA * dotGl[d]));
        }
        const nv = normVec(tmpM);
        this.rdmModels.set(nv, mIdx * NUM_PAIRS);
        this.rdmLgaTable[mIdx] = angDeg;
        this.rdmLgsTable[mIdx] = sVal;
        mIdx++;
      }
    }
  }

  _buildStylePriors(st) {
    this.priorKick32.fill(0);
    this.priorBass32.fill(0);
    if (st === 'psytrance' || st === 'forest' || st === 'goa') {
      for (let g = 0; g < 4; g++) {
        this.priorKick32[g * 8] = 1.0;
        this.priorBass32[g * 8 + 2] = 0.95;
        this.priorBass32[g * 8 + 4] = 0.90;
        this.priorBass32[g * 8 + 6] = 1.00;
        if (st === 'goa') {
          this.priorBass32[g * 8 + 3] = 0.60;
          this.priorBass32[g * 8 + 7] = 0.70;
        }
      }
      if (st === 'forest') {
        this.priorBass32[15] = 0.65;
        this.priorBass32[29] = 0.75;
        this.priorBass32[31] = 0.80;
      }
    } else if (st === 'techno') {
      for (let g = 0; g < 4; g++) {
        this.priorKick32[g * 8] = 1.0;
        this.priorBass32[g * 8 + 2] = 0.75;
        this.priorBass32[g * 8 + 4] = 1.0;
        this.priorBass32[g * 8 + 6] = 0.75;
      }
      this.priorKick32[30] = 0.45;
    } else if (st === 'breakbeat') {
      this.priorKick32[0] = 1.0; this.priorKick32[13] = 0.9;
      this.priorKick32[18] = 0.85; this.priorKick32[30] = 0.65;
      this.priorBass32[3] = 0.95; this.priorBass32[10] = 0.85;
      this.priorBass32[21] = 1.0; this.priorBass32[27] = 0.9;
    } else if (st === 'idm') {
      this.priorKick32[0] = 1.0; this.priorKick32[11] = 0.85;
      this.priorKick32[22] = 0.9; this.priorKick32[25] = 0.75;
      this.priorBass32[2] = 0.85; this.priorBass32[5] = 0.9;
      this.priorBass32[15] = 1.0; this.priorBass32[19] = 0.85;
      this.priorBass32[29] = 0.95;
    } else {
      this.priorKick32[0] = 0.45;
      for (let g = 0; g < 4; g++) this.priorBass32[g * 8 + 4] = 0.35;
    }
  }

  _synthSimEeg() {
    const t = (this.simStep++) / this.eegFs;
    const drift = 0.08 * Math.sin(TWO_PI * 0.05 * t);
    const phiDl = TWO_PI * (2.05 * t + drift);
    const phiTh = TWO_PI * (5.35 * t + 0.12 * Math.sin(TWO_PI * 0.08 * t));

    const modeWave = Math.sin(TWO_PI * 0.35 * t);
    const betaRebound = 0.45 + 0.55 * Math.max(0, -Math.cos(0.5 * phiDl));
    const gammaGate = 1.0 - 0.50 * betaRebound;
    const fgEnv = Math.max(0, Math.cos(phiTh)) * (0.65 + 0.35 * Math.max(0, -modeWave)) * gammaGate;
    const sgEnv = Math.max(0, Math.sin(phiTh)) * (0.65 + 0.35 * Math.max(0, modeWave)) * gammaGate;

    const rot = Math.sin(TWO_PI * 0.11 * t);
    const ripBurst = Math.pow(Math.max(0, Math.sin(TWO_PI * 1.15 * t)), 14.0);
    const out = this.tmpSimOut;
    for (let c = 0; c < NUM_CH; c++) {
      const sx = COORDS_X16[c] * 0.08, sy = COORDS_Y16[c] * 0.08;
      const wf = sx * Math.cos(0.4 * t) + sy * Math.sin(0.4 * t);
      const spot = Math.exp(-0.5 * Math.pow((c - (7.5 + 5.5 * rot)) / 2.6, 2));
      out[c] =
        26.0 * Math.sin(phiDl + 0.35 * wf) +
        22.0 * Math.sin(phiTh + 0.45 * sy * Math.cos(TWO_PI * 0.07 * t)) +
        12.0 * betaRebound * Math.sin(TWO_PI * 10.6 * t - 0.55 * wf) +
        15.0 * betaRebound * Math.cos(TWO_PI * 20.0 * t - 0.65 * wf) +
        12.0 * fgEnv * Math.sin(TWO_PI * 74.0 * t + 0.70 * wf) +
        14.0 * sgEnv * Math.sin(TWO_PI * 40.0 * t + 0.50 * (sx * rot + sy)) +
        20.0 * ripBurst * spot * Math.sin(TWO_PI * 89.5 * t + 0.20 * sx);
    }
    return out;
  }

  _stepWMCore(x16) {
    // 1. Saturation guard, DC blocker, REF/GND asymmetry & 1-28 Hz TRF signal
    let meanAc = 0.0, sqSum = 0.0, nGood = 0.0, satCnt = 0;
    const xAc = this.tmpXAc;
    const goodCh = this.tmpGoodCh;
    const xTrf = this.tmpXTrf16;

    for (let c = 0; c < NUM_CH; c++) {
      const isSat = Math.abs(x16[c]) > 295000.0 ? 1.0 : 0.0;
      const g = 1.0 - isSat;
      this.satMask16[c] = isSat;
      satCnt += isSat;
      goodCh[c] = g;
      nGood += g;
      this.dcState[c] += (x16[c] - this.dcState[c]) * this.alphaDc * g;
      const ac = (x16[c] - this.dcState[c]) * g;
      xAc[c] = ac;
      meanAc += ac;
      sqSum += ac * ac;

      this.lp30State16[c] += (ac - this.lp30State16[c]) * this.alphaLp30;
      const lp = this.lp30State16[c];
      this.chTrfVar16[c] += (lp * lp + 1.0 - this.chTrfVar16[c]) * 0.01;
      xTrf[c] = Math.max(-4.0, Math.min(4.0, (lp / Math.sqrt(this.chTrfVar16[c] + 1.0)) * g));
    }
    nGood = Math.max(1.0, nGood);
    meanAc /= nGood;
    this.satCount = satCnt;
    this.rmsUv += (Math.sqrt(sqSum / nGood + 1e-6) - this.rmsUv) * 0.02;

    let refSq = 1e-6, gndSq = 1e-6;
    for (let i = 0; i < 4; i++) {
      const vr = xAc[REF_RING_IDX[i]], vg = xAc[GND_RING_IDX[i]];
      refSq += vr * vr; gndSq += vg * vg;
    }
    const rRef = Math.sqrt(refSq * 0.25), rGnd = Math.sqrt(gndSq * 0.25);
    const asymNow = Math.max(-1.0, Math.min(1.0, (rGnd - rRef) / (rGnd + rRef + 1e-3)));
    this.refGndAsym += (asymNow - this.refGndAsym) * 0.02;

    // Causal Lagged Autocorrelation -> Intrinsic Neural Timescale (INT_ms, Gao 2020)
    this.acPtr = (this.acPtr + 63) & 63;
    const acBase = this.acPtr * NUM_CH;
    for (let c = 0; c < NUM_CH; c++) this.acHist64x16[acBase + c] = xAc[c];
    this.acfVar0 += ((sqSum / nGood) - this.acfVar0) * this.alphaAcf;
    let intMsNow = 0.0;
    for (let k = 0; k < 6; k++) {
      const lPtr = ((this.acPtr + this.acfLags6[k]) & 63) * NUM_CH;
      let cov = 0.0;
      for (let c = 0; c < NUM_CH; c++) cov += this.acHist64x16[lPtr + c] * xAc[c];
      this.acfCov6[k] += ((cov / nGood) - this.acfCov6[k]) * this.alphaAcf;
      const rAcf = Math.max(0.0, Math.min(1.0, this.acfCov6[k] / (this.acfVar0 + 1e-4)));
      intMsNow += rAcf * this.acfDtW6[k];
    }
    this.intTauMs += (Math.max(5.0, Math.min(140.0, intMsNow)) - this.intTauMs) * 0.05;

    // 2. Kuramoto Delta & Theta Carriers
    let dlKRe = 0, dlKIm = 0, thKRe = 0, thKIm = 0, dlMag2Sum = 0, thMag2Sum = 0;
    for (let c = 0; c < NUM_CH; c++) {
      const xg = Math.tanh(xAc[c] * 0.015);
      const ndr = this.dlC * this.zDlRe[c] - this.dlS * this.zDlIm[c] + this.dlG * xg;
      const ndi = this.dlS * this.zDlRe[c] + this.dlC * this.zDlIm[c];
      this.zDlRe[c] = ndr; this.zDlIm[c] = ndi;
      const dm2 = ndr * ndr + ndi * ndi;
      dlMag2Sum += dm2;
      const invDl = 1.0 / Math.sqrt(dm2 + 1e-8);
      dlKRe += ndr * invDl; dlKIm += ndi * invDl;

      const ntr = this.thC * this.zThRe[c] - this.thS * this.zThIm[c] + this.thG * xg;
      const nti = this.thS * this.zThRe[c] + this.thC * this.zThIm[c];
      this.zThRe[c] = ntr; this.zThIm[c] = nti;
      const tm2 = ntr * ntr + nti * nti;
      thMag2Sum += tm2;
      const invTh = 1.0 / Math.sqrt(tm2 + 1e-8);
      thKRe += ntr * invTh; thKIm += nti * invTh;
    }
    dlKRe /= NUM_CH; dlKIm /= NUM_CH;
    thKRe /= NUM_CH; thKIm /= NUM_CH;

    const rDlNow = Math.min(1.0, Math.sqrt(dlKRe * dlKRe + dlKIm * dlKIm + 1e-8));
    const rThNow = Math.min(1.0, Math.sqrt(thKRe * thKRe + thKIm * thKIm + 1e-8));
    const pDlRe = dlKRe / (rDlNow + 1e-6), pDlIm = dlKIm / (rDlNow + 1e-6);
    const pThRe = thKRe / (rThNow + 1e-6), pThIm = thKIm / (rThNow + 1e-6);

    this.R_delta += (rDlNow - this.R_delta) * 0.05;
    this.R_theta += (rThNow - this.R_theta) * 0.05;
    const sigPresent = Math.tanh(this.rmsUv * 0.15);
    const rawGate = Math.min(1.0, Math.max(0.0, Math.sqrt(this.R_delta * this.R_theta + 1e-6) * 1.45 - 0.18)) * sigPresent;
    this.coherenceGate += (rawGate - this.coherenceGate) * 0.08;

    const eogAmp = Math.sqrt(dlMag2Sum / NUM_CH + 1e-8);
    this.eogBase += (eogAmp - this.eogBase) * this.alphaEogBase;
    const blinkNow = Math.min(1.0, Math.max(0.0, (eogAmp / (this.eogBase + 1e-4)) - 1.85) * (1.0 / (1.0 + Math.exp(-5.0 * (rDlNow - 0.70)))) * Math.tanh(this.rmsUv / 42.0));
    this.eogIndex += (blinkNow - this.eogIndex) * this.alphaEogIdx;

    const sinDDl = Math.max(-0.5, Math.min(0.5, pDlIm * this.prevPDlRe - pDlRe * this.prevPDlIm));
    const sinDTh = Math.max(-0.5, Math.min(0.5, pThIm * this.prevPThRe - pThRe * this.prevPThIm));
    this.prevPDlRe = pDlRe; this.prevPDlIm = pDlIm;
    this.prevPThRe = pThRe; this.prevPThIm = pThIm;

    const instFDl = Math.max(1.1, Math.min(3.2, sinDDl * (this.eegFs / TWO_PI)));
    const instFTh = Math.max(3.5, Math.min(8.8, sinDTh * (this.eegFs / TWO_PI)));
    this.dlFreqHz += (instFDl - this.dlFreqHz) * (0.015 * this.R_delta);
    this.thFreqHz += (instFTh - this.thFreqHz) * (0.020 * this.R_theta);

    const dlAng = this.dlPhase01 * TWO_PI;
    const dlErr = pDlIm * Math.cos(dlAng) - pDlRe * Math.sin(dlAng);
    this.dlPhase01 = (this.dlPhase01 + (this.dlFreqHz / this.eegFs) + 0.045 * this.R_delta * dlErr) % 1.0;
    if (this.dlPhase01 < 0) this.dlPhase01 += 1.0;

    const thAng = this.thPhase01 * TWO_PI;
    const thErr = pThIm * Math.cos(thAng) - pThRe * Math.sin(thAng);
    this.thPhase01 = (this.thPhase01 + (this.thFreqHz / this.eegFs) + 0.060 * this.R_theta * thErr) % 1.0;
    if (this.thPhase01 < 0) this.thPhase01 += 1.0;

    const dcPll = Math.cos(this.dlPhase01 * TWO_PI), dsPll = Math.sin(this.dlPhase01 * TWO_PI);
    const tcPll = Math.cos(this.thPhase01 * TWO_PI), tsPll = Math.sin(this.thPhase01 * TWO_PI);
    let sumWDel = 0, sumWTh = 0;
    for (let g = 0; g < G_SLOTS; g++) {
      this.wDelta[g] = Math.exp(3.5 * (dcPll * this.cosMu[g] + dsPll * this.sinMu[g]));
      sumWDel += this.wDelta[g];
    }
    for (let g = 0; g < G_SLOTS; g++) this.wDelta[g] /= sumWDel;
    for (let l = 0; l < L_SLOTS; l++) {
      this.wTheta[l] = Math.exp(4.0 * (tcPll * this.cosNu[l] + tsPll * this.sinNu[l]));
      sumWTh += this.wTheta[l];
    }
    for (let l = 0; l < L_SLOTS; l++) this.wTheta[l] /= sumWTh;

    // 3. 48 ENBW-Normalized Resonators x 16 Channels
    this.tmpPsd48.fill(0.0);
    for (let c = 0; c < NUM_CH; c++) {
      const xin = Math.tanh((xAc[c] - meanAc) * 0.015 * goodCh[c]);
      for (let f = 0; f < NUM_FREQS; f++) {
        const idx = f * NUM_CH + c;
        const nr = this.cRot[f] * this.zRe[idx] - this.sRot[f] * this.zIm[idx] + this.gIn[f] * xin;
        const ni = this.sRot[f] * this.zRe[idx] + this.cRot[f] * this.zIm[idx];
        this.zRe[idx] = nr; this.zIm[idx] = ni;
        const m2 = nr * nr + ni * ni;
        const psd = m2 / this.enbwGain48[f];
        this.tmpPsd48x16[idx] = psd;
        this.tmpPsd48[f] += psd;
        const inv = 1.0 / Math.sqrt(m2 + 1e-8);
        this.pRe[idx] = nr * inv;
        this.pIm[idx] = ni * inv;
      }
    }
    for (let f = 0; f < NUM_FREQS; f++) this.tmpPsd48[f] /= NUM_CH;

    for (let b = 0; b < NUM_BANDS; b++) {
      let bSum = 0.0;
      const fBase = b * BINS_PER_GROUP;
      for (let k = 0; k < BINS_PER_GROUP; k++) bSum += this.tmpPsd48[fBase + k];
      const denom = bSum + 8e-7;
      for (let k = 0; k < BINS_PER_GROUP; k++) {
        this.tmpSubW[fBase + k] = (this.tmpPsd48[fBase + k] + 1e-7) / denom;
      }
    }

    // 3b. Full-Rank 120-D Per-Dipole Log-PSD & Z-Scores (Alpha, Beta, SlowG, FastG)
    for (let c = 0; c < NUM_CH; c++) {
      let pAl = 0, pBe = 0, pSg = 0, pFg = 0;
      for (let f = 16; f < 19; f++) pAl += this.tmpPsd48x16[f * NUM_CH + c];
      for (let f = 19; f < 24; f++) pBe += this.tmpPsd48x16[f * NUM_CH + c];
      for (let f = 24; f < 32; f++) pSg += this.tmpPsd48x16[f * NUM_CH + c];
      for (let f = 32; f < 40; f++) pFg += this.tmpPsd48x16[f * NUM_CH + c];
      this.tmpLp4x16[c] = Math.log(pAl / 3.0 + 1e-7);
      this.tmpLp4x16[NUM_CH + c] = Math.log(pBe / 5.0 + 1e-7);
      this.tmpLp4x16[2 * NUM_CH + c] = Math.log(pSg / 8.0 + 1e-7);
      this.tmpLp4x16[3 * NUM_CH + c] = Math.log(pFg / 8.0 + 1e-7);
    }

    let gInSum = 0.0, clrSum = 0.0, prpSum = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      let m4 = 0.0;
      for (let k = 0; k < 4; k++) {
        const lp = 0.5 * (this.tmpLp4x16[k * NUM_CH + ci] + this.tmpLp4x16[k * NUM_CH + cj]);
        const idx = k * NUM_PAIRS + d;
        this.dipLogP4x120[idx] += (lp - this.dipLogP4x120[idx]) * this.alphaBandEnv;
        m4 += this.dipLogP4x120[idx];
      }
      m4 *= 0.25;
      let zAl = 0, zBe = 0, zSg = 0, zFg = 0;
      for (let k = 0; k < 4; k++) {
        const idx = k * NUM_PAIRS + d;
        const osc = this.dipLogP4x120[idx] - m4;
        const df = osc - this.dipOscMean4x120[idx];
        this.dipOscMean4x120[idx] += df * this.alphaBandBase;
        this.dipOscVar4x120[idx] += (df * df - this.dipOscVar4x120[idx]) * this.alphaBandBase;
        const z = Math.max(-3.5, Math.min(3.5, df / Math.sqrt(this.dipOscVar4x120[idx] + 0.05)));
        if (k === 0) zAl = z;
        else if (k === 1) zBe = z;
        else if (k === 2) zSg = z;
        else zFg = z;
      }
      const zGam = Math.max(zFg, zSg);
      const gNow = 1.0 / (1.0 + Math.exp(-1.2 * (zGam - 0.55 * zBe - 0.35 * zAl)));
      const cNow = Math.max(0.0, zBe - 0.45) * Math.max(0.0, 0.65 - zGam);
      const pNow = Math.tanh(0.9 * (zSg - zFg));
      this.gateIn120[d] += (gNow - this.gateIn120[d]) * 0.15;
      this.clearOut120[d] += (Math.min(1.0, cNow) - this.clearOut120[d]) * 0.15;
      this.prosp120[d] += (pNow - this.prosp120[d]) * this.alphaProsp;
      gInSum += this.gateIn120[d];
      clrSum += this.clearOut120[d];
      prpSum += this.prosp120[d];
    }
    this.wmGateIn = gInSum / NUM_PAIRS;
    this.wmClearOut = clrSum / NUM_PAIRS;
    this.prospMode = prpSum / NUM_PAIRS;

    // Passive 1/f slope & periodic bumps (for telemetry/region only)
    let pDl = 0, pTh = 0, pAl = 0, pBe = 0, pSg = 0, pFg = 0;
    for (let i = 0; i < 8; i++) {
      pDl += this.tmpPsd48[i]; pTh += this.tmpPsd48[8 + i];
      pSg += this.tmpPsd48[24 + i]; pFg += this.tmpPsd48[32 + i];
    }
    for (let i = 16; i < 19; i++) pAl += this.tmpPsd48[i];
    for (let i = 19; i < 24; i++) pBe += this.tmpPsd48[i];
    const bPsd6 = [pDl / 8, pTh / 8, pAl / 3, pBe / 5, pSg / 8, pFg / 8];
    let logMean6 = 0.0, slopeRaw = 0.0;
    for (let b = 0; b < 6; b++) {
      const lp = Math.log(bPsd6[b] + 1e-7);
      this.bandLogPEma6[b] += (lp - this.bandLogPEma6[b]) * this.alphaBandEnv;
      logMean6 += this.bandLogPEma6[b];
      slopeRaw += this.bandLogPEma6[b] * this.slopeW6[b];
    }
    logMean6 /= 6.0;
    this.aperiodicSlope += (Math.max(-1.0, Math.min(4.5, slopeRaw)) - this.aperiodicSlope) * this.alphaSlope;

    const bumpTh = Math.max(0.0, this.bandLogPEma6[1] - (logMean6 - this.aperiodicSlope * this.xF6[1]));
    const bumpAl = Math.max(0.0, this.bandLogPEma6[2] - (logMean6 - this.aperiodicSlope * this.xF6[2]));
    const bumpLoB = Math.max(0.0, Math.log(0.5 * (this.tmpPsd48[19] + this.tmpPsd48[20]) + 1e-7) - (logMean6 - this.aperiodicSlope * 0.5 * (this.xF24[19] + this.xF24[20])));
    const bumpHiB = Math.max(0.0, Math.log((this.tmpPsd48[21] + this.tmpPsd48[22] + this.tmpPsd48[23]) / 3.0 + 1e-7) - (logMean6 - this.aperiodicSlope * this.xF24[22]));
    const bumpGam = 0.5 * (Math.max(0.0, this.bandLogPEma6[4] - (logMean6 - this.aperiodicSlope * this.xF6[4])) + Math.max(0.0, this.bandLogPEma6[5] - (logMean6 - this.aperiodicSlope * this.xF6[5])));

    let natWSum = 0.0, natFSum = 0.0;
    for (let f = 0; f < 24; f++) {
      const bmp = Math.max(0.0, Math.log(this.tmpPsd48[f] + 1e-7) - (logMean6 - this.aperiodicSlope * this.xF24[f]));
      const w = Math.exp(Math.min(10.0, bmp * 3.5));
      natWSum += w;
      natFSum += w * this.freqs24[f];
    }
    this.natFreqHz += ((natFSum / (natWSum + 1e-6)) - this.natFreqHz) * 0.04;

    // 4. Energy-weighted 8-bin ciPLV (120 inter-electrode + 16 REF dipoles)
    for (let d = 0; d < NUM_PAIRS; d++) {
      const ci = this.pairI[d], cj = this.pairJ[d];
      for (let b = 0; b < NUM_BANDS; b++) {
        let sumRe = 0.0, sumIm = 0.0;
        const fBase = b * BINS_PER_GROUP;
        for (let k = 0; k < BINS_PER_GROUP; k++) {
          const f = fBase + k;
          const idxI = f * NUM_CH + ci, idxJ = f * NUM_CH + cj, pIdx = f * NUM_PAIRS + d;
          const instRe = this.pRe[idxI] * this.pRe[idxJ] + this.pIm[idxI] * this.pIm[idxJ];
          const instIm = this.pIm[idxI] * this.pRe[idxJ] - this.pRe[idxI] * this.pIm[idxJ];
          const aPsi = this.alphaPsi[f];
          this.psiRe[pIdx] += (instRe - this.psiRe[pIdx]) * aPsi;
          this.psiIm[pIdx] += (instIm - this.psiIm[pIdx]) * aPsi;
          const w = this.tmpSubW[f];
          sumRe += w * this.psiRe[pIdx];
          sumIm += w * this.psiIm[pIdx];
        }
        const reC = Math.max(-0.995, Math.min(0.995, sumRe));
        this.C_6x120[b * NUM_PAIRS + d] = Math.max(-1.0, Math.min(1.0, sumIm / Math.sqrt(1.0 - reC * reC + 0.16)));
        if (b === 5) this.tmpRipPlv120[d] = Math.min(1.0, Math.sqrt(sumRe * sumRe + sumIm * sumIm + 1e-8));
      }
    }

    for (let f = 0; f < NUM_FREQS; f++) {
      const fOff = f * NUM_CH;
      let pr = 0.0, pi = 0.0;
      for (let i = 0; i < 4; i++) {
        const rc = REF_RING_IDX[i];
        pr += this.pRe[fOff + rc]; pi += this.pIm[fOff + rc];
      }
      const invPr = 1.0 / Math.sqrt(pr * pr + pi * pi + 1e-8);
      pr *= invPr; pi *= invPr;
      const aPsi = this.alphaPsi[f];
      for (let c = 0; c < NUM_CH; c++) {
        const idx = fOff + c;
        const ire = this.pRe[idx] * pr + this.pIm[idx] * pi;
        const iim = this.pIm[idx] * pr - this.pRe[idx] * pi;
        this.psiRefRe[idx] += (ire - this.psiRefRe[idx]) * aPsi;
        this.psiRefIm[idx] += (iim - this.psiRefIm[idx]) * aPsi;
      }
    }
    for (let b = 0; b < NUM_BANDS; b++) {
      const fBase = b * BINS_PER_GROUP;
      for (let c = 0; c < NUM_CH; c++) {
        let sr = 0.0, si = 0.0;
        for (let k = 0; k < BINS_PER_GROUP; k++) {
          const f = fBase + k, w = this.tmpSubW[f];
          sr += w * this.psiRefRe[f * NUM_CH + c];
          si += w * this.psiRefIm[f * NUM_CH + c];
        }
        const reC = Math.max(-0.995, Math.min(0.995, sr));
        this.C_ref_6x16[b * NUM_CH + c] = Math.max(-1.0, Math.min(1.0, si / Math.sqrt(1.0 - reC * reC + 0.16)));
      }
    }

    // 136-dipole 26-mm Traveling Waves (Alpha/Beta vs FastG)
    let wbx = 0, wby = 0, wgx = 0, wgy = 0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const cb = this.C_6x120[2 * NUM_PAIRS + d], cg = this.C_6x120[4 * NUM_PAIRS + d];
      wbx += cb * this.ux136[d]; wby += cb * this.uy136[d];
      wgx += cg * this.ux136[d]; wgy += cg * this.uy136[d];
    }
    for (let c = 0; c < NUM_CH; c++) {
      const cb = this.C_ref_6x16[2 * NUM_CH + c], cg = this.C_ref_6x16[4 * NUM_CH + c];
      wbx += cb * this.ux136[NUM_PAIRS + c]; wby += cb * this.uy136[NUM_PAIRS + c];
      wgx += cg * this.ux136[NUM_PAIRS + c]; wgy += cg * this.uy136[NUM_PAIRS + c];
    }
    const invWb = 1.0 / Math.sqrt(wbx * wbx + wby * wby + 1e-8);
    const invWg = 1.0 / Math.sqrt(wgx * wgx + wgy * wgy + 1e-8);
    this.waveBetaX += (wbx - this.waveBetaX) * 0.15;
    this.waveBetaY += (wby - this.waveBetaY) * 0.15;
    this.waveFastGX += (wgx - this.waveFastGX) * 0.15;
    this.waveFastGY += (wgy - this.waveFastGY) * 0.15;
    const cosBG = Math.max(-1.0, Math.min(1.0, (wbx * invWb) * (wgx * invWg) + (wby * invWb) * (wgy * invWg)));
    this.waveRelCosBG += (cosBG - this.waveRelCosBG) * 0.08;

    // 5. Full-Rank 120-D Per-Dipole Working Memory Update
    let betaNormSq = 1e-6, fastGNormSq = 1e-6;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const vb = this.C_6x120[2 * NUM_PAIRS + d], vfg = this.C_6x120[4 * NUM_PAIRS + d];
      betaNormSq += vb * vb; fastGNormSq += vfg * vfg;
    }
    const invBeta = 1.0 / Math.sqrt(betaNormSq), invFastG = 1.0 / Math.sqrt(fastGNormSq);
    const sqrtPairs = Math.sqrt(NUM_PAIRS);

    for (let g = 0; g < G_SLOTS; g++) {
      const wg = this.wDelta[g];
      for (let l = 0; l < L_SLOTS; l++) {
        const wgl = wg * this.wTheta[l];
        const wordBase = (g * L_SLOTS + l) * NUM_PAIRS;
        for (let d = 0; d < NUM_PAIRS; d++) {
          const clrRate = Math.min(0.06, this.etaClear * 0.45 * this.clearOut120[d]);
          this.M_word[wordBase + d] *= (1.0 - clrRate);
          if (wgl < 1e-4) continue;

          const pb = this.C_6x120[2 * NUM_PAIRS + d] * invBeta;
          this.pBeta[d] = pb;
          const errD = Math.min(1.6, Math.max(0.2, Math.abs(this.C_6x120[4 * NUM_PAIRS + d] * invFastG - pb) * sqrtPairs));
          const w2d = wgl * this.etaWrite * errD * (0.15 + 0.85 * this.gateIn120[d]);

          for (let b = 0; b < NUM_BANDS; b++) {
            const mIdx = ((b * G_SLOTS + g) * L_SLOTS + l) * NUM_PAIRS + d;
            this.M_bar[mIdx] += w2d * (this.C_6x120[b * NUM_PAIRS + d] - this.M_bar[mIdx]);
          }
          const pNow = 0.5 * (1.0 + this.prosp120[d]);
          const vGamD = (1.0 - pNow) * this.C_6x120[4 * NUM_PAIRS + d] + pNow * this.C_6x120[3 * NUM_PAIRS + d];
          this.M_word[wordBase + d] += w2d * (vGamD - this.M_word[wordBase + d]);
        }
      }
    }

    // Update sState_120 in 120-D using joint (g, l) topological neighbors
    let sNormSq = 1e-6;
    for (let d = 0; d < NUM_PAIRS; d++) {
      let zp = 0.0, zf = 0.0;
      for (let g = 0; g < G_SLOTS; g++) {
        const wg = this.wDelta[g];
        zp += wg * 0.5 * (this.M_word[(g * L_SLOTS + 0) * NUM_PAIRS + d] + this.M_word[(g * L_SLOTS + 1) * NUM_PAIRS + d]);
        zf += wg * 0.5 * (this.M_word[(g * L_SLOTS + 6) * NUM_PAIRS + d] + this.M_word[(g * L_SLOTS + 7) * NUM_PAIRS + d]);
      }
      const sn = this.sState[d] + 0.22 * (zf - zp) + 0.08 * (this.pBeta[d] - this.sState[d]);
      this.sState[d] = sn;
      sNormSq += sn * sn;
    }
    const invS = 1.0 / Math.sqrt(sNormSq);
    for (let d = 0; d < NUM_PAIRS; d++) {
      this.sState[d] *= invS;
      this.audS[d] += (this.sState[d] - this.audS[d]) * 0.12;
      this.audGate120[d] += (this.gateIn120[d] - this.audGate120[d]) * 0.12;
      this.audClear120[d] += (this.clearOut120[d] - this.audClear120[d]) * 0.12;
      this.audProsp120[d] += (this.prosp120[d] - this.audProsp120[d]) * 0.12;
    }

    // 6. Anti-EMG 89.5 Hz Co-Rippling (per-dipole 120-D binding)
    let coripSum = 0.0;
    for (let c = 0; c < NUM_CH; c++) {
      let eRip = 0.0, eFlo = 0.0;
      for (let f = 41; f <= 46; f++) eRip += this.tmpPsd48x16[f * NUM_CH + c] * this.enbwGain48[f];
      for (let f = 32; f <= 34; f++) eFlo += this.tmpPsd48x16[f * NUM_CH + c] * this.enbwGain48[f];
      const eFhi = this.tmpPsd48x16[47 * NUM_CH + c] * this.enbwGain48[47];
      const lRip = Math.log(eRip / 6.0 + 1e-7);
      const lFlk = Math.log(Math.max(eFlo / 3.0, eFhi) + 1e-7);

      const dRip = lRip - this.ripLogMean16[c];
      this.ripLogMean16[c] += dRip * this.alphaBurst;
      this.ripLogVar16[c] += (dRip * dRip - this.ripLogVar16[c]) * this.alphaBurst;
      const zRip = Math.max(-3.5, Math.min(5.0, dRip / Math.sqrt(this.ripLogVar16[c] + 0.05)));

      const dFlk = lFlk - this.flankLogMean16[c];
      this.flankLogMean16[c] += dFlk * this.alphaBurst;
      this.flankLogVar16[c] += (dFlk * dFlk - this.flankLogVar16[c]) * this.alphaBurst;
      const zFlk = Math.max(-3.5, Math.min(5.0, dFlk / Math.sqrt(this.flankLogVar16[c] + 0.05)));

      const sRip = Math.max(0.0, zRip - 0.85 * Math.max(0.0, zFlk)) * goodCh[c];
      const aNow = (1.0 / (1.0 + Math.exp(-2.2 * (sRip - 1.6)))) * goodCh[c];
      this.coripCh16[c] += (aNow - this.coripCh16[c]) * this.alphaCorip;
      coripSum += this.coripCh16[c];
    }
    this.coripFrac = coripSum / nGood;
    const coripBoost = 1.0 + 2.0 * this.coripFrac;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const coPair = this.coripCh16[this.pairI[d]] * this.coripCh16[this.pairJ[d]];
      this.burstZ[d] = Math.min(3.0, Math.max(0.0, 3.0 * coPair * this.tmpRipPlv120[d] * coripBoost));
      this.audBurst[d] += (this.burstZ[d] - this.audBurst[d]) * 0.16;
    }

    // 7. Passive Diagnostics: 16-ch Multivariate TRF (OUR Audio & OUR Visuals) + Toroidal RDM + Region
    this.trfPtr = (this.trfPtr + 255) & 255;
    const tBase = this.trfPtr * NUM_CH;
    for (let c = 0; c < NUM_CH; c++) this.trfHist256x16[tBase + c] = xTrf[c];
    this.audTagHist256[this.trfPtr] = this.audioOnsetFlux;
    this.visTagHist256[this.trfPtr] = this.visOnsetFlux;
    this.audTagVar += (this.audioOnsetFlux * this.audioOnsetFlux - this.audTagVar) * this.alphaTrf;
    this.visTagVar += (this.visOnsetFlux * this.visOnsetFlux - this.visTagVar) * this.alphaTrf;

    const midPtr = (this.trfPtr + 128) & 255;
    const midBase = midPtr * NUM_CH;
    let paMax = 0, paNegM = 0, pvMax = 0, pvNegM = 0;
    const paPos12 = new Float32Array(12), paNeg12 = new Float32Array(12);
    const pvPos12 = new Float32Array(12), pvNeg12 = new Float32Array(12);

    for (let k = 0; k < 12; k++) {
      const lag = this.trackK12[k];
      const posIdx = (midPtr + lag) & 255;
      const negIdx = (midPtr + 256 - lag) & 255;
      const aPos = this.audTagHist256[posIdx], aNeg = this.audTagHist256[negIdx];
      const vPos = this.visTagHist256[posIdx], vNeg = this.visTagHist256[negIdx];
      let saP = 0, saN = 0, svP = 0, svN = 0;
      const kOff = k * NUM_CH;
      for (let c = 0; c < NUM_CH; c++) {
        const ym = this.trfHist256x16[midBase + c];
        this.audTrfPos12x16[kOff + c] += (aPos * ym - this.audTrfPos12x16[kOff + c]) * this.alphaTrf;
        this.audTrfNeg12x16[kOff + c] += (aNeg * ym - this.audTrfNeg12x16[kOff + c]) * this.alphaTrf;
        this.visTrfPos12x16[kOff + c] += (vPos * ym - this.visTrfPos12x16[kOff + c]) * this.alphaTrf;
        this.visTrfNeg12x16[kOff + c] += (vNeg * ym - this.visTrfNeg12x16[kOff + c]) * this.alphaTrf;
        saP += this.audTrfPos12x16[kOff + c] ** 2; saN += this.audTrfNeg12x16[kOff + c] ** 2;
        svP += this.visTrfPos12x16[kOff + c] ** 2; svN += this.visTrfNeg12x16[kOff + c] ** 2;
      }
      paPos12[k] = saP / NUM_CH; paNeg12[k] = saN / NUM_CH;
      pvPos12[k] = svP / NUM_CH; pvNeg12[k] = svN / NUM_CH;
      if (paPos12[k] > paMax) paMax = paPos12[k];
      if (pvPos12[k] > pvMax) pvMax = pvPos12[k];
      paNegM += paNeg12[k]; pvNegM += pvNeg12[k];
    }
    paNegM /= 12.0; pvNegM /= 12.0;
    let paNegV = 1e-10, pvNegV = 1e-10, aLagW = 0, aLagS = 0, vLagW = 0, vLagS = 0;
    for (let k = 0; k < 12; k++) {
      paNegV += (paNeg12[k] - paNegM) ** 2;
      pvNegV += (pvNeg12[k] - pvNegM) ** 2;
      const wa = Math.exp(Math.min(10.0, (paPos12[k] / (paNegM + 1e-6)) * 1.8));
      const wv = Math.exp(Math.min(10.0, (pvPos12[k] / (pvNegM + 1e-6)) * 1.8));
      aLagW += wa; aLagS += wa * this.trackLagsMs12[k];
      vLagW += wv; vLagS += wv * this.trackLagsMs12[k];
    }
    const audZ = Math.max(-2.0, Math.min(12.0, (paMax - paNegM) / (Math.sqrt(paNegV / 12.0) + paNegM * 0.25 + 1e-6)));
    const visZ = Math.max(-2.0, Math.min(12.0, (pvMax - pvNegM) / (Math.sqrt(pvNegV / 12.0) + pvNegM * 0.25 + 1e-6)));
    const hasAud = 1.0 / (1.0 + Math.exp(-40.0 * (Math.sqrt(this.audTagVar + 1e-8) - 0.02)));
    const hasVis = (this.visActive ? 1.0 : 0.0) / (1.0 + Math.exp(-40.0 * (Math.sqrt(this.visTagVar + 1e-8) - 0.01)));
    this.audTrackZ += (audZ * hasAud - this.audTrackZ) * 0.06;
    this.visTrackZ += (visZ * hasVis - this.visTrackZ) * 0.06;
    this.audLagMs += ((aLagS / (aLagW + 1e-6)) - this.audLagMs) * 0.06;
    this.visLagMs += ((vLagS / (vLagW + 1e-6)) - this.visLagMs) * 0.06;
    this.probListening += ((1.0 / (1.0 + Math.exp(-1.25 * (this.audTrackZ - 1.35)))) * hasAud - this.probListening) * 0.06;
    this.probWatching += ((1.0 / (1.0 + Math.exp(-1.25 * (this.visTrackZ - 1.35)))) * hasVis - this.probWatching) * 0.06;

    // Stimulus-Relative 6-Region Classifier
    const fInt = (this.intTauMs - 45.0) / 30.0;
    const fSlope = this.aperiodicSlope - 1.0;
    const nf = this.natFreqHz;
    const audEv = this.probListening * Math.min(2.0, Math.max(0.0, this.audTrackZ / 3.0));
    const visEv = this.probWatching * Math.min(2.0, Math.max(0.0, this.visTrackZ / 3.0));
    const vEarly = visEv * Math.exp(-0.5 * Math.pow((this.visLagMs - 85.0) / 30.0, 2));
    const vMid   = visEv * Math.exp(-0.5 * Math.pow((this.visLagMs - 140.0) / 35.0, 2));
    const vLate  = visEv * Math.exp(-0.5 * Math.pow((this.visLagMs - 190.0) / 40.0, 2));
    const aMid   = audEv * Math.exp(-0.5 * Math.pow((this.audLagMs - 115.0) / 35.0, 2));
    const aLate  = audEv * Math.exp(-0.5 * Math.pow((this.audLagMs - 180.0) / 40.0, 2));

    const sc = [
      2.1 * bumpAl - 1.4 * fInt - 2.4 * this.eogIndex - 0.7 * bumpHiB - 0.6 * fSlope + 0.4 * bumpGam - 0.45 * Math.abs(nf - 10.0) / 4.0 + 2.8 * vEarly - 0.6 * aMid,
      1.4 * bumpAl + 1.3 * bumpLoB - 0.4 * Math.abs(fInt) - 1.9 * this.eogIndex - 0.40 * Math.abs(nf - 12.5) / 5.0 + 2.2 * vMid + 0.6 * aMid,
      1.6 * bumpLoB + 1.6 * bumpHiB - 1.5 * this.eogIndex - 0.4 * Math.abs(fInt) - 0.40 * Math.abs(nf - 18.0) / 6.0 + 1.4 * aMid,
      1.7 * bumpTh + 0.5 * fInt - 0.5 * Math.abs(this.eogIndex - 0.22) - 0.7 * bumpAl - 0.35 * Math.abs(nf - 6.5) / 4.0 + 2.4 * aMid + 0.6 * vLate,
      1.9 * bumpHiB + 0.9 * fInt + 0.6 * fSlope + 0.5 * this.eogIndex - 1.0 * bumpAl - 0.40 * Math.abs(nf - 22.0) / 6.0 + 1.5 * aLate + 1.2 * vLate,
      2.6 * this.eogIndex + 1.5 * fInt + 1.1 * bumpTh + 0.8 * fSlope - 1.3 * bumpAl - 0.8 * bumpHiB + 1.2 * aLate + 1.2 * vLate
    ];
    let scSum = 0.0, bestP = -1.0, bestI = 3;
    for (let r = 0; r < 6; r++) { sc[r] = Math.exp(Math.max(-10, Math.min(10, sc[r]))); scSum += sc[r]; }
    for (let r = 0; r < 6; r++) {
      this.regionProbs6[r] += ((sc[r] / scSum) - this.regionProbs6[r]) * this.alphaRegion;
      if (this.regionProbs6[r] > bestP) { bestP = this.regionProbs6[r]; bestI = r; }
    }
    this.regionPredIdx = bestI;

    // Online Toroidal 16x16 Mahalanobis RDM & 171-model fit (runs every 4th EEG sample)
    if ((this.tickCounter & 3) === 0) {
      for (let d = 0; d < NUM_PAIRS; d++) {
        let m = 0.0;
        for (let s = 0; s < 32; s++) m += this.M_word[s * NUM_PAIRS + d];
        m /= 32.0;
        let v = 0.0;
        for (let s = 0; s < 32; s++) { const df = this.M_word[s * NUM_PAIRS + d] - m; v += df * df; }
        this.dipVar120[d] += ((v / 32.0 + 0.01) - this.dipVar120[d]) * 0.05;
        const invW = 1.0 / Math.sqrt(this.dipVar120[d] + 0.015);
        for (let q = 0; q < 16; q++) {
          const s0 = (q * 2) * NUM_PAIRS + d, s1 = (q * 2 + 1) * NUM_PAIRS + d;
          this.tmpM16w[q * NUM_PAIRS + d] = 0.5 * (this.M_word[s0] + this.M_word[s1]) * invW;
        }
      }
      let rdmMean = 0.0;
      for (let pIdx = 0; pIdx < NUM_PAIRS; pIdx++) {
        const qi = this.pairI[pIdx] * NUM_PAIRS, qj = this.pairJ[pIdx] * NUM_PAIRS;
        let d2 = 1e-6;
        for (let d = 0; d < NUM_PAIRS; d++) {
          const df = this.tmpM16w[qi + d] - this.tmpM16w[qj + d];
          d2 += df * df;
        }
        const dist = Math.sqrt(d2);
        this.tmpRdmVec120[pIdx] = dist;
        rdmMean += dist;
      }
      rdmMean /= NUM_PAIRS;
      let rdmNorm2 = 1e-6;
      for (let pIdx = 0; pIdx < NUM_PAIRS; pIdx++) {
        const c = this.tmpRdmVec120[pIdx] - rdmMean;
        this.tmpRdmVec120[pIdx] = c;
        rdmNorm2 += c * c;
      }
      const invRdm = 1.0 / Math.sqrt(rdmNorm2);
      let rOrth = 0.0, rChn = 0.0;
      for (let pIdx = 0; pIdx < NUM_PAIRS; pIdx++) {
        const u = this.tmpRdmVec120[pIdx] * invRdm;
        this.tmpRdmVec120[pIdx] = u;
        rOrth += u * this.rdmOrth120[pIdx];
        rChn += u * this.rdmChain120[pIdx];
      }
      this.wmHrs += ((rOrth - rChn) - this.wmHrs) * 0.12;

      let bestR = 0.0, wSumM = 0.0, lgaS = 0.0, lgsS = 0.0;
      for (let m = 0; m < this.numRdmModels; m++) {
        const mOff = m * NUM_PAIRS;
        let corr = 0.0;
        for (let pIdx = 0; pIdx < NUM_PAIRS; pIdx++) corr += this.rdmModels[mOff + pIdx] * this.tmpRdmVec120[pIdx];
        if (corr > bestR) bestR = corr;
        const wm = Math.exp(Math.max(-15.0, Math.min(15.0, corr * 12.0)));
        wSumM += wm;
        lgaS += wm * this.rdmLgaTable[m];
        lgsS += wm * this.rdmLgsTable[m];
      }
      this.rdmFitR += (Math.min(1.0, Math.max(0.0, bestR)) - this.rdmFitR) * 0.12;
      this.wmLgaDeg += ((lgaS / (wSumM + 1e-8)) - this.wmLgaDeg) * 0.12;
      this.wmLgs += ((lgsS / (wSumM + 1e-8)) - this.wmLgs) * 0.12;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const outL = out[0];
    const outR = out[1];
    const N = outL.length;

    const maxPull = this.eegFs > 350 ? 2 : 1;
    let pulled = 0;
    while (pulled < maxPull && this.qHead < this.eegQueue.length) {
      this._stepWMCore(this.eegQueue[this.qHead++]);
      pulled++;
    }
    if (pulled === 0 && this.useSim) {
      this.simAccum = (this.simAccum || 0) + (this.eegFs * N) / this.fs;
      while (this.simAccum >= 1.0) {
        this.simAccum -= 1.0;
        this._stepWMCore(this._synthSimEeg());
      }
    }

    // Independent Delta & Theta Clocks (NO 4:1 lock!)
    const clampDl = Math.max(1.15, Math.min(3.10, this.dlFreqHz));
    const clampTh = Math.max(3.50, Math.min(8.80, this.thFreqHz));
    this.smoothDlHz += (clampDl - this.smoothDlHz) * (0.005 * this.R_delta);
    this.smoothThHz += (clampTh - this.smoothThHz) * (0.008 * this.R_theta);

    const curDl01 = this.audBarPhase4 % 1.0;
    const errDl = ((this.dlPhase01 - curDl01 + 1.5) % 1.0) - 0.5;
    const errTh = ((this.thPhase01 - this.audThPhase + 1.5) % 1.0) - 0.5;
    const baseDlStep = this.smoothDlHz / this.fs;
    const baseThStep = this.smoothThHz / this.fs;
    const effDlStep = Math.max(baseDlStep * 0.85, Math.min(baseDlStep * 1.18, baseDlStep * (1.0 + 0.08 * this.R_delta * errDl)));
    const effThStep = Math.max(baseThStep * 0.85, Math.min(baseThStep * 1.18, baseThStep * (1.0 + 0.10 * this.R_theta * errTh)));

    const gate = Math.max(this.minGate, this.coherenceGate);
    const barP = this.audBarPhase4;
    const gIdx = Math.min(3, Math.floor(barP));
    const lIdx = Math.min(7, Math.floor(this.audThPhase * 8.0));
    const step32 = gIdx * 8 + lIdx;
    const prevDlStep32 = ((gIdx + 3) % 4) * 8 + lIdx;

    let bkRaw = 0, bbRaw = 0;
    for (let d = 0; d < 24; d++) {
      bkRaw += 0.55 * Math.abs(this.M_bar[step32 * NUM_PAIRS + d]) + 0.45 * Math.abs(this.M_bar[(32 + step32) * NUM_PAIRS + d]);
    }
    bkRaw /= 24.0;
    for (let d = 0; d < 48; d++) {
      bbRaw += 0.45 * Math.abs(this.M_bar[(32 + step32) * NUM_PAIRS + d]) +
               0.30 * Math.abs(this.M_bar[(64 + step32) * NUM_PAIRS + d]) +
               0.25 * Math.abs(this.M_bar[(96 + step32) * NUM_PAIRS + d]);
    }
    bbRaw /= 48.0;

    const effKick = this.styleAssist * this.priorKick32[gIdx * 8] + (1.0 - this.styleAssist) * Math.min(1.35, Math.max(0.0, bkRaw * 3.5));
    const effBass = this.styleAssist * this.priorBass32[step32] + (1.0 - this.styleAssist) * Math.min(1.35, Math.max(0.0, bbRaw * 4.0));
    this.smoothKMain += (Math.max(0.35, Math.min(1.25, effKick)) - this.smoothKMain) * 0.12;
    this.smoothBVel += (Math.max(0.25, Math.min(1.25, effBass)) - this.smoothBVel) * 0.14;

    let wSum = 0, fTarget = 0;
    for (let d = 0; d < 10; d++) {
      const w = Math.exp(Math.abs(this.pBeta[d]) * 6.0);
      wSum += w;
      fTarget += w * this.freqs120[d];
    }
    this.fRootSmooth += (Math.max(48, Math.min(68, fTarget / wSum)) - this.fRootSmooth) * 0.015;
    const dlPeriod = 1.0 / Math.max(1.15, Math.min(3.10, this.smoothDlHz));
    const thPeriod = 1.0 / Math.max(3.50, Math.min(8.80, this.smoothThHz));

    let bestInt = 0, bestScore = -1;
    for (let k = 0; k < 6; k++) {
      let sc = 0;
      for (let j = 0; j < 6; j++) {
        sc += 0.65 * Math.abs(this.M_bar[(64 + step32) * NUM_PAIRS + k * 6 + j]) +
              0.35 * Math.abs(this.M_bar[(64 + prevDlStep32) * NUM_PAIRS + k * 6 + j]);
      }
      if (k === 0) sc += 3.2 * this.styleAssist;
      if (sc > bestScore) { bestScore = sc; bestInt = k; }
    }
    const targetMult = this.audThPhase > 0.55 ? this.bassIntervals[bestInt] : 1.0;
    this.smoothBMult += (targetMult - this.smoothBMult) * 0.10;

    // 1. Exact Joint 2D Toroidal Phase Kernels: W_32(g, l) = w_4(g) * w_8(l)
    const barMid01 = ((this.audBarPhase4 + effDlStep * (N * 0.5)) % 4.0) * 0.25;
    const thMid01 = (this.audThPhase + effThStep * (N * 0.5)) % 1.0;
    let sw4 = 0.0, sw8 = 0.0;
    for (let g = 0; g < G_SLOTS; g++) {
      const dg = ((barMid01 - (g + 0.5) / G_SLOTS + 1.5) % 1.0) - 0.5;
      this.tmpSlotW4[g] = Math.exp(-26.0 * dg * dg);
      sw4 += this.tmpSlotW4[g];
    }
    for (let g = 0; g < G_SLOTS; g++) this.tmpSlotW4[g] /= sw4;
    for (let l = 0; l < L_SLOTS; l++) {
      const dl = ((thMid01 - (l + 0.5) / L_SLOTS + 1.5) % 1.0) - 0.5;
      this.tmpSlotW8[l] = Math.exp(-42.0 * dl * dl);
      sw8 += this.tmpSlotW8[l];
    }
    for (let l = 0; l < L_SLOTS; l++) this.tmpSlotW8[l] /= sw8;

    for (let g = 0; g < G_SLOTS; g++) {
      const wg = this.tmpSlotW4[g];
      for (let l = 0; l < L_SLOTS; l++) {
        this.tmpW32[g * L_SLOTS + l] = wg * this.tmpSlotW8[l];
      }
    }

    // 2. Read Joint 2D Toroidal Concept z_now(g, l) AND its 4 Topological Neighbors:
    // z_th_prev(g, l-1), z_th_next(g, l+1), z_dl_prev(g-1, l)
    for (let d = 0; d < NUM_PAIRS; d++) {
      let zNow = 0.0, zThP = 0.0, zThN = 0.0, zDlP = 0.0;
      for (let s = 0; s < 32; s++) {
        const w = this.tmpW32[s];
        if (w < 1e-4) continue;
        zNow += w * this.M_word[s * NUM_PAIRS + d];
        zThP += w * this.M_word[this.idxThPrev32[s] * NUM_PAIRS + d];
        zThN += w * this.M_word[this.idxThNext32[s] * NUM_PAIRS + d];
        zDlP += w * this.M_word[this.idxDlPrev32[s] * NUM_PAIRS + d];
      }
      this.tmpZNow120[d] = zNow;
      this.tmpZThPrev120[d] = zThP;
      this.tmpZThNext120[d] = zThN;
      this.tmpZDlPrev120[d] = zDlP;
      this.tmpVThFlow120[d] = zThN - zThP;
      this.tmpVDlFlow120[d] = zNow - zDlP;

      for (let b = 0; b < NUM_BANDS; b++) {
        let bNow = 0.0, bDlP = 0.0;
        const bOff = b * 32;
        for (let s = 0; s < 32; s++) {
          const w = this.tmpW32[s];
          if (w < 1e-4) continue;
          bNow += w * this.M_bar[(bOff + s) * NUM_PAIRS + d];
          bDlP += w * this.M_bar[(bOff + this.idxDlPrev32[s]) * NUM_PAIRS + d];
        }
        this.audW_6x120[b * NUM_PAIRS + d] = bNow;
        this.audWDlPrev_6x120[b * NUM_PAIRS + d] = bDlP;
      }

      const sgNow = this.audW_6x120[3 * NUM_PAIRS + d], fgNow = this.audW_6x120[4 * NUM_PAIRS + d];
      const sgDlP = this.audWDlPrev_6x120[3 * NUM_PAIRS + d], fgDlP = this.audWDlPrev_6x120[4 * NUM_PAIRS + d];
      this.tmpGamma120[d] = 0.50 * (fgNow + sgNow) + 0.35 * (fgDlP + sgDlP);
      this.tmpCrossDlLock120[d] = Math.max(-1.0, Math.min(1.0, sgNow * sgDlP + fgNow * fgDlP));
    }

    // 3. Direct 6x120-D Harmonic Lattice & Cross-Time Dynamical Concept Linking (ZERO Echo Buffer!)
    const W = this.audW_6x120;
    const raw120 = this.tmpRaw120;
    raw120.fill(0.0);
    let rawMean = 1e-4;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const zNow = this.tmpZNow120[d], zThP = this.tmpZThPrev120[d], zThN = this.tmpZThNext120[d], zDlP = this.tmpZDlPrev120[d];
      const pProsp = 0.5 * (1.0 + this.audProsp120[d]);
      const zSyllBridge = (1.0 - pProsp) * zThP + pProsp * zThN;

      const gUp10 = d >= 10 ? this.tmpGamma120[d - 10] : 0.0;
      const gDn10 = d < (NUM_PAIRS - 10) ? this.tmpGamma120[d + 10] : 0.0;
      const gUp17 = d >= 17 ? this.tmpGamma120[d - 17] : 0.0;
      const gDn17 = d < (NUM_PAIRS - 17) ? this.tmpGamma120[d + 17] : 0.0;
      const wAb = W[2 * NUM_PAIRS + d], wRip = W[5 * NUM_PAIRS + d];
      const crossDl = Math.max(0.0, this.tmpCrossDlLock120[d]);
      const crossTh = Math.max(0.0, zNow * zThP);

      const meaning = Math.abs(wAb) * (0.45 * Math.abs(gUp10 + gDn10) + 0.35 * Math.abs(gUp17 + gDn17)) + crossDl * 0.85 + crossTh * 0.65;
      this.tmpMeaning120[d] = meaning;

      if (this.mode === 'psytrance' && d < 26) continue;
      const r = (
        Math.abs(zNow) * 0.45 + Math.abs(zSyllBridge) * 0.30 + Math.abs(zDlP) * 0.25 +
        meaning * 0.55 + (this.audBurst[d] + Math.abs(wRip)) * 0.40
      ) * (0.30 + 0.70 * this.audGate120[d]) * (1.0 - 0.40 * this.audClear120[d]);
      raw120[d] = r;
      rawMean += r;
    }
    rawMean /= (this.mode === 'psytrance' ? (NUM_PAIRS - 26) : NUM_PAIRS);

    const activeOsc = [];
    let envNormSq = 0.55, visFluxAcc = 0.0;
    for (let d = 0; d < NUM_PAIRS; d++) {
      const sp = Math.min(5.0, Math.pow(Math.max(0.0, raw120[d] / rawMean - 1.22), 2.4));
      const prevEnv = this.oscEnv[d];
      const sustainAlpha = Math.max(0.08, Math.min(0.24, 0.22 - 0.12 * Math.max(0.0, this.tmpCrossDlLock120[d])));
      this.oscEnv[d] += (sp - prevEnv) * sustainAlpha;
      visFluxAcc += Math.abs(this.oscEnv[d] - prevEnv);
      envNormSq += this.oscEnv[d] * this.oscEnv[d];
      if (this.oscEnv[d] > 0.015) {
        const wTh = W[NUM_PAIRS + d], wSg = W[3 * NUM_PAIRS + d], wRip = W[5 * NUM_PAIRS + d];
        const vTh = this.tmpVThFlow120[d], vDl = this.tmpVDlFlow120[d];
        const zNow = this.tmpZNow120[d], zDlP = this.tmpZDlPrev120[d];
        const pProsp = 0.5 * (1.0 + this.audProsp120[d]);
        const zBridge = (1.0 - pProsp) * this.tmpZThPrev120[d] + pProsp * this.tmpZThNext120[d];

        const glide = Math.max(-0.07, Math.min(0.07, (vTh * 0.65 + vDl * 0.35) * 0.045));
        const incCar = this.wModes120[d] * (1.0 + glide);
        const incMod = this.wModes120[d] * ((this.tmpCrossDlLock120[d] + wTh) > 0.12 ? 1.5 : 1.0);
        const fmIdx = Math.max(0.1, Math.min(2.8, (0.30 + 1.25 * Math.abs(wSg) + 0.95 * this.tmpMeaning120[d]) * (0.45 + 0.55 * Math.abs(zBridge))));
        const ripCr = Math.max(0.1, Math.min(1.8, 0.15 + 0.95 * (Math.abs(wRip) + 0.5 * this.audBurst[d])));
        const torusArt = Math.max(0.2, Math.min(2.7, 0.35 + 1.15 * Math.abs(zNow) + 0.70 * Math.abs(zBridge) + 0.55 * Math.abs(zNow * zDlP)));
        const pan = Math.max(-1.0, Math.min(1.0, this.audS[d] * 2.2 + vTh * 1.8 + vDl * 1.4 + this.ux120[d] * NUM_PAIRS * 0.40));
        activeOsc.push({
          d, incCar, incMod, fmIdx, ripCr, torusArt,
          dlPhaseShift: zDlP * 2.1,
          thPhaseShift: zBridge * 1.8 + vTh * 1.4,
          vThShift: vTh * 2.0,
          gL: this.oscEnv[d] * 0.5 * (1.0 - pan),
          gR: this.oscEnv[d] * 0.5 * (1.0 + pan)
        });
      }
    }
    const leadNorm = (0.36 * gate) / Math.sqrt(envNormSq);

    const micIn = (inputs[0] && inputs[0][0]) ? inputs[0][0] : null;
    if (this.mode === 'accompaniment' && micIn) {
      let eBlk = 0;
      for (let m = 0; m < NUM_PAIRS; m++) {
        let re = this.micRe[m], im = this.micIm[m], magSq = 0;
        const c = this.micCRot[m], s = this.micSRot[m], g = this.micGIn[m];
        for (let n = 0; n < N; n++) {
          const nr = c * re - s * im + g * micIn[n];
          const ni = s * re + c * im;
          re = nr; im = ni; magSq += nr * nr + ni * ni;
        }
        this.micRe[m] = re; this.micIm[m] = im;
        const mg = Math.sqrt(magSq / N + 1e-8);
        this.micSpecEma[m] += (mg - this.micSpecEma[m]) * 0.25;
        eBlk += mg;
      }
      eBlk /= NUM_PAIRS;
      const onsetNow = Math.min(3.0, Math.max(0.0, (eBlk - this.micEnergyEma) / (this.micEnergyEma + 5e-4)));
      this.micEnergyEma += (eBlk - this.micEnergyEma) * 0.04;
      this.micOnset = Math.max(this.micOnset * 0.90, onsetNow);
    }

    const bInc = this.fRootSmooth * this.smoothBMult * TWO_PI / this.fs;
    let leadBlockEnergy = 0.0;

    for (let n = 0; n < N; n++) {
      const bp = (this.audBarPhase4 + effDlStep * n) % 4.0;
      const dlp = bp % 1.0;
      const thp = (this.audThPhase + effThStep * n) % 1.0;

      let wmL = 0.0, wmR = 0.0;
      for (let k = 0; k < activeOsc.length; k++) {
        const o = activeOsc[k];
        const phC = (this.oscPhases[o.d] + o.incCar) % TWO_PI;
        const phM = (this.modPhases[o.d] + o.incMod) % TWO_PI;
        this.oscPhases[o.d] = phC;
        this.modPhases[o.d] = phM;
        const modSig = (Math.sin(phM + o.thPhaseShift) + 0.45 * Math.sin(phM - o.dlPhaseShift)) * o.fmIdx;
        const w = (
          Math.sin(phC + modSig) * 0.66 +
          Math.sin(2.0 * phC + o.dlPhaseShift) * (0.34 * o.ripCr) +
          Math.sin(3.0 * phC - o.vThShift) * (0.22 * o.ripCr * o.ripCr)
        ) * o.torusArt;
        wmL += w * o.gL;
        wmR += w * o.gR;
      }
      wmL *= leadNorm;
      wmR *= leadNorm;
      leadBlockEnergy += wmL * wmL + wmR * wmR;

      let foundation = 0.0;
      if (this.mode === 'psytrance') {
        const isOff = dlp >= 0.22 ? 1.0 : 0.0;
        const sc = 0.16 + 0.84 * isOff;
        wmL *= sc; wmR *= sc;

        // Delta-clocked Kick
        const tk = dlp * dlPeriod;
        const phiK = TWO_PI * (this.fRootSmooth * tk + (205.0 / 52.0) * (1.0 - Math.exp(-52.0 * tk)));
        const kEnv = Math.exp(-tk * 16.5) * (dlp < 0.24 ? 1.0 : 0.0) * this.smoothKMain;
        const kick = Math.tanh(Math.sin(phiK) * kEnv * 2.4) * (0.86 * gate);

        // TRUE THETA-CLOCKED Rolling Acid Bass (independent of Delta!)
        const thSub = (thp * 2.0) % 1.0;
        const tThSub = thSub * (thPeriod * 0.5);
        const bEnv = (1.0 - Math.exp(-thSub * 52.0)) * Math.exp(-tThSub * 28.0) * (thSub < 0.86 ? 1.0 : 0.0) * isOff * this.smoothBVel;
        this.bassPhase = (this.bassPhase + bInc) % TWO_PI;
        const fEnv = Math.exp(-tThSub * 36.0) * 0.88;
        const bWave = Math.sin(this.bassPhase) * 0.58 + Math.sin(2 * this.bassPhase) * (0.42 * (0.35 + fEnv)) + Math.sin(3 * this.bassPhase) * (0.30 * fEnv);
        const bass = Math.tanh(bWave * bEnv * 2.3) * (0.76 * gate);
        foundation = (kick + bass) * 0.78;
      } else if (this.mode === 'accompaniment' && micIn) {
        foundation = micIn[n] * (1.0 - this.wetMix * 0.45);
        wmL *= (1.0 + 1.5 * this.micOnset);
        wmR *= (1.0 + 1.5 * this.micOnset);
      }

      const wetScale = this.mode === 'generator' ? 1.05 : (this.wetMix * 1.18);
      outL[n] = Math.tanh((foundation + wmL * wetScale) * 1.05) * 0.92;
      outR[n] = Math.tanh((foundation + wmR * wetScale) * 1.05) * 0.92;
    }

    // Update endogenous audio & visual transient fluxes for passive 16-ch TRF observer
    const leadE = Math.sqrt(leadBlockEnergy / (2 * N) + 1e-8);
    this.audFastEnv += (leadE - this.audFastEnv) * 0.35;
    this.audSlowEnv += (leadE - this.audSlowEnv) * 0.04;
    this.audioOnsetFlux = (this.audFastEnv - this.audSlowEnv) / (this.audSlowEnv + 1e-3);

    const visE = this.visActive ? (visFluxAcc / NUM_PAIRS) : 0.0;
    this.visFastEnv += (visE - this.visFastEnv) * 0.35;
    this.visSlowEnv += (visE - this.visSlowEnv) * 0.04;
    this.visOnsetFlux = this.visActive ? ((this.visFastEnv - this.visSlowEnv) / (this.visSlowEnv + 1e-3)) : 0.0;

    this.audBarPhase4 = (this.audBarPhase4 + effDlStep * N) % 4.0;
    this.audThPhase = (this.audThPhase + effThStep * N) % 1.0;

    if (this.visActive && (this.tickCounter++ & 7) === 0) {
      this.port.postMessage({
        type: 'vis',
        rDl: this.R_delta,
        rTh: this.R_theta,
        dlHz: this.smoothDlHz,
        thHz: this.smoothThHz,
        gate: this.coherenceGate,
        rms: this.rmsUv,
        eiSlope: this.aperiodicSlope,
        gateIn: this.wmGateIn,
        clearOut: this.wmClearOut,
        prospMode: this.prospMode,
        lgaDeg: this.wmLgaDeg,
        lgs: this.wmLgs,
        fitR: this.rdmFitR,
        hrs: this.wmHrs,
        coripFrac: this.coripFrac,
        waveRelCosBG: this.waveRelCosBG,
        waveBeta: [this.waveBetaX, this.waveBetaY],
        waveFastG: [this.waveFastGX, this.waveFastGY],
        refGndAsym: this.refGndAsym,
        satCount: this.satCount,
        intTauMs: this.intTauMs,
        natFreqHz: this.natFreqHz,
        eogIndex: this.eogIndex,
        probListening: this.probListening,
        audTrackZ: this.audTrackZ,
        audLagMs: this.audLagMs,
        probWatching: this.probWatching,
        visTrackZ: this.visTrackZ,
        regionName: REGION_NAMES[this.regionPredIdx],
        regionConf: this.regionProbs6[this.regionPredIdx],
        amp120: new Float32Array(this.oscEnv),
        temp120: new Float32Array(this.audProsp120),
        sag120: new Float32Array(this.tmpVDlFlow120),
        s120: new Float32Array(this.audS),
        zPast: new Float32Array(this.tmpZThPrev120),
        zNow: new Float32Array(this.tmpZNow120),
        zFut: new Float32Array(this.tmpZThNext120)
      });
    }
    return true;
  }
}

registerProcessor('neuro-pedal-worklet', NeuroPedalWorklet);
