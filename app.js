(function () {
  const SERVICE_UUID = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
  const DATA_UUID    = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
  const CMD_UUID     = "c0de0001-36e1-4688-b7f5-ea07361b26a8";

  const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  let audioCtx = null;
  let workletNode = null;
  let micStream = null;

  // Web-BLE & Native-BLE state
  let bleDataChar = null;
  let bleCmdChar = null;
  let nativeBle = null;
  let nativeDeviceId = null;

  let bleConnected = false;
  let isConfiguring = false;
  let isSim = false;
  let currentPGA = 32;
  let currentSPS = 250;
  let lastPacketId = -1;
  let droppedPackets = 0;
  let pendingReadResolve = null;
  let wakeLock = null;

  const logEl = document.getElementById('logLine');
  function log(msg) {
    if (!document.hidden) {
      logEl.textContent = msg;
    }
  }

  // Кнопка OLED-затемнения экрана (для браузера и экономии батареи)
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

  async function requestWakeLock() {
    if ('wakeLock' in navigator && !wakeLock) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', function () { wakeLock = null; });
      } catch (e) {}
    }
  }

  async function startNativeForegroundService() {
    if (!isNative || !window.Capacitor || !window.Capacitor.Plugins) return;
    const FGS = window.Capacitor.Plugins.ForegroundService;
    if (!FGS) return;
    try {
      if (FGS.requestPermissions) {
        await FGS.requestPermissions();
      }
      if (FGS.createNotificationChannel) {
        await FGS.createNotificationChannel({
          id: 'neuropedal_live',
          name: 'NeuroPedal 23,040-D Live',
          description: 'Background EEG BLE & Real-Time Audio Engine',
          importance: 2
        });
      }
      await FGS.startForegroundService({
        id: 23040,
        title: 'NeuroPedal 23,040-D Active',
        body: 'Streaming FreeEEG16 & synthesizing closed-loop audio',
        smallIcon: 'ic_launcher',
        notificationChannelId: 'neuropedal_live',
        serviceType: 16 // connectedDevice (Android 14+)
      });
    } catch (e) {
      console.warn('ForegroundService note:', e);
    }
  }

  function setHwControlsDisabled(disabled) {
    document.getElementById('selPGA').disabled = disabled;
    document.getElementById('selSPS').disabled = disabled;
  }

  function updateMediaSessionState() {
    if (!('mediaSession' in navigator)) return;
    const active = (bleConnected || isSim) && audioCtx && audioCtx.state === 'running';
    navigator.mediaSession.playbackState = active ? 'playing' : 'paused';
  }

  async function ensureAudioEngine() {
    await requestWakeLock();
    if (isNative) {
      await startNativeForegroundService();
    }
    if (audioCtx) {
      if (audioCtx.state !== 'running') {
        await audioCtx.resume();
      }
      updateMediaSessionState();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx({
      sampleRate: 48000,
      latencyHint: 'interactive'
    });
    await audioCtx.audioWorklet.addModule('worklet.js');
    workletNode = new AudioWorkletNode(audioCtx, 'neuro-pedal-worklet', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2]
    });
    workletNode.connect(audioCtx.destination);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'NeuroPedal 23,040-D Live',
        artist: 'FreeEEG16-alpha2 Cortical Synth',
        album: 'Closed-Loop Neurofeedback'
      });
      navigator.mediaSession.setActionHandler('play', async function () {
        if (audioCtx && audioCtx.state !== 'running') await audioCtx.resume();
        updateMediaSessionState();
      });
      navigator.mediaSession.setActionHandler('pause', async function () {
        if (audioCtx && audioCtx.state === 'running') await audioCtx.suspend();
        updateMediaSessionState();
      });
    }

    document.addEventListener('visibilitychange', async function () {
      const isBlackout = blackoutOverlay.style.display === 'flex';
      if (workletNode) {
        workletNode.port.postMessage({ type: 'vis_active', active: !document.hidden && !isBlackout });
      }
      if (!document.hidden) {
        await requestWakeLock();
      }
      if (audioCtx && audioCtx.state !== 'running' && (bleConnected || isSim)) {
        try { await audioCtx.resume(); } catch (e) {}
      }
      updateMediaSessionState();
    });

    workletNode.port.onmessage = function (e) {
      if (document.hidden || blackoutOverlay.style.display === 'flex') return;
      const d = e.data;
      if (d.type !== 'vis') return;
      document.getElementById('vRdl').textContent = d.rDl.toFixed(2);
      document.getElementById('vBpm').textContent = (d.dlHz * 60).toFixed(1);
      document.getElementById('vRth').textContent = d.rTh.toFixed(2);
      document.getElementById('vGate').textContent = d.gate.toFixed(2);
      document.getElementById('vRms').textContent = d.rms.toFixed(1);
      document.getElementById('vChord').textContent = d.chordNorm.toFixed(2);
      document.getElementById('vSag').textContent = d.sagNorm.toFixed(2);
      document.getElementById('vTemp').textContent = (d.tempMean >= 0 ? '+' : '') + d.tempMean.toFixed(2);

      if (window.NeuroVis) {
        window.NeuroVis.updateFromWorklet(d);
      }
    };

    syncConfig();
  }

  function syncConfig() {
    if (!workletNode) return;
    workletNode.port.postMessage({
      type: 'cfg',
      mode: document.getElementById('selMode').value,
      style: document.getElementById('selStyle').value,
      styleAssist: parseFloat(document.getElementById('rngAssist').value),
      wetMix: parseFloat(document.getElementById('rngWet').value),
      useSim: isSim,
      eegFs: currentSPS
    });
    updateMediaSessionState();
  }

  // === УНИВЕРСАЛЬНЫЙ ТРАНСПОРТ SPI (WEB-BLE ИЛИ NATIVE CAPACITOR BLE) ===
  function bytesToHex(bytes) {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function hexToBytes(hexStr) {
    const clean = hexStr.replace(/[^0-9a-fA-F]/g, '');
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.substr(i * 2, 2), 16);
    }
    return out;
  }

  async function writeCmdRaw(uint8Arr) {
    if (isNative && nativeBle && nativeDeviceId) {
      await nativeBle.write({
        deviceId: nativeDeviceId,
        service: SERVICE_UUID,
        characteristic: CMD_UUID,
        value: bytesToHex(uint8Arr)
      });
    } else if (bleCmdChar) {
      await bleCmdChar.writeValue(uint8Arr);
    }
  }

  async function readReg(addr) {
    if (!bleCmdChar && !(isNative && nativeBle && nativeDeviceId)) return null;
    return new Promise(async function (resolve) {
      pendingReadResolve = resolve;
      try {
        await writeCmdRaw(new Uint8Array([addr]));
        setTimeout(function () {
          if (pendingReadResolve === resolve) {
            pendingReadResolve = null;
            resolve(null);
          }
        }, 450);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function writeRegVerified(addr, val, mask) {
    if (mask === undefined) mask = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const data = mask !== null
        ? new Uint8Array([addr, (val >> 8) & 0xFF, val & 0xFF, (mask >> 8) & 0xFF, mask & 0xFF])
        : new Uint8Array([addr, (val >> 8) & 0xFF, val & 0xFF]);
      try {
        await writeCmdRaw(data);
        await new Promise(function (r) { setTimeout(r, 70); });
        const readVal = await readReg(addr);
        if (readVal === null) throw new Error('Timeout');
        const expected = mask !== null ? (val & mask) : val;
        const actual = mask !== null ? (readVal & mask) : readVal;
        if (actual === expected) return true;
      } catch (e) {}
      await new Promise(function (r) { setTimeout(r, 80); });
    }
    return false;
  }

  async function applyHardwareRegisters(applyAll) {
    if (!bleConnected || isConfiguring) return;
    isConfiguring = true;
    setHwControlsDisabled(true);

    const pgaCode = parseInt(document.getElementById('selPGA').value, 10);
    const spsCode = parseInt(document.getElementById('selSPS').value, 10);
    const newPGA = [1, 2, 4, 8, 16, 32, 64, 128][pgaCode];
    const newSPS = spsCode === 6 ? 500 : 250;

    lastPacketId = -1;
    droppedPackets = 0;
    document.getElementById('vDrops').textContent = '0';

    if (applyAll || newSPS !== currentSPS) {

log('Writing SPS=' + newSPS + ' Hz (reg 0x03)...');
await writeRegVerified(0x03, spsCode << 2, 0x001C);
currentSPS = newSPS;
}
if (applyAll) {
await writeRegVerified(0x08, 15, 0x000F);
}
if (applyAll || newPGA !== currentPGA) {
log('Writing PGA=' + newPGA + 'x (regs 0x04, 0x05)...');
const pgaVal = (pgaCode << 12) | (pgaCode << 8) | (pgaCode << 4) | pgaCode;
await writeRegVerified(0x04, pgaVal);
await writeRegVerified(0x05, pgaVal);
currentPGA = newPGA;
}
syncConfig();
document.getElementById('btnBle').textContent = 'BLE ' + currentPGA + 'x@' + currentSPS;
log('LIVE: 16CH @ ' + currentSPS + ' SPS | PGA ' + currentPGA + 'x -> 23,040-D WM');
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
if (!document.hidden && blackoutOverlay.style.display !== 'flex') {
document.getElementById('vDrops').textContent = droppedPackets;
}
}
}
lastPacketId = pktId;
let chCount = 0;
if (buf.length === 51 && buf[50] === 0xC0) chCount = 16;
else if (buf.length === 33 && buf[32] === 0xC0) chCount = 8;
else return;
const scale = (1.2 / currentPGA / 8388607.0) * 1e6;
const sample16 = new Float32Array(16);
for (let i = 0; i < chCount; i++) {
const start = i < 8 ? (2 + i * 3) : (26 + (i - 8) * 3);
let val = (buf[start] << 16) | (buf[start + 1] << 8) | buf[start + 2];
if (val & 0x800000) val -= 0x1000000;
sample16[i] = val * scale;
}
if (workletNode) {
workletNode.port.postMessage({ type: 'eeg', sample: sample16 });
}
}
// === ПОДКЛЮЧЕНИЕ BLE (АВТОВЫБОР NATIVE APK ИЛИ WEB-BLE) ===
document.getElementById('btnBle').onclick = async function () {
try {
await ensureAudioEngine();
isSim = false;
document.getElementById('btnSim').classList.remove('active');
if (isNative) {
nativeBle = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.BluetoothLe;
if (!nativeBle) {
throw new Error('Native BluetoothLe plugin not found in APK');
}
log('Initializing Native Android BLE...');
await nativeBle.initialize({ androidNeverForLocation: true });
const dev = await nativeBle.requestDevice({
services: [SERVICE_UUID]
});
nativeDeviceId = dev.deviceId;
log('Connecting to ' + (dev.name || nativeDeviceId) + '...');
await nativeBle.connect({
deviceId: nativeDeviceId,
onDisconnect: function () {
bleConnected = false;
document.getElementById('btnBle').classList.remove('active');
document.getElementById('btnBle').textContent = '1. CONNECT BLE + AUDIO';
log('BLE Disconnected');
}
});
// Запрашиваем минимальный интервал опроса BLE (7.5 мс) для работы без потерь
if (nativeBle.requestConnectionPriority) {
try {
await nativeBle.requestConnectionPriority({
deviceId: nativeDeviceId,
connectionPriority: 1 // CONNECTION_PRIORITY_HIGH
});
} catch (e) {}
}
await nativeBle.startNotifications({
deviceId: nativeDeviceId,
service: SERVICE_UUID,
characteristic: CMD_UUID
});
nativeBle.addListener('notification|' + nativeDeviceId + '|' + SERVICE_UUID + '|' + CMD_UUID, function (res) {
const bytes = hexToBytes(res.value);
if (bytes.length === 3 && pendingReadResolve) {
const val16 = (bytes[1] << 8) | bytes[2];
pendingReadResolve(val16);
pendingReadResolve = null;
}
});
bleConnected = true;
await applyHardwareRegisters(true);
await nativeBle.startNotifications({
deviceId: nativeDeviceId,
service: SERVICE_UUID,
characteristic: DATA_UUID
});
nativeBle.addListener('notification|' + nativeDeviceId + '|' + SERVICE_UUID + '|' + DATA_UUID, function (res) {
handleIncomingPacket(hexToBytes(res.value));
});
document.getElementById('btnBle').classList.add('active');
return;
}
// === ВЕТКА ОБЫЧНОГО БРАУЗЕРА (WEB-BLE) ===
if (!navigator.bluetooth) {
throw new Error('Web Bluetooth not supported in this browser');
}
log('Scanning Web-BLE for FreeEEG16...');
const device = await navigator.bluetooth.requestDevice({
filters: [{ services: [SERVICE_UUID] }]
});
const server = await device.gatt.connect();
const service = await server.getPrimaryService(SERVICE_UUID);
bleDataChar = await service.getCharacteristic(DATA_UUID);
bleCmdChar = await service.getCharacteristic(CMD_UUID);
await bleCmdChar.startNotifications();
bleCmdChar.addEventListener('characteristicvaluechanged', function (e) {
const v = new DataView(e.target.value.buffer);
if (v.byteLength === 3 && pendingReadResolve) {
pendingReadResolve(v.getUint16(1, false));
pendingReadResolve = null;
}
});
bleConnected = true;
await applyHardwareRegisters(true);
await bleDataChar.startNotifications();
bleDataChar.addEventListener('characteristicvaluechanged', function (e) {
handleIncomingPacket(new Uint8Array(e.target.value.buffer));
});
document.getElementById('btnBle').classList.add('active');
} catch (err) {
bleConnected = false;
isConfiguring = false;
setHwControlsDisabled(false);
log('BLE Error: ' + (err && err.message ? err.message : String(err)));
}
};
document.getElementById('selPGA').onchange = function () {
const pgaCode = parseInt(document.getElementById('selPGA').value, 10);
currentPGA = [1, 2, 4, 8, 16, 32, 64, 128][pgaCode];
if (bleConnected) applyHardwareRegisters(false);
};
document.getElementById('selSPS').onchange = function () {
const spsCode = parseInt(document.getElementById('selSPS').value, 10);
currentSPS = spsCode === 6 ? 500 : 250;
if (bleConnected) applyHardwareRegisters(false);
else syncConfig();
};
document.getElementById('btnSim').onclick = async function () {
try {
await ensureAudioEngine();
isSim = !isSim;
document.getElementById('btnSim').classList.toggle('active', isSim);
if (window.NeuroVis) window.NeuroVis.setLive(isSim || bleConnected);
syncConfig();
log(isSim ? 'DEMO SIM ACTIVE (' + currentSPS + ' SPS): 6-band + Ripple EEG -> 120-D Audio' : 'DEMO SIM PAUSED');
} catch (err) {
log('Audio Error: ' + err.message);
}
};
document.getElementById('btnPalette').onclick = function () {
if (!window.NeuroVis) return;
const p = window.NeuroVis.cyclePalette();
document.getElementById('btnPalette').textContent = 'PALETTE ' + p;
};
document.getElementById('btnToggleHud').onclick = function () {
document.getElementById('hudPanel').classList.toggle('hidden');
};
document.getElementById('selMode').onchange = async function () {
const mode = document.getElementById('selMode').value;
if (mode === 'accompaniment' && !micStream) {
try {
await ensureAudioEngine();
micStream = await navigator.mediaDevices.getUserMedia({
audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
});
const src = audioCtx.createMediaStreamSource(micStream);
src.connect(workletNode);
log('Microphone connected for 120-D Semantic Accompaniment!');
} catch (e) {
log('Mic access denied: ' + e.message);
}
}
syncConfig();
};
document.getElementById('selStyle').onchange = syncConfig;
document.getElementById('rngAssist').oninput = function (e) {
document.getElementById('lblAssist').textContent = parseFloat(e.target.value).toFixed(2);
syncConfig();
};
document.getElementById('rngWet').oninput = function (e) {
document.getElementById('lblWet').textContent = parseFloat(e.target.value).toFixed(2);
syncConfig();
};
})();
