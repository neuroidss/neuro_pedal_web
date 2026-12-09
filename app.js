(function () {
  const SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
  const DATA_UUID    = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
  const CMD_UUID     = "c0de0001-36e1-4688-b7f5-ea07361b26a8";
  const PGA_TABLE = [1, 2, 4, 8, 16, 32, 64, 128];
  const SPS_MAP = { 7: 250, 6: 500, 5: 1000, 4: 2000, 3: 4000 };

  function getCapPlugins() { return (window.Capacitor && window.Capacitor.Plugins) ? window.Capacitor.Plugins : null; }
  function hasNativeBle() { const p = getCapPlugins(); return !!(p && p.BluetoothLe); }

  let audioCtx = null, workletNode = null, micStream = null;
  let bleDataChar = null, bleCmdChar = null, nativeDeviceId = null;
  let bleConnected = false, isConfiguring = false, isSim = false, debugActive = false;
  let autoComplexity = true, signMatrix = false;
  let currentPGA = 32, currentSPS = 250, currentMUX = 0, currentDC = 15;
  let lastPacketId = -1, droppedPackets = 0, pendingReadResolve = null, wakeLock = null;

  const logEl = document.getElementById('logLine');
  function log(msg) { if (!document.hidden) logEl.textContent = msg; }

  const dbgCanvas = document.getElementById('debugCanvas');
  const dbgCtx = dbgCanvas.getContext('2d');
  const SCOPE_LEN = 256;
  const scopeBuf = new Float32Array(16 * SCOPE_LEN);
  const bandBuf = new Float32Array(6 * SCOPE_LEN);
  let scopePtr = 0;

  function renderDebugScope(d) {
    if (!debugActive || document.hidden) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
    const topY = Math.round(86 * dpr), botY = h - Math.round(235 * dpr);
    const usableH = Math.max(200 * dpr, botY - topY);
    const leftW = Math.floor(w * 0.54), rightX = leftW + Math.round(14 * dpr), rightW = w - rightX - Math.round(14 * dpr);

    const rowH = usableH / 16;
    const chMeans = new Float32Array(16), chAcRms = new Float32Array(16);
    let maxAmp = 10.0;
    for (let c = 0; c < 16; c++) {
      const base = c * SCOPE_LEN;
      let sum = 0.0; for (let i = 0; i < SCOPE_LEN; i++) sum += scopeBuf[base + i];
      const mean = sum / SCOPE_LEN; chMeans[c] = mean;
      let sq = 0.0;
      for (let i = 0; i < SCOPE_LEN; i++) {
        const v = scopeBuf[base + i] - mean; sq += v * v;
        if (Math.abs(v) > maxAmp) maxAmp = Math.abs(v);
      }
      chAcRms[c] = Math.sqrt(sq / SCOPE_LEN);
    }
    const scaleUv = maxAmp * 1.25;
    ctx.font = Math.round(10 * dpr) + 'px monospace';

    for (let c = 0; c < 16; c++) {
      const yc = topY + (c + 0.5) * rowH;
      const isSat = d.chSat16 ? d.chSat16[c] : 0;
      const isFlat = chAcRms[c] < 0.25;
      ctx.fillStyle = isSat ? '#f87171' : (isFlat ? '#fbbf24' : '#2ee6a6');
      ctx.fillText('C' + String(c + 1).padStart(2, '0') + ' ' + chAcRms[c].toFixed(1) + 'µV', 6 * dpr, yc + 3 * dpr);
      ctx.strokeStyle = isSat ? '#f87171' : (isFlat ? '#fbbf24' : '#38bdf8');
      ctx.lineWidth = Math.max(1, dpr * 0.9);
      ctx.beginPath();
      const x0 = 76 * dpr, plotW = leftW - x0, base = c * SCOPE_LEN, meanC = chMeans[c];
      for (let i = 0; i < SCOPE_LEN; i++) {
        const idx = (scopePtr + i) % SCOPE_LEN;
        const x = x0 + (i / (SCOPE_LEN - 1)) * plotW;
        const y = yc - ((scopeBuf[base + idx] - meanC) / scaleUv) * (rowH * 0.48);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Right Top: 8 Intrinsic Manifold Axes zNow8 (Sadtler 2014!)
    const sh1 = Math.floor(usableH * 0.44);
    ctx.fillStyle = 'rgba(12,16,26,0.92)'; ctx.fillRect(rightX, topY, rightW, sh1);
    ctx.fillStyle = '#2ee6a6';
    ctx.fillText('INTRINSIC MANIFOLD (8 ORTHOGONAL PURE-PHASE AXES) | R_WM=' + (d.rWm || 0).toFixed(2) + ' C=' + (d.complexityC || 0).toFixed(2) + ' ε=' + (d.distortionEps || 0).toFixed(2), rightX + 6 * dpr, topY + 14 * dpr);
    if (d.zNow8) {
      const labels = ['F1 Vow', 'F2 Vow', 'ChrmX', 'ChrmY', 'Oct', 'FM', 'Pan', 'Mod'];
      const bw = (rightW - 16 * dpr) / 8, by0 = topY + 26 * dpr, bh = sh1 - 44 * dpr;
      for (let k = 0; k < 8; k++) {
        const bx = rightX + 8 * dpr + k * bw;
        const val = Math.max(0.05, Math.min(1.0, 0.5 + d.zNow8[k] * 0.9));
        ctx.fillStyle = k < 2 ? '#f5b041' : (k < 5 ? '#2ee6a6' : '#38bdf8');
        ctx.fillRect(bx + 2 * dpr, by0 + bh * (1 - val), bw - 4 * dpr, bh * val);
        ctx.fillStyle = '#e6edf3';
        ctx.fillText(labels[k], bx + 2 * dpr, by0 + bh + 12 * dpr);
      }
    }

    // Right Bottom: 6 Pure-Phase Unit-Circle Waves
    const by2 = topY + sh1 + 10 * dpr, sh2 = usableH - sh1 - 10 * dpr;
    ctx.fillStyle = 'rgba(12,16,26,0.92)'; ctx.fillRect(rightX, by2, rightW, sh2);
    ctx.fillStyle = '#e6edf3';
    ctx.fillText('6 PURE-PHASE UNIT-CIRCLE WAVES (Sign-ciPLV: ' + (d.signMatrix ? 'ON 1-BIT' : 'OFF F32') + ')', rightX + 6 * dpr, by2 + 13 * dpr);
    const bNames = ['Δ 1-3', 'θ 4-8', 'α 9-13', 'β 14-29', 'sγ 31-55', 'fγ 58-94'];
    const bCols = ['#60a5fa', '#2ee6a6', '#a78bfa', '#f5b041', '#f472b6', '#fb7185'];
    const bRowH = (sh2 - 18 * dpr) / 6, bx0 = rightX + 62 * dpr, bwW = rightW - 68 * dpr;
    for (let b = 0; b < 6; b++) {
      const yc = by2 + 17 * dpr + (b + 0.5) * bRowH;
      ctx.fillStyle = bCols[b]; ctx.fillText(bNames[b], rightX + 5 * dpr, yc + 3 * dpr);
      const base = b * SCOPE_LEN;
      ctx.strokeStyle = bCols[b]; ctx.lineWidth = Math.max(1, 1.1 * dpr);
      ctx.beginPath();
      for (let i = 0; i < SCOPE_LEN; i += 2) {
        const idx = (scopePtr + i) % SCOPE_LEN;
        const x = bx0 + (i / (SCOPE_LEN - 1)) * bwW;
        const y = yc - bandBuf[base + idx] * (bRowH * 0.45);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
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

  document.getElementById('btnDark').onclick = async function () {
    blackoutOverlay.style.display = 'flex';
    if (workletNode) workletNode.port.postMessage({ type: 'vis_active', active: false });
    await requestWakeLock();
  };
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

  function syncConfig() {
    if (!workletNode) return;
    const railUv = 0.98 * (1.2 / Math.max(1, currentPGA)) * 1e6;
    workletNode.port.postMessage({
      type: 'cfg',
      mode: document.getElementById('selMode').value,
      eegMix: parseFloat(document.getElementById('rngEegMix').value),
      simCapacity: parseFloat(document.getElementById('rngSimCap').value),
      autoComplexity: autoComplexity,
      cFloor: parseFloat(document.getElementById('rngCFloor').value),
      stochastic: parseFloat(document.getElementById('rngStoch').value),
      wetMix: parseFloat(document.getElementById('rngWet').value),
      signMatrix: signMatrix,
      useSim: isSim,
      eegFs: currentSPS,
      railUv: railUv
    });
  }

  async function ensureAudioEngine() {
    await requestWakeLock();
    if (audioCtx) { if (audioCtx.state !== 'running') await audioCtx.resume(); return; }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx({ sampleRate: 48000, latencyHint: 'interactive' });
    await audioCtx.audioWorklet.addModule('worklet.js');
    workletNode = new AudioWorkletNode(audioCtx, 'neuro-pedal-worklet', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    workletNode.connect(audioCtx.destination);
    workletNode.port.postMessage({ type: 'debug_active', active: debugActive });

    workletNode.port.onmessage = function (e) {
      if (document.hidden || blackoutOverlay.style.display === 'flex') return;
      const d = e.data;
      if (d.type !== 'vis') return;
      document.getElementById('vRwm').textContent = (d.rWm || 0).toFixed(2);
      document.getElementById('vComp').textContent = (d.complexityC || 0).toFixed(2);
      document.getElementById('vEps').textContent = (d.distortionEps || 0).toFixed(2);
      document.getElementById('vCka').textContent = (d.ckaFidelity || 0).toFixed(2);
      document.getElementById('vPq').textContent = Math.round((d.phaseQual || 0) * 100) + '%';
      document.getElementById('vFormant').textContent = Math.round(d.formantF1 || 450) + '/' + Math.round(d.formantF2 || 1500);
      document.getElementById('vNote').textContent = Math.round(d.noteHz || 220);
      document.getElementById('vHg').textContent = d.highGammaActive ? ('ON ' + Math.round((d.hgThetaCoh || 0) * 100) + '%') : '250SPS';
      document.getElementById('vRms').textContent = (d.rms || 0).toFixed(1);
      if (window.NeuroVis) window.NeuroVis.updateFromWorklet(d);
      if (debugActive) renderDebugScope(d);
    };
    syncConfig();
  }

  // Verified BLE SPI read/write helpers (unchanged protocol)
  function bytesToHex(b) { let h = ''; for (let i = 0; i < b.length; i++) h += b[i].toString(16).padStart(2, '0'); return h; }
  function hexToBytes(s) { const c = String(s).replace(/[^0-9a-fA-F]/g, ''), o = new Uint8Array(c.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(c.substr(i * 2, 2), 16); return o; }
  async function writeCmdRaw(u8) {
    const p = getCapPlugins();
    if (p && p.BluetoothLe && nativeDeviceId) await p.BluetoothLe.write({ deviceId: nativeDeviceId, service: SERVICE_UUID, characteristic: CMD_UUID, value: bytesToHex(u8) });
    else if (bleCmdChar) await bleCmdChar.writeValue(u8);
  }
  async function readReg(addr) {
    if (!bleCmdChar && !(hasNativeBle() && nativeDeviceId)) return null;
    for (let a = 0; a < 3; a++) {
      const val = await new Promise(async (res) => {
        pendingReadResolve = res;
        try { await writeCmdRaw(new Uint8Array([addr])); setTimeout(() => { if (pendingReadResolve === res) { pendingReadResolve = null; res(null); } }, 450); } catch { res(null); }
      });
      if (val !== null) return val;
      await new Promise((r) => setTimeout(r, 60));
    }
    return null;
  }
  async function writeRegVerified(addr, val, mask = 0xFFFF) {
    for (let a = 0; a < 4; a++) {
      const d = mask !== 0xFFFF ? new Uint8Array([addr, (val >> 8) & 0xFF, val & 0xFF, (mask >> 8) & 0xFF, mask & 0xFF]) : new Uint8Array([addr, (val >> 8) & 0xFF, val & 0xFF]);
      try { await writeCmdRaw(d); await new Promise((r) => setTimeout(r, 85)); const rv = await readReg(addr); if (rv !== null && (rv & mask) === (val & mask)) return { ok: true }; } catch {}
      await new Promise((r) => setTimeout(r, 90));
    }
    return { ok: false };
  }
  async function readAndSyncActualHardwareState() {
    const r03 = await readReg(0x03), r04 = await readReg(0x04), r05 = await readReg(0x05), r08 = await readReg(0x08), r09 = await readReg(0x09);
    if (r03 === null || r04 === null || r05 === null || r08 === null || r09 === null) { log('SPI READ ERR'); return false; }
    const spsCode = (r03 & 0x001C) >> 2, g1Code = r04 & 0x0007, dcCode = r08 & 0x000F, muxCode = r09 & 0x0003;
    currentSPS = SPS_MAP[spsCode] || 250; currentPGA = PGA_TABLE[g1Code] || 1; currentDC = dcCode; currentMUX = muxCode;
    document.getElementById('selPGA').value = String(g1Code);
    document.getElementById('selSPS').value = String(spsCode === 6 ? 6 : 7);
    document.getElementById('selMUX').value = String(muxCode);
    document.getElementById('selDCBlock').value = String(dcCode > 0 ? 15 : 0);
    document.getElementById('btnBle').textContent = 'BLE ' + currentPGA + 'x@' + currentSPS;
    syncConfig();
    log('CHIP VERIFIED: PGA=' + currentPGA + 'x SPS=' + currentSPS + 'Hz');
    return true;
  }
  async function writeRequestedHardwareRegisters() {
    if (!bleConnected || isConfiguring) return;
    isConfiguring = true;
    const pgaCode = parseInt(document.getElementById('selPGA').value, 10);
    const spsCode = parseInt(document.getElementById('selSPS').value, 10);
    const muxCode = parseInt(document.getElementById('selMUX').value, 10);
    const dcCode  = parseInt(document.getElementById('selDCBlock').value, 10);
    lastPacketId = -1; droppedPackets = 0; document.getElementById('vDrops').textContent = '0';
    await writeRegVerified(0x03, spsCode << 2, 0x001C);
    await writeRegVerified(0x08, dcCode, 0x000F);
    const pgaVal = (pgaCode << 12) | (pgaCode << 8) | (pgaCode << 4) | pgaCode;
    await writeRegVerified(0x04, pgaVal, 0x7777);
    await writeRegVerified(0x05, pgaVal, 0x7777);
    for (let i = 0; i < 8; i++) await writeRegVerified(0x09 + i * 5, muxCode, 0x0003);
    await readAndSyncActualHardwareState();
    isConfiguring = false;
  }
  function handleIncomingPacket(buf) {
    if (!buf || buf[0] !== 0xA0) return;
    const pktId = buf[1];
    if (lastPacketId !== -1) {
      const diff = (pktId - lastPacketId) & 0xFF;
      if (diff > 1 && diff < 100) { droppedPackets += (diff - 1); if (!document.hidden) document.getElementById('vDrops').textContent = droppedPackets; }
    }
    lastPacketId = pktId;
    const chCount = (buf.length === 51 && buf[50] === 0xC0) ? 16 : ((buf.length === 33 && buf[32] === 0xC0) ? 8 : 0);
    if (!chCount) return;
    const scale = (1.2 / currentPGA / 8388607.0) * 1e6;
    const sample16 = new Float32Array(16);
    for (let i = 0; i < chCount; i++) {
      const st = i < 8 ? (2 + i * 3) : (26 + (i - 8) * 3);
      let v = (buf[st] << 16) | (buf[st + 1] << 8) | buf[st + 2];
      if (v & 0x800000) v -= 0x1000000;
      sample16[i] = v * scale;
    }
    if (workletNode) workletNode.port.postMessage({ type: 'eeg', sample: sample16 });
  }

  document.getElementById('btnBle').onclick = async function () {
    try {
      await ensureAudioEngine(); isSim = false; document.getElementById('btnSim').classList.remove('active');
      if (!navigator.bluetooth) throw new Error('Web Bluetooth not available');
      const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE_UUID] }] });
      const srv = await dev.gatt.connect(), svc = await srv.getPrimaryService(SERVICE_UUID);
      bleDataChar = await svc.getCharacteristic(DATA_UUID); bleCmdChar = await svc.getCharacteristic(CMD_UUID);
      await bleCmdChar.startNotifications();
      bleCmdChar.addEventListener('characteristicvaluechanged', (e) => {
        const v = new DataView(e.target.value.buffer);
        if (v.byteLength === 3 && pendingReadResolve) { pendingReadResolve(v.getUint16(1, false)); pendingReadResolve = null; }
      });
      bleConnected = true;
      await readAndSyncActualHardwareState();
      await bleDataChar.startNotifications();
      bleDataChar.addEventListener('characteristicvaluechanged', (e) => handleIncomingPacket(new Uint8Array(e.target.value.buffer)));
      document.getElementById('btnBle').classList.add('active');
    } catch (err) { bleConnected = false; log('BLE Error: ' + err.message); }
  };

  ['selPGA', 'selSPS', 'selMUX', 'selDCBlock'].forEach((id) => {
    document.getElementById(id).onchange = function () {
      if (bleConnected) writeRequestedHardwareRegisters();
      else if (id === 'selSPS') {
        currentSPS = parseInt(document.getElementById('selSPS').value, 10) === 6 ? 500 : 250;
        syncConfig();
        log('Sim EEG Fs -> ' + currentSPS + ' SPS (105-180Hz ' + (currentSPS >= 500 ? 'ON' : 'OFF') + ')');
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
      log(isSim ? 'BLIND SOLVER LIVE: Sweep "Blind Sim WM Cap" (5%->100%) to hear deficit distortion -> clean heterarchy!' : 'PAUSED');
    } catch (err) { log('Audio Error: ' + err.message); }
  };
  document.getElementById('btnPalette').onclick = function () { if (window.NeuroVis) document.getElementById('btnPalette').textContent = 'PALETTE ' + window.NeuroVis.cyclePalette(); };
  document.getElementById('btnToggleHud').onclick = function () { document.getElementById('hudPanel').classList.toggle('hidden'); };

  document.getElementById('btnAutoC').onclick = function () {
    autoComplexity = !autoComplexity;
    this.classList.toggle('active', autoComplexity);
    this.textContent = '🌀 Auto-C: ' + (autoComplexity ? 'ON' : 'LOCK');
    syncConfig();
  };
  document.getElementById('btnSignCiplv').onclick = function () {
    signMatrix = !signMatrix;
    this.classList.toggle('active', signMatrix);
    this.textContent = '⚡ Sign-ciPLV: ' + (signMatrix ? '1-BIT' : 'OFF');
    syncConfig();
  };
  document.getElementById('btnPresetSim').onclick = function () {
    document.getElementById('rngEegMix').value = '0.00'; document.getElementById('lblEegMix').textContent = '0%';
    this.classList.add('active'); document.getElementById('btnPresetBrain').classList.remove('active');
    syncConfig();
  };
  document.getElementById('btnPresetBrain').onclick = function () {
    document.getElementById('rngEegMix').value = '1.00'; document.getElementById('lblEegMix').textContent = '100%';
    document.getElementById('rngStoch').value = '0.00'; document.getElementById('lblStoch').textContent = '0.00';
    this.classList.add('active'); document.getElementById('btnPresetSim').classList.remove('active');
    syncConfig();
  };

  document.getElementById('selMode').onchange = async function () {
    if (this.value === 'accompaniment' && !micStream) {
      try { await ensureAudioEngine(); micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); audioCtx.createMediaStreamSource(micStream).connect(workletNode); } catch (e) { log('Mic Error: ' + e.message); }
    }
    syncConfig();
  };

  document.getElementById('rngSimCap').oninput = function (e) { document.getElementById('lblSimCap').textContent = Math.round(parseFloat(e.target.value) * 100) + '%'; syncConfig(); };
  document.getElementById('rngCFloor').oninput = function (e) { document.getElementById('lblCFloor').textContent = parseFloat(e.target.value).toFixed(1); syncConfig(); };
  document.getElementById('rngEegMix').oninput = function (e) { document.getElementById('lblEegMix').textContent = Math.round(parseFloat(e.target.value) * 100) + '%'; syncConfig(); };
  document.getElementById('rngStoch').oninput = function (e) { document.getElementById('lblStoch').textContent = parseFloat(e.target.value).toFixed(2); syncConfig(); };
  document.getElementById('rngWet').oninput = function (e) { document.getElementById('lblWet').textContent = parseFloat(e.target.value).toFixed(2); syncConfig(); };
})();
