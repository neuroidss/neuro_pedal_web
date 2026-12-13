# 🧠 NeuroPedal Web — Zero-Install Holographic 120-D Pure-Phase Working Memory & Psytrance Engine

### Browser-Native & Android APK Pure-Phase `ciPLV` Working Memory Core (`64 Continuous FIFO Slots × 120 Dipoles × 7 Bands up to 180 Hz @ 500 SPS`), Laminar Predictive Routing (`Hawkins TBT 2.0 + Miller WM 2.0`), 1-Bit Sign-Matrix `ciPLV` (Bruña 2018), Dense Givens-Orthogonal Holographic `Q_120x120` Projection (Zero Dipole Slicing), Symmetric `Human ↔ Simulator` Control, Clean PolyBLEP Psytrance / Clockless Generator / Mic Duet (`124–164 BPM`), 32-Band Orthonormal Spectral Noise Basis, Texture-Packed Mobile WebGL2 (`GL_R32F`), and Verified `FreeEEG16-alpha2` Web-BLE / Capacitor BLE

[![Live Demo](https://img.shields.io/badge/Live_App-Launch_NeuroPedal_Web-2ee6a6?style=for-the-badge)](https://neuroidss.github.io/neuro_pedal_web/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg?style=for-the-badge)](https://www.gnu.org/licenses/agpl-3.0)
[![Web-BLE](https://img.shields.io/badge/API-Web_Bluetooth_%7C_Capacitor_BLE_%7C_AudioWorklet-0284c7?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API)
[![WebGL2](https://img.shields.io/badge/GPU-WebGL2_R32F_Texture_(3_Uniforms)-f5b041?style=for-the-badge)](https://www.khronos.org/webgl/)

[![DOI:10.1088/1741-2552/aacfe4](https://img.shields.io/badge/DOI-10.1088%2F1741--2552%2Faacfe4-yellow.svg)](https://doi.org/10.1088/1741-2552/aacfe4)
[![DOI:10.48550/arXiv.2507.05888](https://img.shields.io/badge/DOI-10.48550%2FarXiv.2507.05888-red.svg)](https://doi.org/10.48550/arXiv.2507.05888)
[![DOI:10.1016/j.neuron.2013.03.007](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2013.03.007-blue.svg)](https://doi.org/10.1016/j.neuron.2013.03.007)
[![DOI:10.1016/j.neuron.2018.09.023](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2018.09.023-purple.svg)](https://doi.org/10.1016/j.neuron.2018.09.023)
[![DOI:10.1016/j.neuron.2014.03.013](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2014.03.013-orange.svg)](https://doi.org/10.1016/j.neuron.2014.03.013)
[![DOI:10.1038/nature13665](https://img.shields.io/badge/DOI-10.1038%2Fnature13665-brightgreen.svg)](https://doi.org/10.1038/nature13665)
[![DOI:10.1016/j.neuroimage.2025.121437](https://img.shields.io/badge/DOI-10.1016%2Fj.neuroimage.2025.121437-ff6b6b.svg)](https://doi.org/10.1016/j.neuroimage.2025.121437)

---

## 🌐 Live Interactive App & Verified Android APK

👉 **[Launch NeuroPedal Web](https://neuroidss.github.io/neuro_pedal_web/)**

* **No EEG hardware required to test:** Tap **`DEMO SIM (PLAY)`** to hear the holographic 120-D Working Memory solver steer the live synthesizer (`Psytrance`, clockless `Generator`, or `Mic Duet`). Sweep **`🧬 Blind Sim WM Cap`** (`5% → 100%`) to hear how geodesic radius & cognitive breadth expand the musical structure, toggle **`⚡ Sign-ciPLV: 1-BIT`** to test Bruña's 1-bit sign-matrix `ciPLV`, switch **`500 SPS (180Hz)`**, tap **`OLED`** for screen-off battery saving, or open **`DEBUG`** to inspect the unclipped 16-channel oscilloscope, 8 live manifold axes, and 6 pure-phase unit-circle band waves.
* **With `FreeEEG16-alpha2` hardware:** Tap **`1. CONNECT BLE + AUDIO`** in Chrome (Desktop / Android), the SLSA-attested Android APK release (with native BLE + `ForegroundService` + `PARTIAL_WAKE_LOCK` for screen-off execution), or Bluefy (iOS) to verify actual `ADS131M08` silicon registers (`PGA`, `SPS`, `MUX`, `DCBlk`) and stream unaltered 24-bit 16-channel EEG directly into the Zero-GC `AudioWorklet`.

---

## 📑 Table of Contents
1. [Core Architecture & Scientific Invariants](#1-core-architecture--scientific-invariants)
2. [Zero-Build Modular File Layout](#2-zero-build-modular-file-layout)
3. [Pure-Phase Core: 7 Bands (`1.1–180 Hz`), Laminar Predictive Routing, Sign-Matrix `ciPLV` & 64-Slot River](#3-pure-phase-core-7-bands-11180-hz-laminar-predictive-routing-sign-matrix-ciplv--64-slot-river)
4. [Holographic Full-120D Givens-Orthogonal Synthesis (`124–164 BPM`, Zero Slices, Zero Fluff)](#4-holographic-full-120d-givens-orthogonal-synthesis-124164-bpm-zero-slices-zero-fluff)
5. [Mobile-Safe `GL_R32F` WebGL2 Mandala & Unclipped 16-CH `DEBUG` Bench](#5-mobile-safe-gl_r32f-webgl2-mandala--unclipped-16-ch-debug-bench)
6. [Hardware Protocol (`FreeEEG16-alpha2` Web-BLE, Verified SPI & Android APK)](#6-hardware-protocol-freeeeg16-alpha2-web-ble-verified-spi--android-apk)
7. [Local Development & Related Ecosystem](#7-local-development--related-ecosystem)
8. [License & Scientific References](#8-license--scientific-references)

---

## 1. Core Architecture & Scientific Invariants

**NeuroPedal Web** runs a real-time **holographic 120-D pure-phase Working Memory engine and synthesizer** 100% locally in the browser (**Web Bluetooth / Capacitor BLE**, **Zero-GC AudioWorklet**, and **WebGL2**) with zero backend servers and zero build steps:

1. **100% Pure-Phase Coherence (`ciPLV`) — Zero Amplitude Gating:**
   Every resonator output is normalized onto the unit circle $P = Z/|Z|$ (or 1-bit quadrant signs in `Sign-ciPLV` mode). Zero scalar amplitudes ($\mu\text{V}$) or band-power thresholds ever drive the synthesizer.
2. **Holographic Full-120D Projections (`Q_120x120`) — Zero Dipole Slicing:**
   All control coordinates pass through a dense orthonormal matrix $Q_{120\times 120}$ constructed via 6-stride Givens rotations over the physical 26-mm Hodge basis (`buildHodge26mmBasis`), ensuring every musical parameter integrates **all 120 dipoles** of the ~4,000-macrocolumn patch simultaneously with exact metric isometry ($\|Qx\| = \|x\|$).
3. **Exact `Human ↔ Simulator` Symmetry (`sblendSlots`):**
   Both the live human brain (`WMCore`) and the autonomous 32-timescale navigator (`BlindHeterarchySolver`) emit the **exact same `[64 × 120]` continuous pure-phase FIFO river** on $\mathbb{S}^{119}$, blended via radius-preserving per-slot SLERP (`0% → 100%`) with zero simulator cheats and zero user handicaps.
4. **Zero-GC Real-Time AudioWorklet & Mobile Thermal Discipline:**
   Every buffer inside `worklet.js`, `wm_core.js`, `wm_emulator.js`, and `noise_basis.js` is pre-allocated at construction time (zero per-block heap allocations). `visualizer.js` caps `dpr <= 1.5`, packs all GPU data into a single `120 × 4` `GL_R32F` texture, and suspends rendering cleanly in OLED blackout mode.

---

## 2. Zero-Build Modular File Layout

| File | Role | Thread |
| :--- | :--- | :--- |
| **`index.html`** | Mobile-first HUD, live telemetry (`R_WM`, `Complexity C`, `Distortion ε`, `CKA`, `PhaseQ`, `F1/F2`, `Note`, `105-180Hz`, `RMS`, `Drops`), hardware selectors (`PGA`, `250/500 SPS`, `MUX`, `DCBlk`), toggles (`Auto-C`, `Sign-ciPLV`, `OLED`, `DEBUG`), and live sliders (`Blind Sim WM Cap`, `Complexity Floor`, `Sim ↔ Brain`, `Stoch ↔ WM(0)`, `Wet`). | Main UI |
| **`wm_core.js`** | **`WMCore`**: Preserves unaltered 24-bit ADC signal (`lastRaw16`, `chSat16`), causal 50/100 Hz Notch, 56-resonator **7-band pure-phase `ciPLV`** (Bands 0–5: `1.1–99 Hz`; Band 6: `108–180 Hz @ 500 SPS` with pure-phase Theta-locking), toggleable **1-bit Sign-Matrix `ciPLV`**, **Laminar Predictive Routing** (`predDown120` ↓ / `aUp` ↑ gated by Beta/Gamma push-pull), **64-slot continuous FIFO river (`32 slots/s = 2.0 s`)**, physical 26-mm Hodge basis, and pure-phase velocity consistency $R_{\text{WM}}$. | `AudioWorklet` (ES Module, Zero-GC) |
| **`wm_emulator.js`** | **`buildHolographicOrth120`** (dense Givens-orthogonal $Q_{120\times 120}$), **`BlindHeterarchySolver`** (32 incommensurate timescales from `40 s` sentences down to `0.145 s` strokes with burst-gated parent-child coupling), and **`PsytranceHeterarchyWorld`**. | `AudioWorklet` (ES Module, Zero-GC) |
| **`noise_basis.js`** | **`SpectralStochasticBasisWeb`**: 32 disjoint high-frequency spectral noise strips (`2.4–16.5 kHz`) + orthonormal `32×120` Hodge Curl/Ripple projection (`P_32x120`) + spherical `Stochastic ↔ 120-D WM` replacer (`0%` PRNG at `stochastic = 0.0`). | `AudioWorklet` (ES Module, Zero-GC) |
| **`worklet.js`** | **`NeuroPedalWorklet`**: Radius-preserving per-slot SLERP, exponential causal multiscale windows (`wSent64`, `wWord64`, `wLett64`) + step-indexed river geometry projected through `Q_120x120`, and clean PolyBLEP/SVF synthesis (`psytrance`, clockless `generator`, `accompaniment` Mic Duet). | `AudioWorkletProcessor` (Zero-GC) |
| **`visualizer.js`** | Physical 26-mm `FreeEEG16-alpha2` projection (`16 active + REF + GND`) rendered via a **texture-packed `120 × 4` `GL_R32F` WebGL2 shader** (`3` uniforms total — full mobile Adreno/Mali/Apple GPU compatibility + `LINK_STATUS` check). | GPU (60 FPS) |
| **`app.js`** | Web Bluetooth & Capacitor Native BLE driver, **verified `ADS131M08` SPI register readback**, **`DEBUG` 16-CH Unclipped Oscilloscope + 8 Manifold Axes + 6 Pure-Phase Waves**, and double-tap OLED blackout power-save mode. | Main UI |
| **`.github/workflows/build-android.yml`** | Automated reproducible Capacitor Android APK build with `ForegroundService`, `PARTIAL_WAKE_LOCK` for screen-off execution, and SLSA cryptographic provenance attestation. | GitHub CI |

---

## 3. Pure-Phase Core: 7 Bands (`1.1–180 Hz`), Laminar Predictive Routing, Sign-Matrix `ciPLV` & 64-Slot River

1. **Laminar Predictive Routing (`wm_core.js`):**
   - **Top-Down Prediction (`predDown120`):** Deep/slow rhythms (`Delta + Theta + Alpha/Beta + SlowG`) form the stable top-down prediction stencil.
   - **Bottom-Up Anomaly (`aUp = uFast − 0.55 · predDown120`):** Superficial fast rhythms (`FastG + 90 Hz Ripple + 108–180 Hz HighG`) emit only the prediction violation, gated by the **Miller WM 2.0 Beta/Gamma push-pull** (`bgGate`).
   - **Continuous 64-Slot FIFO River (`32 slots/s = 2.0 s`):** Flows cleanly without numerical diffusion or artificial 4-slot bottlenecks.
2. **Band 6 (`108–180 Hz` @ `500 SPS`) with Pure-Phase Theta-Locking:**
   Automatically activates when `500 SPS` is selected, using a short `22 ms` window gated strictly by **pure-phase locking to Theta (`4–8 Hz`)** (*Canolty et al., 2006*) to isolate neural high-gamma from uncorrelated EMG.
3. **1-Bit Sign-Matrix `ciPLV` (`⚡ Sign-ciPLV: 1-BIT`):**
   Replaces continuous unit-circle phases with 1-bit quadrant signs ($\pm 1/\sqrt{2}$, *Bruña et al., 2018*), verifying multiplier-free FPGA parity live in the browser.
4. **Noise-Immune Pure-Phase $R_{\text{WM}}$:**
   Computed from orthogonal Gram rank × log-SNR of **temporal phase-velocity consistency** (`phaseConsistency`), preventing white noise or EMG from inflating capacity.

---

## 4. Holographic Full-120D Givens-Orthogonal Synthesis (`124–164 BPM`, Zero Slices, Zero Fluff)

Using exponential causal windows across the 64-slot river (`wSent64` $\tau=36$, `wWord64` $\tau=10$, `wLett64` $\tau=2.2$) plus **step-indexed river geometry** (`mStep120`, `stepEnergy`, `stepMotion`) projected through dense orthonormal `Q_120x120`:

* **Geodesic Complexity Radius (`c_R`, `s_R`):** Smoothly scales musical breadth from a tight, punchy core groove (`SimCap = 5%`) to full multi-scale psychedelic expressivity (`SimCap = 100%`) across **124–164 BPM**, **5 unified roots (`F#1..A#1`)**, and **5 exotic scales** (`Hijaz`, `Phrygian Dark`, `Hungarian Minor`, `Hirajoshi`, `Dorian`).
* **Step-Indexed Holistic Rhythm Section:** Kick (pitch-sweep, click, decay & motion-triggered beat-4 double-kick), PolyBLEP Saw + Sub Bass with resonant SVF & harmonic scale jumps, 32-band Spectral Hats (`CH/OH`), Snare, and Wooden FM percussion.
* **Dual Antiphonal Voices:** 4-pole resonant PolyBLEP Saw/Square **303 Acid** (with 32nd-note ratchets & octave jumps) + **Dual-Formant FM Forest Counter-Voice** (hocketed in 303 rests, 4 harmonic FM ratios `1.0 / 1.5 / 2.0 / 3.0`, dynamic vocal formants `F1/F2`), cleanly high-pass separated at `185 Hz` with zero muddy pad/delay wash.
* **3 Live Modes:** `Psytrance` (full rhythm + dual leads), `Generator` (zero beat clock, zero 16th chopper — pulses strictly from holistic 120-D trajectory motion & bursts), and `Mic Duet` (live microphone input blended with the WM engine).

---

## 5. Mobile-Safe `GL_R32F` WebGL2 Mandala & Unclipped 16-CH `DEBUG` Bench

* **Texture-Packed WebGL2 (`visualizer.js`):** Packs `amp120`, `temp120`, `48` trail points, Bezier anchors `p0..p2`, traveling-wave vectors `waveBeta / waveFastG`, and 16 electrode coordinates into one `120 × 4` `GL_R32F` texture (`3` uniforms total — zero mobile shader uniform-limit crashes).
* **Unclipped `DEBUG` Bench (`app.js`):** Displays all 16 unaltered raw ADC channels (with read-only rail saturation highlighting), **8 live Intrinsic Manifold axis bars**, and **6 unit-circle pure-phase band waves**.

---

## 6. Hardware Protocol (`FreeEEG16-alpha2` Web-BLE, Verified SPI & Android APK)

* **GATT Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
* **Data Characteristic (`NOTIFY`):** `beb5483e-36e1-4688-b7f5-ea07361b26a8` (51-byte packets: `0xA0`, `packetId`, 16 × 24-bit signed big-endian samples, `0xC0`)
* **Command Characteristic (`WRITE` / `NOTIFY`):** `c0de0001-36e1-4688-b7f5-ea07361b26a8`
* **Verified Silicon Readback:** Reads actual `ADS131M08` registers (`0x03` OSR/SPS, `0x04`/`0x05` GAIN1/2, `0x08` DC Block, `0x09 + i*5` MUX) on connect and after every write before trusting any hardware state.
* **Android APK Release:** Automatically compiled & SLSA-attested by `.github/workflows/build-android.yml` with Capacitor Native BLE (`CONNECTION_PRIORITY_HIGH`), `AndroidForegroundService`, and `PARTIAL_WAKE_LOCK` for uninterrupted screen-off listening.

---

## 7. Local Development & Related Ecosystem

```bash
git clone https://github.com/neuroidss/neuro_pedal_web.git
cd neuro_pedal_web
# HTTP localhost (Web Audio / Demo Sim):
python3 -m http.server 8080 --bind 127.0.0.1
# Or HTTPS (required for Web Bluetooth on LAN / mobile devices):
./https_server.sh
```

* **Desktop GPU Engine (`RTX 3060`, Triton + `CUDAGraph`, 5-Level Cortical Wave-Field WM & CUDA–OpenGL PBO):** [neuroidss/neuro_pedal_gpu](https://github.com/neuroidss/neuro_pedal_gpu)
* **Hardware Schematics, KiCad PCB & Firmware (`CERN-OHL-S v2` / `AGPL-3.0`):** [neuroidss/FreeEEG16-alpha2](https://github.com/neuroidss/FreeEEG16-alpha2)
* **3D-DiT Video World & 32 kHz MusicGen Neocortical Heterarchy:** [neuroidss/neuro_heterarchy](https://github.com/neuroidss/neuro_heterarchy)

---

## 8. License & Scientific References

* **License:** GNU Affero General Public License v3.0 (`AGPL-3.0`).

1. **Bruña, R., Maestú, F., & Pereda, E. (2018).** *Phase Locking Value revisited: teaching new tricks to an old dog.* J. Neural Eng., 15(5), 056011. https://doi.org/10.1088/1741-2552/aacfe4
2. **Hawkins, J., Leadholm, N., & Clay, V. (2025/2026).** *The Thousand Brains Theory 2.0: An Extension for the Long-Range Connections of the Neocortical Heterarchy.* arXiv:2507.05888v2. https://doi.org/10.48550/arXiv.2507.05888
3. **Miller, E. K., Lundqvist, M., & Bastos, A. M. (2018).** *Working Memory 2.0.* Neuron, 100(2), 463–475. https://doi.org/10.1016/j.neuron.2018.09.023
4. **Lisman, J. E., & Jensen, O. (2013).** *The θ–γ neural code.* Neuron, 77(6), 1002–1016. https://doi.org/10.1016/j.neuron.2013.03.007
5. **Bieri, K. W., Bobbitt, K. N., & Colgin, L. L. (2014).** *Slow and fast gamma rhythms coordinate different spatial coding modes in hippocampal place cells.* Neuron, 82(3), 670–681. https://doi.org/10.1016/j.neuron.2014.03.013
6. **Sadtler, P. T., Quick, K. M., Batista, A. P., et al. (2014).** *Neural constraints on learning.* Nature, 512, 423–426. https://doi.org/10.1038/nature13665
7. **Canolty, R. T., et al. (2006).** *High gamma power is phase-locked to theta oscillations in human neocortex.* Science, 313(5793), 1626–1628. https://doi.org/10.1126/science.1128115
8. **Luo, C., & Ester, E. F. (2025).** *Traveling waves link human visual and frontal cortex during working memory–guided behavior.* PNAS, 122(30), e2415573122. https://doi.org/10.1073/pnas.2415573122
9. **Han, H.-B., Brincat, S. L., Buschman, T. J., & Miller, E. K. (2026).** *Working memory readout varies with frontal theta rhythms.* Neuron, 114, 1–8. https://doi.org/10.1016/j.neuron.2025.09.031
10. **Makarova, M., Fedosov, N., Nekrasova, J., & Ossadtchi, A. (2025).** *Hardware-enabled low latency rhythmic brain state tracking for brain stimulation applications (HarPULL).* NeuroImage, 319, 121437. https://doi.org/10.1016/j.neuroimage.2025.121437
11. **Ding, N., Melloni, L., Zhang, H., Tian, X., & Poeppel, D. (2016).** *Cortical tracking of hierarchical linguistic structures in connected speech.* Nature Neuroscience, 19(1), 158–164. https://doi.org/10.1038/nn.4186
12. **Fan, Y., Wang, M., Ding, N., & Luo, H. (2024).** *Two-dimensional neural geometry underpins hierarchical organization of sequence in human working memory.* Nat. Hum. Behav., 8, 2150–2163. https://doi.org/10.1038/s41562-024-02047-8
13. **Yang, B., & Yu, S. (2026).** *Orthogonal-rotational dynamics supports efficient encoding and updating for streaming information in working memory.* J. Neurosci., 46(3), e2220242025. https://doi.org/10.1523/JNEUROSCI.2220-24.2025
14. **Gao, R., van den Brink, R. L., Pfeffer, T., & Voytek, B. (2020).** *Neuronal timescales are functionally dynamic and shaped by cortical microarchitecture.* eLife, 9, e61277. https://doi.org/10.7554/eLife.61277
