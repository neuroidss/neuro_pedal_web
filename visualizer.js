window.NeuroVis = (function () {
  const RAW_X16 = [
    10.14,  7.43,  2.75,  2.72, -2.72, -2.75, -7.42, -10.14,
   -10.14, -7.43, -2.75, -2.72,  2.72,  2.75,  7.43,  10.14
  ];
  const RAW_Y16 = [
    -2.72, -7.43, -4.77, -10.15, -10.14, -4.77, -7.42, -2.73,
     2.72,  7.43,  4.76,  10.14,  10.15,  4.77,  7.42,  2.71
  ];
  const SCALE_MM = 0.62 / 10.6;
  const ex16 = new Float32Array(16), ey16 = new Float32Array(16);
  for (let i = 0; i < 16; i++) { ex16[i] = RAW_X16[i] * SCALE_MM; ey16[i] = RAW_Y16[i] * SCALE_MM; }

  const projX = new Float32Array(120), projY = new Float32Array(120);
  let p = 0, normX = 0, normY = 0;
  for (let i = 0; i < 16; i++) {
    for (let j = i + 1; j < 16; j++) {
      const dx = ex16[j] - ex16[i], dy = ey16[j] - ey16[i];
      projX[p] = dx; projY[p] = dy; normX += dx * dx; normY += dy * dy; p++;
    }
  }
  const sx = 2.6 / Math.sqrt(normX), sy = 2.6 / Math.sqrt(normY);
  for (let k = 0; k < 120; k++) { projX[k] *= sx; projY[k] *= sy; }

  function project120(vec) {
    let x = 0, y = 0;
    for (let i = 0; i < 120; i++) { x += projX[i] * vec[i]; y += projY[i] * vec[i]; }
    return [Math.max(-0.52, Math.min(0.52, x)), Math.max(-0.52, Math.min(0.52, y))];
  }

  // Packed GL_R32F texture: 120 cols x 4 rows (row0=amp120, row1=temp120, row2=trail[0..95] + p0..p2 + waves, row3=elec[0..31])
  const TEX_W = 120, TEX_H = 4;
  const texData = new Float32Array(TEX_W * TEX_H);
  for (let i = 0; i < 16; i++) {
    texData[3 * TEX_W + i * 2] = ex16[i];
    texData[3 * TEX_W + i * 2 + 1] = ey16[i];
  }

  const state = {
    paletteMode: 1,
    isLive: false,
    trailPtr: 0,
    p0: [-0.15, -0.1], p1: [0.0, 0.18], p2: [0.18, -0.05],
    waveBeta: [0.12, 0.0], waveFastG: [-0.12, 0.0]
  };

  const canvas = document.getElementById('glCanvas');
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) { console.error('WebGL2 not available'); return { setLive(){}, cyclePalette(){return 1;}, updateFromWorklet(){} }; }

  const vsSrc = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const fsSrc = `#version 300 es
precision highp float;
uniform sampler2D uData;
uniform vec2 uRes;
uniform int uPalette;
out vec4 fragColor;

const vec2 REF_PIN = vec2( 0.3217, 0.0);
const vec2 GND_PIN = vec2(-0.3211, 0.0);

float fetch(int r, int c) { return texelFetch(uData, ivec2(c, r), 0).r; }
vec2 fetchElec(int i) { return vec2(fetch(3, i * 2), fetch(3, i * 2 + 1)); }

vec3 paletteRGB(float val, float temp) {
  float p = clamp(0.5 * (1.0 + temp), 0.0, 1.0);
  if (uPalette == 1) return vec3(val * (0.15 + 0.85 * p), val * (0.85 - 0.25 * abs(p - 0.5)), val * (0.90 - 0.65 * p + 0.35 * p * p * p));
  if (uPalette == 2) return vec3(val * (0.30 + 0.70 * pow(p, 1.5)), val * (0.20 + 0.75 * sin(3.14159265 * p)), val * (1.00 - 0.55 * p));
  return vec3(val * p, val * (0.45 + 0.45 * p), val * (1.0 - 0.65 * p));
}
float segDist2(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / (dot(ab, ab) + 1e-6), 0.0, 1.0);
  vec2 d = (p - a) - t * ab;
  return dot(d, d);
}
float arrowGlow(vec2 uv, vec2 v) {
  float vn = sqrt(dot(v, v) + 1e-8);
  vec2 vend = (v / vn) * (0.30 * tanh(vn * 8.0) + 0.08);
  return max(exp(-segDist2(uv, vec2(0.0), vend) * 2600.0) * 0.85, exp(-dot(uv - vend, uv - vend) * 1600.0) * 1.25);
}

void main() {
  float minDim = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * minDim);
  uv.y = -uv.y;
  float r = length(uv);
  float theta = atan(uv.y, uv.x);

  float webInt = 0.0, webTmp = 0.0;
  if (r < 0.65) {
    int idx = 0;
    for (int i = 0; i < 16; i++) {
      vec2 ei = fetchElec(i);
      for (int j = i + 1; j < 16; j++) {
        float w = fetch(0, idx);
        if (w > 0.02) {
          float m = exp(-segDist2(uv, ei, fetchElec(j)) * 1150.0) * w;
          webInt += m; webTmp += m * fetch(1, idx);
        }
        idx++;
      }
    }
    webTmp /= (webInt + 1e-4);
  }

  float crownInt = 0.0, crownTmp = 0.0;
  if (r >= 0.61 && r < 0.98) {
    for (int d = 0; d < 120; d++) {
      float rayAng = -3.14159265 + (6.2831853 * float(d)) / 120.0;
      float da = sin(0.5 * (theta - rayAng));
      float rayLen = 0.05 + 0.26 * clamp(fetch(0, d) * 0.65, 0.0, 1.0);
      float c = exp(-(da * da) * 950.0) / (1.0 + exp(-((rayLen - (r - 0.63)) * 55.0)));
      crownInt += c; crownTmp += c * fetch(1, d);
    }
    crownTmp /= (crownInt + 1e-4);
  }

  float elGlow = 0.0;
  for (int i = 0; i < 16; i++) { vec2 de = uv - fetchElec(i); elGlow = max(elGlow, exp(-dot(de, de) * 1900.0)); }
  vec2 p0 = vec2(fetch(2, 96), fetch(2, 97));
  vec2 p1 = vec2(fetch(2, 98), fetch(2, 99));
  vec2 p2 = vec2(fetch(2, 100), fetch(2, 101));
  vec2 wB = vec2(fetch(2, 102), fetch(2, 103));
  vec2 wG = vec2(fetch(2, 104), fetch(2, 105));

  float arcGlow = 0.0, trailGlow = 0.0;
  if (r < 0.64) {
    for (int k = 0; k < 28; k++) {
      float t = float(k) / 27.0, omt = 1.0 - t;
      vec2 db = uv - (omt * omt * p0 + 2.0 * omt * t * p1 + t * t * p2);
      arcGlow = max(arcGlow, exp(-dot(db, db) * 2200.0));
    }
    for (int k = 0; k < 48; k += 2) {
      vec2 dt = uv - vec2(fetch(2, k * 2), fetch(2, k * 2 + 1));
      trailGlow += exp(-dot(dt, dt) * 2800.0);
    }
    trailGlow *= 0.28;
  }

  float wbGlow = (r < 0.55) ? arrowGlow(uv, wB) : 0.0;
  float wgGlow = (r < 0.55) ? arrowGlow(uv, wG) : 0.0;
  vec3 col = vec3(0.018, 0.020, 0.032)
    + paletteRGB(webInt * 0.52, webTmp)
    + paletteRGB(crownInt * 0.85, crownTmp)
    + vec3(1.0, 0.85, 0.25) * arcGlow
    + vec3(0.25, 0.85, 1.0) * trailGlow
    + vec3(1.0, 0.22, 0.35) * wbGlow
    + vec3(0.15, 0.95, 0.85) * wgGlow
    + vec3(1.0, 0.25, 0.12) * exp(-dot(uv - REF_PIN, uv - REF_PIN) * 1400.0)
    + vec3(0.15, 1.0, 0.45) * exp(-dot(uv - GND_PIN, uv - GND_PIN) * 1400.0)
    + vec3(1.2, 0.22, 0.88) * exp(-dot(uv - p2, uv - p2) * 1700.0)
    + vec3(0.12, 0.82, 1.2) * exp(-dot(uv - p0, uv - p0) * 2100.0)
    + vec3(0.75) * elGlow
    + vec3(0.50) * exp(-((r - 0.635) * (r - 0.635)) * 5500.0) * 0.25;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('Shader error:', gl.getShaderInfoLog(s));
    return s;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('WebGL2 LINK_STATUS failed:', gl.getProgramInfoLog(prog));
    return { setLive(){}, cyclePalette(){return 1;}, updateFromWorklet(){} };
  }
  gl.useProgram(prog);

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  // Create GL_R32F Data Texture (ZERO uniform overflow on Adreno/Mali!)
  const dataTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, dataTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, TEX_W, TEX_H, 0, gl.RED, gl.FLOAT, texData);

  const uData = gl.getUniformLocation(prog, 'uData');
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uPalette = gl.getUniformLocation(prog, 'uPalette');
  gl.uniform1i(uData, 0);

  function renderLoop(t) {
    requestAnimationFrame(renderLoop);
    if (document.hidden) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5); // Thermal-safe mobile cap
    const w = Math.floor(window.innerWidth * dpr), h = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }

    if (!state.isLive) {
      const sec = t * 0.001;
      for (let d = 0; d < 120; d++) {
        texData[d] = 0.25 + 0.55 * Math.pow(Math.max(0, Math.sin(d * 0.17 + sec * 2.1)), 3.0);
        texData[TEX_W + d] = Math.sin(d * 0.09 - sec * 1.3);
      }
      state.p0 = [0.28 * Math.cos(sec), 0.28 * Math.sin(sec)];
      state.p1 = [0.35 * Math.cos(sec + 1.1), 0.35 * Math.sin(sec + 1.1)];
      state.p2 = [0.28 * Math.cos(sec + 2.2), 0.28 * Math.sin(sec + 2.2)];
      state.waveBeta = [Math.cos(sec * 0.7) * 0.15, Math.sin(sec * 0.7) * 0.15];
      state.waveFastG = [-Math.cos(sec * 0.7 + 0.3) * 0.15, -Math.sin(sec * 0.7 + 0.3) * 0.15];
    }

    texData[2 * TEX_W + 96] = state.p0[0]; texData[2 * TEX_W + 97] = state.p0[1];
    texData[2 * TEX_W + 98] = state.p1[0]; texData[2 * TEX_W + 99] = state.p1[1];
    texData[2 * TEX_W + 100] = state.p2[0]; texData[2 * TEX_W + 101] = state.p2[1];
    texData[2 * TEX_W + 102] = state.waveBeta[0]; texData[2 * TEX_W + 103] = state.waveBeta[1];
    texData[2 * TEX_W + 104] = state.waveFastG[0]; texData[2 * TEX_W + 105] = state.waveFastG[1];

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, dataTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, TEX_H, gl.RED, gl.FLOAT, texData);
    gl.uniform2f(uRes, w, h);
    gl.uniform1i(uPalette, state.paletteMode);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  requestAnimationFrame(renderLoop);

  return {
    setLive: function (live) { state.isLive = !!live; },
    cyclePalette: function () { state.paletteMode = (state.paletteMode % 3) + 1; return state.paletteMode; },
    updateFromWorklet: function (d) {
      state.isLive = true;
      if (document.hidden) return;
      for (let i = 0; i < 120; i++) {
        texData[i] = Math.min(2.5, d.amp120[i]);
        texData[TEX_W + i] = d.temp120[i];
      }
      state.p0 = project120(d.zPast);
      state.p1 = project120(d.zNow);
      state.p2 = project120(d.zFut);
      if (d.waveBeta) state.waveBeta = d.waveBeta;
      if (d.waveFastG) state.waveFastG = d.waveFastG;
      const sPt = project120(d.s120);
      texData[2 * TEX_W + state.trailPtr * 2] = sPt[0];
      texData[2 * TEX_W + state.trailPtr * 2 + 1] = sPt[1];
      state.trailPtr = (state.trailPtr + 1) % 48;
    }
  };
})();
