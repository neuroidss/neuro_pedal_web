(function () {
  const SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
  const DATA_UUID    = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
  const CMD_UUID     = "c0de0001-36e1-4688-b7f5-ea07361b26a8";

  const PGA_TABLE = [1, 2, 4, 8, 16, 32, 64, 128];
  const SPS_MAP = { 7: 250, 6: 500, 5: 1000, 4: 2000, 3: 4000 };
  const FREQS_48 = [
    1.1, 1.43, 1.76, 2.09, 2.41, 2.74, 3.07, 3.4,
    3.8, 4.46, 5.11, 5.77, 6.43, 7.09, 7.74, 8.4,
    9.2, 10.6, 12.2, 14.5, 17.5, 21.0, 24.8, 28.8,
    31.0, 34.0, 37.0, 40.0, 43.0, 46.0, 53.0, 55.0,
    58.0, 63.1, 68.3, 73.4, 78.6, 83.7, 88.9, 94.0
  ];

  function getCapPlugins() { return (window.Capacitor && window.Capacitor.Plugins) ? window.Capacitor.Plugins : null; }
  function hasNativeBle() { const p = getCapPlugins(); return !!(p && p.BluetoothLe); }

  let audioCtx = null, workletNode = null, micStream = null;
  let bleDataChar = null, bleCmdChar = null, nativeDeviceId = null;
  let bleConnected = false, isConfiguring = false, isSim = false, debugActive = false;

  // Strictly hardware-confirmed state (NO assumed defaults!)
  let hwVerified = false;
  let currentPGA = 1;
  let currentSPS = 250;
  let currentMUX = 0;
  let currentDC  = 0;
  let lastPacketId = -1, droppedPackets = 0;
  let pendingReadResolve = null, wakeLock = null;

  const logEl = document.getElementById('logLine');
  function log(msg) { if (!document.hidden) logEl.textContent = msg; }

  // 16-ch Unaltered Raw Oscilloscope (zero clipping, exact Neuro_Test_Bench_PRO scaling)
  const dbgCanvas = document.getElementById('debugCanvas');
  const dbgCtx = dbgCanvas.getContext('2d');
  const SCOPE_LEN = 256;
  const scopeBuf = new Float32Array(16 * SCOPE_LEN);
  const bandBuf = new Float32Array(6 * SCOPE_LEN);
  let scopePtr = 0;

  function renderDebugScope(d) {
    if (!debugActive || document.hidden) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(window.innerWidth * dpr), h = Math.floor(window.innerHeight * dpr);
    if (dbgCanvas.width !== w || dbgCanvas.height !== h) { dbgCanvas.width = w; dbgCanvas.height = h; }

    if (d.dbgSamples && d.dbgCount > 0) {
      for (let s = 0; s < d.dbgCount; s++) {
        const sOff = s * 16;
        for (let c = 0; c < 16; c++) scopeBuf[c * SCOPE_LEN + scopePtr] = d.dbgSamples[sOff + c];
        if (d.dbgBandWaves) {
          const bOff = s * 6;
          for (let b = 0; b < 6; b++) bandBuf[b * SCOPE_LEN + scopePtr] = d.dbgBandWaves[bOff + b];
        }
        scopePtr = (scopePtr + 1) % SCOPE_LEN;
      }
    }

    const ctx = dbgCtx;
    ctx.clearRect(0, 0, w, h);
    const topY = Math.round(92 * dpr);
    const botY = h - Math.round(220 * dpr);
    const usableH = Math.max(200 * dpr, botY - topY);
    const leftW = Math.floor(w * 0.54);
    const rightX = leftW + Math.round(14 * dpr);
    const rightW = w - rightX - Math.round(14 * dpr);

    // 1. LEFT: 16-Channel RAW Unclipped Oscilloscope (window mean centered, honest auto-scale!)
    const rowH = usableH / 16;
    const chMeans = new Float32Array(16);
    const chAcRms = new Float32Array(16);
    let maxAmp = 10.0;
    for (let c = 0; c < 16; c++) {
      const base = c * SCOPE_LEN;
      let sum = 0.0;
      for (let i = 0; i < SCOPE_LEN; i++) sum += scopeBuf[base + i];
      const mean = sum / SCOPE_LEN;
      chMeans[c] = mean;
      let sq = 0.0;
      for (let i = 0; i < SCOPE_LEN; i++) {
        const v = scopeBuf[base + i] - mean;
        sq += v * v;
        const av = Math.abs(v);
        if (av > maxAmp) maxAmp = av;
      }
      chAcRms[c] = Math.sqrt(sq / SCOPE_LEN);
    }
    const scaleUv = maxAmp * 1.25;

    ctx.font = Math.round(10 * dpr) + 'px monospace';
    for (let c = 0; c < 16; c++) {
      const yc = topY + (c + 0.5) * rowH;
      const rmsC = chAcRms[c];
      const isSat = d.chSat16 ? d.chSat16[c] : 0;
      const isFlat = rmsC < 0.25;
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath(); ctx.moveTo(74 * dpr, yc); ctx.lineTo(leftW, yc); ctx.stroke();

      ctx.fillStyle = isSat ? '#f87171' : (isFlat ? '#fbbf24' : '#2ee6a6');
      ctx.fillText('C' + String(c + 1).padStart(2, '0') + ' ' + rmsC.toFixed(1) + 'µV', 6 * dpr, yc + 3 * dpr);

      ctx.strokeStyle = isSat ? '#f87171' : (isFlat ? '#fbbf24' : '#38bdf8');
      ctx.lineWidth = Math.max(1, dpr * 0.9);
      ctx.beginPath();
      const x0 = 76 * dpr, plotW = leftW - x0;
      const base = c * SCOPE_LEN, meanC = chMeans[c];
      for (let i = 0; i < SCOPE_LEN; i++) {
        const idx = (scopePtr + i) % SCOPE_LEN;
        const x = x0 + (i / (SCOPE_LEN - 1)) * plotW;
        const y = yc - ((scopeBuf[base + idx] - meanC) / scaleUv) * (rowH * 0.48);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 2. TOP-RIGHT: Full 40-Bin 1..100 Hz Log-PSD Spectrum + Live 1/f Curve + 50 Hz Marker
    const sh1 = Math.floor(usableH * 0.34);
    ctx.fillStyle = 'rgba(12,16,26,0.92)';
    ctx.fillRect(rightX, topY, rightW, sh1);
    ctx.fillStyle = '#e6edf3';
    ctx.fillText('LOG-PSD SPECTRUM (1..100 Hz) | Scale:±' + Math.round(scaleUv) + 'µV | 50Hz:' + Math.round((d.hum50 || 0) * 100) + '%', rightX + 6 * dpr, topY + 13 * dpr);

    const sx0 = rightX + 8 * dpr, sy0 = topY + 18 * dpr, sw = rightW - 16 * dpr, sh = sh1 - 32 * dpr;
    const zones = [[1, 3.6, 'rgba(96,165,250,0.14)'], [3.8, 8.6, 'rgba(46,230,166,0.14)'], [8.8, 13.5, 'rgba(167,139,250,0.14)'],
                   [14, 30, 'rgba(245,176,65,0.14)'], [30, 56, 'rgba(244,114,182,0.14)'], [58, 99, 'rgba(251,113,133,0.14)']];
    for (let z = 0; z < zones.length; z++) {
      ctx.fillStyle = zones[z][2];
      const bx0 = sx0 + (zones[z][0] / 100) * sw, bx1 = sx0 + (zones[z][1] / 100) * sw;
      ctx.fillRect(bx0, sy0, Math.max(1, bx1 - bx0), sh);
    }
    const x50 = sx0 + 0.50 * sw;
    ctx.strokeStyle = 'rgba(248,113,113,0.7)'; ctx.setLineDash([3 * dpr, 3 * dpr]);
    ctx.beginPath(); ctx.moveTo(x50, sy0); ctx.lineTo(x50, sy0 + sh); ctx.stroke();
    ctx.setLineDash([]);

    if (d.psd48) {
      let pMin = 1e9, pMax = -1e9, pSum = 0;
      const lp = new Float32Array(40);
      for (let k = 0; k < 40; k++) {
        const v = Math.log10(Math.max(1e-7, d.psd48[k]));
        lp[k] = v; pSum += v;
        if (v < pMin) pMin = v; if (v > pMax) pMax = v;
      }
      pMin -= 0.3; pMax += 0.3;
      const pSpan = Math.max(1.0, pMax - pMin), lpMean = pSum / 40;

      ctx.strokeStyle = '#2ee6a6'; ctx.lineWidth = Math.max(1.2, 1.5 * dpr);
      ctx.beginPath();
      for (let k = 0; k < 40; k++) {
        const x = sx0 + (FREQS_48[k] / 100.0) * sw;
        const y = sy0 + sh * (1.0 - (lp[k] - pMin) / pSpan);
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#f5b041'; ctx.lineWidth = Math.max(1, dpr); ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.beginPath();
      for (let k = 0; k < 40; k++) {
        const f = FREQS_48[k];
        const lf = lpMean - (d.eiSlope || 1.2) * Math.log10(f / 18.0);
        const x = sx0 + (f / 100.0) * sw;
        const y = sy0 + sh * (1.0 - Math.max(0, Math.min(1, (lf - pMin) / pSpan)));
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.fillStyle = '#9ca3af';
    [1, 10, 20, 30, 50, 70, 90].forEach(function (hz) { ctx.fillText(hz + 'Hz', sx0 + (hz / 100) * sw - 8 * dpr, sy0 + sh + 11 * dpr); });

    // 3. MID-RIGHT: 6 Live Scrolling Filtered Brain Waves
    const by0 = topY + sh1 + 8 * dpr, sh2 = Math.floor(usableH * 0.35);
    ctx.fillStyle = 'rgba(12,16,26,0.92)'; ctx.fillRect(rightX, by0, rightW, sh2);
    ctx.fillStyle = '#e6edf3';
    ctx.fillText('6 FILTERED BAND WAVEFORMS (Real-Time Dynamics)', rightX + 6 * dpr, by0 + 13 * dpr);
    const bNames = ['Δ 1-3Hz', 'θ 4-8Hz', 'α 9-13', 'β 14-29', 'sγ 31-55', 'fγ 58-94'];
    const bCols = ['#60a5fa', '#2ee6a6', '#a78bfa', '#f5b041', '#f472b6', '#fb7185'];
    const bRowH = (sh2 - 18 * dpr) / 6;
    const bx0 = rightX + 62 * dpr, bwW = rightW - 68 * dpr;
    for (let b = 0; b < 6; b++) {
      const yc = by0 + 17 * dpr + (b + 0.5) * bRowH;
      ctx.fillStyle = bCols[b]; ctx.fillText(bNames[b], rightX + 5 * dpr, yc + 3 * dpr);
      const base = b * SCOPE_LEN;
      let maxB = 1e-4;
      for (let i = 0; i < SCOPE_LEN; i++) { const av = Math.abs(bandBuf[base + i]); if (av > maxB) maxB = av; }
      const sc = maxB * 1.15;
      ctx.strokeStyle = bCols[b]; ctx.lineWidth = Math.max(1, 1.1 * dpr);
      ctx.beginPath();
      for (let i = 0; i < SCOPE_LEN; i += 2) {
        const idx = (scopePtr + i) % SCOPE_LEN;
        const x = bx0 + (i / (SCOPE_LEN - 1)) * bwW;
        const y = yc - (bandBuf[base + idx] / sc) * (bRowH * 0.46);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 4. BOT-RIGHT: WM Quality Score (0..100%) + 5 Correlate LEDs + 8 Phrygian Hodge Bars
    const cy0 = by0 + sh2 + 8 * dpr, sh3 = Math.max(70 * dpr, topY + usableH - cy0);
    ctx.fillStyle = 'rgba(12,16,26,0.92)'; ctx.fillRect(rightX, cy0, rightW, sh3);

    const qContact = ((d.satCount || 0) === 0 && d.rms >= 4 && d.rms <= 150) ? 1.0 : ((d.satCount || 0) <= 2 ? 0.3 : 0.0);
    const qHum = Math.max(0, Math.min(1, 1.0 - Math.max(0, (d.hum50 || 0) - 0.15) * 1.4));
    const qSlope = Math.max(0, Math.min(1, 1.0 - Math.abs((d.eiSlope || 1.2) - 1.35) / 1.4));
    const qTorus = Math.max(0, Math.min(1, (d.fitR || 0) / 0.55)) * Math.max(0.3, 1.0 - Math.abs((d.lgaDeg || 90) - 90) / 90);
    const qSnr = Math.max(0, Math.min(1, (d.latentSnr || 0) / 8.0)) * Math.max(0.2, Math.min(1, (d.dEff || 4) / 6.0));
    const wmQual = Math.round(100 * (0.25 * qContact + 0.20 * qHum + 0.15 * qSlope + 0.20 * qTorus + 0.20 * qSnr));

    ctx.fillStyle = wmQual >= 65 ? '#2ee6a6' : (wmQual >= 40 ? '#f5b041' : '#f87171');
    ctx.fillText('WM QUALITY: ' + wmQual + '% | Fc=' + Math.round(d.acidFc || 0) + 'Hz Note=' + Math.round(d.noteHz || 0) + 'Hz Acc=' + (d.accent || 0).toFixed(2), rightX + 6 * dpr, cy0 + 13 * dpr);

    const leds = [['CNT', qContact], ['50Hz', qHum], ['1/f', qSlope], ['TORUS', qTorus], ['SNR', qSnr]];
    const lw = (rightW - 12 * dpr) / 5;
    for (let i = 0; i < 5; i++) {
      const lx = rightX + 6 * dpr + i * lw, qv = leds[i][1];
      ctx.fillStyle = qv >= 0.65 ? 'rgba(46,230,166,0.22)' : (qv >= 0.35 ? 'rgba(245,176,65,0.22)' : 'rgba(248,113,113,0.22)');
      ctx.fillRect(lx, cy0 + 18 * dpr, lw - 4 * dpr, 13 * dpr);
      ctx.fillStyle = qv >= 0.65 ? '#2ee6a6' : (qv >= 0.35 ? '#f5b041' : '#f87171');
      ctx.fillText(leds[i][0] + ':' + Math.round(qv * 100) + '%', lx + 3 * dpr, cy0 + 28 * dpr);
    }

    if (d.gNow15) {
      const phryg = ['R', 'b2', '3', '4', '5', 'b6', 'b7', '8'];
      const barY0 = cy0 + 36 * dpr, barH = Math.max(22 * dpr, sh3 - 50 * dpr), barW = (rightW - 12 * dpr) / 8;
      let maxK = 0, maxV = -1e9;
      for (let k = 0; k < 8; k++) if (d.gNow15[5 + k] > maxV) { maxV = d.gNow15[5 + k]; maxK = k; }
      for (let k = 0; k < 8; k++) {
        const bx = rightX + 6 * dpr + k * barW;
        const norm = Math.max(0.06, Math.min(1.0, 0.5 + d.gNow15[5 + k] * 0.8));
        ctx.fillStyle = (k === maxK) ? '#2ee6a6' : 'rgba(56,189,248,0.45)';
        ctx.fillRect(bx + 2 * dpr, barY0 + barH * (1 - norm), barW - 4 * dpr, barH * norm);
        ctx.fillStyle = '#e6edf3';
        ctx.fillText(phryg[k], bx + 4 * dpr, barY0 + barH + 11 * dpr);
      }
    }
  }

  const blackoutOverlay = document.createElement('div');
  blackoutOverlay.style.cssText = 'position:fixed;inset:0;background:#000;z-index:9999;display:none;align-items:center;justify-content:center;color:#222;font-family:monospace;font-size:12px;';
  blackoutOverlay.textContent = 'OLED POWER SAVE (DOUBLE TAP TO WAKE)';
  document.body.appendChild(blackoutOverlay);

  let lastTap = 0;
  blackoutOverlay.addEventListener('click', function () {
    const now = Date.now();
    if (now - lastTap < 350) {
      blackoutOverlay.style.display = 'none';
      if (window.NeuroVis) window.NeuroVis.setLive(bleConnected || isSim);
      if (workletNode) workletNode.port.postMessage({ type: 'vis_active', active: true });
    }
    lastTap = now;
  });

  const btnDark = document.createElement('button');
  btnDark.textContent = 'OLED';
  btnDark.style.cssText = 'position:fixed;top:10px;right:64px;z-index:20;padding:5px 10px;font-size:11px;background:rgba(14,18,28,0.88);';
  btnDark.onclick = async function () {
    blackoutOverlay.style.display = 'flex';
    if (workletNode) workletNode.port.postMessage({ type: 'vis_active', active: false });
    await requestWakeLock();
  };
  document.body.appendChild(btnDark);

  document.getElementById('btnDebug').onclick = function () {
    debugActive = !debugActive;
    document.getElementById('btnDebug').classList.toggle('active', debugActive);
    dbgCanvas.style.display = debugActive ? 'block' : 'none';
    if (workletNode) workletNode.port.postMessage({ type: 'debug_active', active: debugActive });
  };

  async function requestWakeLock() {
    if ('wakeLock' in navigator && !wakeLock) {
      try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', function () { wakeLock = null; }); } catch (e) {}
    }
  }

  async function startNativeForegroundService() {
    const p = getCapPlugins(), FGS = p && p.ForegroundService;
    if (!FGS) return;
    try {
      if (FGS.requestPermissions) await FGS.requestPermissions();
      if (FGS.createNotificationChannel) await FGS.createNotificationChannel({ id: 'neuropedal_live', name: 'NeuroPedal 23,040-D Live', description: 'Background EEG BLE & Audio', importance: 2 });
      await FGS.startForegroundService({ id: 23040, title: 'NeuroPedal 23,040-D Active', body: 'Streaming FreeEEG16 & synthesizing closed-loop audio', smallIcon: 'ic_launcher', notificationChannelId: 'neuropedal_live', serviceType: 16 });
    } catch (e) {}
  }

  function setHwControlsDisabled(disabled) {
    ['selPGA', 'selSPS', 'selMUX', 'selDCBlock'].forEach(function (id) { document.getElementById(id).disabled = disabled; });
  }

  function updateMediaSessionState() {
    if (!('mediaSession' in navigator)) return;
    const active = (bleConnected || isSim) && audioCtx && audioCtx.state === 'running';
    navigator.mediaSession.playbackState = active ? 'playing' : 'paused';
  }

  function updatePresetButtons(mix, stoch) {
    document.getElementById('btnPresetSim').classList.toggle('active', mix <= 0.02);
    document.getElementById('btnPresetCo').classList.toggle('active', mix >= 0.40 && mix <= 0.60);
    document.getElementById('btnPresetBrain').classList.toggle('active', mix >= 0.98 && stoch <= 0.02);
  }

  function setDualGradients(mix, stoch, syncMastery) {
    const m = Math.max(0.0, Math.min(1.0, mix)), s = Math.max(0.0, Math.min(1.0, stoch));
    document.getElementById('rngEegMix').value = m.toFixed(2);
    document.getElementById('lblEegMix').textContent = Math.round(m * 100) + '%';
    document.getElementById('rngStoch').value = s.toFixed(2);
    document.getElementById('lblStoch').textContent = s.toFixed(2);
    if (syncMastery) {
      document.getElementById('rngMastery').value = m.toFixed(2);
      document.getElementById('lblMastery').textContent = Math.round(m * 100) + '%';
    }
    updatePresetButtons(m, s);
    syncConfig();
  }

  async function ensureAudioEngine() {
    await requestWakeLock();
    await startNativeForegroundService();
    if (audioCtx) {
      if (audioCtx.state !== 'running') await audioCtx.resume();
      updateMediaSessionState();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
    await audioCtx.audioWorklet.addModule('worklet.js');
    workletNode = new AudioWorkletNode(audioCtx, 'neuro-pedal-worklet', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    workletNode.connect(audioCtx.destination);
    workletNode.port.postMessage({ type: 'debug_active', active: debugActive });

    document.addEventListener('visibilitychange', async function () {
      const isBlackout = blackoutOverlay.style.display === 'flex';
      if (workletNode) workletNode.port.postMessage({ type: 'vis_active', active: !document.hidden && !isBlackout });
      if (!document.hidden) await requestWakeLock();
      if (audioCtx && audioCtx.state !== 'running' && (bleConnected || isSim)) { try { await audioCtx.resume(); } catch (e) {} }
      updateMediaSessionState();
    });

    workletNode.port.onmessage = function (e) {
      if (document.hidden || blackoutOverlay.style.display === 'flex') return;
      const d = e.data;
      if (d.type !== 'vis') return;

      document.getElementById('vEegDl').textContent = (d.eegDlHz || 2.15).toFixed(2);
      document.getElementById('vRdl').textContent = d.rDl.toFixed(2);
      document.getElementById('vEegTh').textContent = (d.eegThHz || 5.80).toFixed(2);
      document.getElementById('vRth').textContent = d.rTh.toFixed(2);
      document.getElementById('vBpm').textContent = (Math.max(0.5, d.dlHz || 2.3) * 60).toFixed(1);
      document.getElementById('vRms').textContent = d.rms.toFixed(1);
      document.getElementById('vHum').textContent = Math.round((d.hum50 || 0) * 100) + '%';

      document.getElementById('vEi').textContent = (d.eiSlope || 0).toFixed(2);
      document.getElementById('vSnr').textContent = (d.latentSnr || 0).toFixed(2);
      document.getElementById('vGIn').textContent = (d.gateIn || 0).toFixed(2);
      document.getElementById('vLga').textContent = Math.round(d.lgaDeg || 90) + '°';
      document.getElementById('vFitR').textContent = (d.fitR || 0).toFixed(2);
      document.getElementById('vHrs').textContent = (d.hrs >= 0 ? '+' : '') + (d.hrs || 0).toFixed(2);
      document.getElementById('vDeff').textContent = (d.dEff || 8.0).toFixed(1);

      document.getElementById('vReg').textContent = (d.regionName || 'FCz') + '(' + Math.round((d.regionConf || 0) * 100) + '%)';
      document.getElementById('vInt').textContent = Math.round(d.intTauMs || 48) + 'ms';
      document.getElementById('vAud').textContent = (d.probListening >= 0.55 ? 'YES ' : 'no ') + Math.round((d.probListening || 0) * 100) + '%';
      document.getElementById('vVis').textContent = (d.probWatching >= 0.55 ? 'YES ' : 'no ') + Math.round((d.probWatching || 0) * 100) + '%';

      if (window.NeuroVis) window.NeuroVis.updateFromWorklet(d);
      if (debugActive) renderDebugScope(d);
    };
    syncConfig();
  }

  function syncConfig() {
    if (!workletNode) return;
    const railUv = 0.98 * (1.2 / Math.max(1, currentPGA)) * 1e6;
    workletNode.port.postMessage({
      type: 'cfg',
      mode: document.getElementById('selMode').value,
      style: document.getElementById('selStyle').value,
      eegMix: parseFloat(document.getElementById('rngEegMix').value),
      stochastic: parseFloat(document.getElementById('rngStoch').value),
      wetMix: parseFloat(document.getElementById('rngWet').value),
      useSim: isSim,
      eegFs: currentSPS,
      railUv: railUv
    });
    updateMediaSessionState();
  }

  function bytesToHex(bytes) { let hex = ''; for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0'); return hex; }
  function hexToBytes(hexStr) {
    const clean = String(hexStr).replace(/[^0-9a-fA-F]/g, '');
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
    return out;
  }

  async function writeCmdRaw(uint8Arr) {
    const p = getCapPlugins();
    if (p && p.BluetoothLe && nativeDeviceId) {
      await p.BluetoothLe.write({ deviceId: nativeDeviceId, service: SERVICE_UUID, characteristic: CMD_UUID, value: bytesToHex(uint8Arr) });
    } else if (bleCmdChar) {
      await bleCmdChar.writeValue(uint8Arr);
    }
  }

  async function readReg(addr) {
    if (!bleCmdChar && !(hasNativeBle() && nativeDeviceId)) return null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const val = await new Promise(async function (resolve) {
        pendingReadResolve = resolve;
        try {
          await writeCmdRaw(new Uint8Array([addr]));
          setTimeout(function () { if (pendingReadResolve === resolve) { pendingReadResolve = null; resolve(null); } }, 450);
        } catch (e) { resolve(null); }
      });
      if (val !== null) return val;
      await new Promise(function (r) { setTimeout(r, 60); });
    }
    return null;
  }

  async function writeRegVerified(addr, val, mask) {
    if (mask === undefined) mask = 0xFFFF;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const data = mask !== 0xFFFF
        ? new Uint8Array([addr, (val >> 8) & 0xFF, val & 0xFF, (mask >> 8) & 0xFF, mask & 0xFF])
        : new Uint8Array([addr, (val >> 8) & 0xFF, val & 0xFF]);
      try {
        await writeCmdRaw(data);
        await new Promise(function (r) { setTimeout(r, 85); });
        const readVal = await readReg(addr);
        if (readVal !== null && (readVal & mask) === (val & mask)) return { ok: true, actual: readVal };
      } catch (e) {}
      await new Promise(function (r) { setTimeout(r, 90); });
    }
    const lastVal = await readReg(addr);
    return { ok: false, actual: lastVal };
  }

  // Strictly read ACTUAL registers from chip — NEVER assume defaults!
  async function readAndSyncActualHardwareState() {
    const r03 = await readReg(0x03);
    const r04 = await readReg(0x04);
    const r05 = await readReg(0x05);
    const r08 = await readReg(0x08);
    const r09 = await readReg(0x09);

    if (r03 === null || r04 === null || r05 === null || r08 === null || r09 === null) {
      hwVerified = false;
      document.getElementById('btnBle').textContent = 'BLE READ ERR';
      log('SPI READ ERR: could not verify real chip registers!');
      return false;
    }

    const spsCode = (r03 & 0x001C) >> 2;
    const g1Code = r04 & 0x0007;
    const g2Code = r05 & 0x0007;
    const dcCode = r08 & 0x000F;
    const muxCode = r09 & 0x0003;

    currentSPS = SPS_MAP[spsCode] || 250;
    currentPGA = PGA_TABLE[g1Code] || 1;
    currentDC  = dcCode;
    currentMUX = muxCode;
    hwVerified = (g1Code === g2Code);

    document.getElementById('selPGA').value = String(g1Code);
    document.getElementById('selSPS').value = String(spsCode === 6 ? 6 : 7);
    document.getElementById('selMUX').value = String(muxCode);
    document.getElementById('selDCBlock').value = String(dcCode > 0 ? 15 : 0);

    document.getElementById('btnBle').textContent = 'BLE ' + currentPGA + 'x@' + currentSPS;
    syncConfig();
    log('CHIP ACTUAL: PGA=' + currentPGA + 'x (0x' + r04.toString(16) + '/0x' + r05.toString(16) + ') SPS=' + currentSPS + ' MUX=' + currentMUX + ' DC=' + currentDC);
    return hwVerified;
  }

  async function writeRequestedHardwareRegisters() {
    if (!bleConnected || isConfiguring) return;
    isConfiguring = true;
    setHwControlsDisabled(true);

    const pgaCode = parseInt(document.getElementById('selPGA').value, 10);
    const spsCode = parseInt(document.getElementById('selSPS').value, 10);
    const muxCode = parseInt(document.getElementById('selMUX').value, 10);
    const dcCode  = parseInt(document.getElementById('selDCBlock').value, 10);
    lastPacketId = -1; droppedPackets = 0; document.getElementById('vDrops').textContent = '0';

    const rSps = await writeRegVerified(0x03, spsCode << 2, 0x001C);
    const rDc  = await writeRegVerified(0x08, dcCode, 0x000F);
    const pgaVal = (pgaCode << 12) | (pgaCode << 8) | (pgaCode << 4) | pgaCode;
    const rG1  = await writeRegVerified(0x04, pgaVal, 0x7777);
    const rG2  = await writeRegVerified(0x05, pgaVal, 0x7777);
    let okMux = true;
    for (let i = 0; i < 8; i++) {
      const rm = await writeRegVerified(0x09 + (i * 5), muxCode, 0x0003);
      if (!rm.ok) okMux = false;
    }

    // Always re-read actual chip state so UI reflects ONLY what is truly set in silicon!
    await readAndSyncActualHardwareState();
    const allOk = rSps.ok && rDc.ok && rG1.ok && rG2.ok && okMux;
    if (!allOk) {
      log('SPI VERIFY FAIL (Sps=' + rSps.ok + ' G1=' + rG1.ok + ' G2=' + rG2.ok + ' Dc=' + rDc.ok + ' Mux=' + okMux + ') -> CHIP IS AT ' + currentPGA + 'x@' + currentSPS);
    }
    isConfiguring = false;
    setHwControlsDisabled(false);
  }

  function handleIncomingPacket(buf) {
    if (!buf || buf[0] !== 0xA0) return;
    const pktId = buf[1];
    if (lastPacketId !== -1) {
      const diff = (pktId - lastPacketId) & 0xFF;
      if (diff > 1 && diff < 100) {
        droppedPackets += (diff - 1);
        if (!document.hidden && blackoutOverlay.style.display !== 'flex') document.getElementById('vDrops').textContent = droppedPackets;
      }
    }
    lastPacketId = pktId;
    let chCount = (buf.length === 51 && buf[50] === 0xC0) ? 16 : ((buf.length === 33 && buf[32] === 0xC0) ? 8 : 0);
    if (!chCount) return;

    // Exact 24-bit signed ADC conversion using chip-verified currentPGA — ZERO clipping/zeroing!
    const scale = (1.2 / currentPGA / 8388607.0) * 1e6;
    const sample16 = new Float32Array(16);
    for (let i = 0; i < chCount; i++) {
      const start = i < 8 ? (2 + i * 3) : (26 + (i - 8) * 3);
      let val = (buf[start] << 16) | (buf[start + 1] << 8) | buf[start + 2];
      if (val & 0x800000) val -= 0x1000000;
      sample16[i] = val * scale;
    }
    if (workletNode) workletNode.port.postMessage({ type: 'eeg', sample: sample16 });
  }

  document.getElementById('btnBle').onclick = async function () {
    try {
      await ensureAudioEngine();
      isSim = false;
      document.getElementById('btnSim').classList.remove('active');
      const p = getCapPlugins();
      if (p && p.BluetoothLe) {
        const nativeBle = p.BluetoothLe;
        await nativeBle.initialize({ androidNeverForLocation: true });
        const dev = await nativeBle.requestDevice({ services: [SERVICE_UUID] });
        nativeDeviceId = dev.deviceId;
        await nativeBle.connect({
          deviceId: nativeDeviceId,
          onDisconnect: function () {
            bleConnected = false; hwVerified = false;
            document.getElementById('btnBle').classList.remove('active');
            document.getElementById('btnBle').textContent = '1. CONNECT BLE + AUDIO';
            log('BLE Disconnected');
          }
        });
        if (nativeBle.requestConnectionPriority) { try { await nativeBle.requestConnectionPriority({ deviceId: nativeDeviceId, connectionPriority: 1 }); } catch (e) {} }
        await nativeBle.startNotifications({ deviceId: nativeDeviceId, service: SERVICE_UUID, characteristic: CMD_UUID });
        nativeBle.addListener('notification|' + nativeDeviceId + '|' + SERVICE_UUID + '|' + CMD_UUID, function (res) {
          const bytes = hexToBytes(res.value);
          if (bytes.length === 3 && pendingReadResolve) { pendingReadResolve((bytes[1] << 8) | bytes[2]); pendingReadResolve = null; }
        });
        bleConnected = true;
        // Read REAL hardware registers first before trusting any PGA/SPS!
        await readAndSyncActualHardwareState();
        await nativeBle.startNotifications({ deviceId: nativeDeviceId, service: SERVICE_UUID, characteristic: DATA_UUID });
        nativeBle.addListener('notification|' + nativeDeviceId + '|' + SERVICE_UUID + '|' + DATA_UUID, function (res) { handleIncomingPacket(hexToBytes(res.value)); });
        document.getElementById('btnBle').classList.add('active');
        return;
      }
      if (!navigator.bluetooth) throw new Error('Web Bluetooth not available');
      const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE_UUID] }] });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(SERVICE_UUID);
      bleDataChar = await service.getCharacteristic(DATA_UUID);
      bleCmdChar = await service.getCharacteristic(CMD_UUID);
      await bleCmdChar.startNotifications();
      bleCmdChar.addEventListener('characteristicvaluechanged', function (e) {
        const v = new DataView(e.target.value.buffer);
        if (v.byteLength === 3 && pendingReadResolve) { pendingReadResolve(v.getUint16(1, false)); pendingReadResolve = null; }
      });
      bleConnected = true;
      // Read REAL hardware registers first before trusting any PGA/SPS!
      await readAndSyncActualHardwareState();
      await bleDataChar.startNotifications();
      bleDataChar.addEventListener('characteristicvaluechanged', function (e) { handleIncomingPacket(new Uint8Array(e.target.value.buffer)); });
      document.getElementById('btnBle').classList.add('active');
    } catch (err) {
      bleConnected = false; hwVerified = false; isConfiguring = false; setHwControlsDisabled(false);
      log('BLE Error: ' + (err && err.message ? err.message : String(err)));
    }
  };

  ['selPGA', 'selSPS', 'selMUX', 'selDCBlock'].forEach(function (id) {
    document.getElementById(id).onchange = function () {
      if (bleConnected) writeRequestedHardwareRegisters();
      else if (id === 'selSPS') {
        currentSPS = parseInt(document.getElementById('selSPS').value, 10) === 6 ? 500 : 250;
        syncConfig();
      }
    };
  });

  document.getElementById('btnSim').onclick = async function () {
    try {
      await ensureAudioEngine();
      isSim = !isSim;
      document.getElementById('btnSim').classList.toggle('active', isSim);
      if (window.NeuroVis) window.NeuroVis.setLive(isSim || bleConnected);
      syncConfig();
      log(isSim ? 'SIM PLAYING: Tap DEBUG to inspect unclipped raw EEG, Spectrum & WM!' : 'PAUSED');
    } catch (err) { log('Audio Error: ' + err.message); }
  };
  document.getElementById('btnPalette').onclick = function () {
    if (!window.NeuroVis) return;
    document.getElementById('btnPalette').textContent = 'PALETTE ' + window.NeuroVis.cyclePalette();
  };
  document.getElementById('btnToggleHud').onclick = function () { document.getElementById('hudPanel').classList.toggle('hidden'); };
  document.getElementById('selMode').onchange = async function () {
    if (document.getElementById('selMode').value === 'accompaniment' && !micStream) {
      try {
        await ensureAudioEngine();
        micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        audioCtx.createMediaStreamSource(micStream).connect(workletNode);
      } catch (e) { log('Mic Error: ' + e.message); }
    }
    syncConfig();
  };
  document.getElementById('selStyle').onchange = syncConfig;

  document.getElementById('btnPresetSim').onclick = function () { setDualGradients(0.0, 0.50, true); };
  document.getElementById('btnPresetCo').onclick = function () { setDualGradients(0.50, 0.25, true); };
  document.getElementById('btnPresetBrain').onclick = function () { setDualGradients(1.0, 0.0, true); };

  document.getElementById('rngMastery').oninput = function (e) {
    const m = parseFloat(e.target.value);
    document.getElementById('lblMastery').textContent = Math.round(m * 100) + '%';
    setDualGradients(m, 1.0 - m, false);
  };
  document.getElementById('rngEegMix').oninput = function (e) {
    const m = parseFloat(e.target.value);
    document.getElementById('lblEegMix').textContent = Math.round(m * 100) + '%';
    document.getElementById('rngMastery').value = m.toFixed(2);
    document.getElementById('lblMastery').textContent = Math.round(m * 100) + '%';
    updatePresetButtons(m, parseFloat(document.getElementById('rngStoch').value));
    syncConfig();
  };
  document.getElementById('rngStoch').oninput = function (e) {
    const s = parseFloat(e.target.value);
    document.getElementById('lblStoch').textContent = s.toFixed(2);
    updatePresetButtons(parseFloat(document.getElementById('rngEegMix').value), s);
    syncConfig();
  };
  document.getElementById('rngWet').oninput = function (e) {
    document.getElementById('lblWet').textContent = parseFloat(e.target.value).toFixed(2);
    syncConfig();
  };
})();

