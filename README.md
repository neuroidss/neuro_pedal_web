# 🧠 NeuroPedal Web — Zero-Install Pure-Phase Working Memory & Multi-Style Psytrance Engine

### Browser-Native Pure-Phase `ciPLV` Working Memory Core (`64 Continuous FIFO Slots × 120 Dipoles × 7 Bands up to 180 Hz @ 500 SPS`), 1-Bit Sign-Matrix `ciPLV` Mode (Bruña 2018), 4 Orthogonal Multiscale Haar Horizons, Online Newton–Schulz Intrinsic Manifold Aligner (Sadtler 2014), 100% Symmetric `Human ↔ Simulator` Control, Cohesive Multi-Style Psytrance Synthesis (`112–170 BPM`), 32-Band Orthonormal Spectral Noise Basis, Texture-Packed Mobile WebGL2 (`GL_R32F`), and Verified `FreeEEG16-alpha2` Web-BLE

[![Live Demo](https://img.shields.io/badge/Live_App-Launch_NeuroPedal_Web-2ee6a6?style=for-the-badge)](https://neuroidss.github.io/neuro_pedal_web/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg?style=for-the-badge)](https://www.gnu.org/licenses/agpl-3.0)
[![Web-BLE](https://img.shields.io/badge/API-Web_Bluetooth_%7C_AudioWorklet-0284c7?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API)
[![WebGL2](https://img.shields.io/badge/GPU-WebGL2_R32F_Texture-f5b041?style=for-the-badge)](https://www.khronos.org/webgl/)

[![DOI:10.1088/1741-2552/aacfe4](https://img.shields.io/badge/DOI-10.1088%2F1741--2552%2Faacfe4-yellow.svg)](https://doi.org/10.1088/1741-2552/aacfe4)
[![DOI:10.1038/nature13665](https://img.shields.io/badge/DOI-10.1038%2Fnature13665-brightgreen.svg)](https://doi.org/10.1038/nature13665)
[![DOI:10.1016/j.neuron.2013.03.007](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2013.03.007-blue.svg)](https://doi.org/10.1016/j.neuron.2013.03.007)
[![DOI:10.1016/j.neuron.2018.09.023](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2018.09.023-purple.svg)](https://doi.org/10.1016/j.neuron.2018.09.023)
[![DOI:10.1038/s41562-024-02047-8](https://img.shields.io/badge/DOI-10.1038%2Fs41562--024--02047--8-teal.svg)](https://doi.org/10.1038/s41562-024-02047-8)
[![DOI:10.1523/JNEUROSCI.2220-24.2025](https://img.shields.io/badge/DOI-10.1523%2FJNEUROSCI.2220--24.2025-cyan.svg)](https://doi.org/10.1523/JNEUROSCI.2220-24.2025)
[![DOI:10.1016/j.neuroimage.2025.121437](https://img.shields.io/badge/DOI-10.1016%2Fj.neuroimage.2025.121437-ff6b6b.svg)](https://doi.org/10.1016/j.neuroimage.2025.121437)

---

## 🌐 Live Interactive App

👉 **[Launch NeuroPedal Web](https://neuroidss.github.io/neuro_pedal_web/)**

* **No EEG hardware required to test:** Tap **`DEMO SIM (PLAY)`** to hear the symmetric Working Memory Navigator steer a live multi-style Psytrance stream (`Psybient ↔ Progressive ↔ Goa ↔ Forest ↔ Hi-Tech`). Sweep **`🧬 Blind Sim WM Cap`** (`5% → 100%`) to hear how cognitive breadth expands the musical universe, toggle **`⚡ Sign-ciPLV: 1-BIT`** to test Bruña's 1-bit sign-matrix `ciPLV`, switch **`500 SPS (180Hz)`**, or open **`DEBUG`** to inspect the unclipped 16-channel oscilloscope, 6 pure-phase unit-circle band waves, and 8 live Intrinsic Manifold axes.
* **With `FreeEEG16-alpha2` hardware:** Tap **`1. CONNECT BLE + AUDIO`** in Chrome (Desktop / Android), the native Android APK release, or Bluefy (iOS) to read and verify actual `ADS131M08` silicon registers (`PGA`, `SPS`, `MUX`, `DCBlk`) and stream unaltered 24-bit 16-channel EEG directly into the browser with zero backend servers.

---

## 📑 Table of Contents
1. [Architecture: Single Universal Pure-Phase Currency (`Human ↔ Simulator`)](#1-architecture-single-universal-pure-phase-currency-human--simulator)
2. [Zero-Build Modular File Layout](#2-zero-build-modular-file-layout)
3. [Mathematical Core: 64-Slot Continuous FIFO River, 7 Bands (`1.1–180 Hz`), Sign-Matrix `ciPLV` & Pure-Phase $R_{\text{WM}}$](#3-mathematical-core-64-slot-continuous-fifo-river-7-bands-11180-hz-sign-matrix-ciplv--pure-phase-r_textwm)
4. [4 Orthogonal Haar Horizons, Online Newton–Schulz Intrinsic Manifold Aligner & Cohesive Multi-Style Psytrance](#4-4-orthogonal-haar-horizons-online-newtonschulz-intrinsic-manifold-aligner--cohesive-multi-style-psytrance)
5. [Mobile-Safe `GL_R32F` WebGL2 Mandala & Unclipped 16-CH `DEBUG` Bench](#5-mobile-safe-gl_r32f-webgl2-mandala--unclipped-16-ch-debug-bench)
6. [Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & Verified SPI Truth)](#6-hardware-protocol-freeeeg16-alpha2-web-ble--verified-spi-truth)
7. [Local Development & Related Ecosystem](#7-local-development--related-ecosystem)
8. [License & Scientific References](#8-license--scientific-references)

---

## 1. Architecture: Single Universal Pure-Phase Currency (`Human ↔ Simulator`)

**NeuroPedal Web** runs a real-time **pure-phase Working Memory embedding engine and cohesive multi-style Psytrance synthesizer** entirely in the browser (**Web Bluetooth**, **Zero-GC AudioWorklet**, and **WebGL2**) with zero servers and zero build steps.

Four core design invariants govern the entire pipeline:
1. **100% Pure-Phase Coherence (`ciPLV`) & Embeddings Only — Zero Amplitudes:** Every resonator output $Z_{c,f}(t)$ is projected onto the unit circle $P_{c,f}(t) = Z_{c,f}(t)/|Z_{c,f}(t)|$ (or 1-bit quadrant signs in `Sign-ciPLV` mode). Zero scalar amplitudes ($\mu\text{V}$) or band-power gates ever drive the synthesizer.
2. **Exact `Human ↔ Simulator` Symmetry:** Both the live human brain (`WMCore`) and the autonomous simulator (`BlindHeterarchySolver`) output the **exact same `[64 × 120]` continuous pure-phase FIFO river** on $\mathbb{S}^{119}$, decoded by the **exact same 12-axis Intrinsic Manifold synthesizer** with zero simulator cheats and zero handicaps on the user.
3. **Cognitive Breadth Without Audio Destruction:** Music is **always** cohesive, harmonically locked, studio-glued Psytrance. Narrow/repetitive WM naturally produces a clean, minimal, repeating groove; expansive, fluid WM unlocks full control over **everything** in the track (tempo `112–170 BPM`, subgenre, breakdowns with lush pads, 4 bassline patterns, shared root & 5 exotic scales, 303 Acid, antiphonal Forest call-and-response, and tempo-synced stereo dub delay).
4. **Adaptive User-Specific Encoding (*Sadtler et al., 2014*):** Instead of forcing an arbitrary fixed electrode-to-note dictionary, an online **Newton–Schulz orthonormal Oja aligner** continuously aligns the 12 audio axes to the user's *own* natural pure-phase intrinsic manifold so the brain can learn to steer the sound intuitively within minutes.

---

## 2. Zero-Build Modular File Layout

| File | Role | Thread |
| :--- | :--- | :--- |
| **`index.html`** | Mobile-first HUD, live telemetry (`R_WM`, `Complexity C`, `ε`, `CKA`, `PhaseQ`, `F1/F2`, `Note`, `105–180Hz`, `RMS`, `Drops`), hardware selectors (`PGA`, `250/500 SPS`, `MUX`, `DCBlk`), toggles (`Auto-C`, `Sign-ciPLV`), and sliders (`Blind Sim WM Cap`, `Complexity Floor`, `Sim ↔ Brain`, `Stoch ↔ WM(0)`, `Wet`). | Main UI |
| **`wm_core.js`** | **`WMCore`**: Preserves 100% unaltered raw 24-bit ADC signal (`lastRaw16`), analysis-only causal 50/100 Hz IIR Notch, 56-resonator **7-band pure-phase `ciPLV`** (Bands 0–5: `1.1–99 Hz`; Band 6: `108–180 Hz` auto-active at `500 SPS` with pure-phase Theta-locking), toggleable **1-bit Sign-Matrix `ciPLV`**, crisp **64-slot continuous FIFO river (`32 slots/s = 2.0 s`)**, and pure-phase temporal velocity consistency $R_{\text{WM}}$. | `AudioWorklet` (ES Module, Zero-GC) |
| **`wm_emulator.js`** | **`BlindHeterarchySolver`** & **`PsytranceHeterarchyWorld`**: Symmetric multiscale pure-phase `[64 × 120]` FIFO river navigator (`12` incommensurate timescales from `48 s` macro down to `0.19 s` micro) emitting the exact same currency as `WMCore`. | `AudioWorklet` (ES Module, Zero-GC) |
| **`noise_basis.js`** | **`SpectralStochasticBasisWeb`**: 32 disjoint orthonormal spectral noise strips (`2.4–16.5 kHz`) + spherical `Stochastic ↔ 120-D WM` replacer (`0%` PRNG at `stochastic = 0.0`). | `AudioWorklet` (ES Module, Zero-GC) |
| **`worklet.js`** | **`NeuroPedalWorklet`**: Zero-GC per-slot SLERP, **4 orthogonal multiscale Haar horizons**, 1-step **Newton–Schulz Intrinsic Manifold aligner (`W_12x120`)** with per-axis variance normalization, and cohesive multi-style Psytrance synth (Kick, 4-pattern Bass, 3-voice Sidechained Psy-Pad, In-Key 303 Acid, Hocket Forest FM, Dotted-8th Stereo Dub Delay). | `AudioWorkletProcessor` (Zero-GC) |
| **`visualizer.js`** | Physical 26-mm `FreeEEG16-alpha2` projection (`16 active + REF + GND`) rendered via a **texture-packed `GL_R32F` WebGL2 Fragment Shader** (`5` uniforms instead of `311` — full mobile Adreno/Mali/Apple GPU compatibility + `LINK_STATUS` check). | GPU (60 FPS) |
| **`app.js`** | Web Bluetooth & Capacitor BLE driver, **verified `ADS131M08` SPI register readback**, **`DEBUG` 16-CH Unclipped Oscilloscope + 8 Intrinsic Manifold Axes + 6 Pure-Phase Waves**, and OLED blackout mode. | Main UI |

---

## 3. Mathematical Core: 64-Slot Continuous FIFO River, 7 Bands (`1.1–180 Hz`), Sign-Matrix `ciPLV` & Pure-Phase $R_{\text{WM}}$

1. **Continuous 64-Slot FIFO River (No Artificial 4-Slot Bottleneck):**
   Rather than quantizing Theta into 4 coarse bins or splitting the buffer into disconnected static blocks, the unified 120-D pure-phase `ciPLV` embedding flows continuously through a **diffusion-free 64-slot FIFO stream (`32 slots/sec = 2.0 s` full-bar memory window)**.
2. **7th Band (`108–180 Hz`) at `500 SPS` with Pure-Phase Theta-Locking:**
   When `500 SPS` is selected (Nyquist = `250 Hz`), Band 6 (`108–180 Hz`, 8 micro-bins, short `22 ms` constant-cycle window to preserve brief bursts) activates automatically and is gated strictly by **pure-phase locking to Theta (`4–8 Hz`)** (*Canolty et al., 2006*), suppressing uncorrelated cranial/facial EMG without using amplitude thresholds.
3. **Vectorized `float32 ciPLV` & 1-Bit Sign-Matrix `ciPLV` (*Bruña et al., 2018*):**
   Supports live switching between exact unit-circle `float32 ciPLV` and **1-bit quadrant sign-matrix `ciPLV`** ($\mathbf{S} = (\operatorname{sgn}(\text{Re}) + i\operatorname{sgn}(\text{Im}))/\sqrt{2}$, computing $\mathbf{S}\mathbf{S}^H$ with zero multiplications — ready for FPGA verification).
4. **Pure-Phase Information Rate $R_{\text{WM}}$ (Noise-Immune Without Amplitudes):**
   Measures orthogonal rank × log-SNR of **temporal phase-velocity consistency** ($\|\bar{\mathbf{v}}\|^2 / \overline{\|\mathbf{v}\|^2}$). Random phase noise and broadband EMG have near-zero temporal phase consistency and cannot hack $R_{\text{WM}}$.

---

## 4. 4 Orthogonal Haar Horizons, Online Newton–Schulz Intrinsic Manifold Aligner & Cohesive Multi-Style Psytrance

To keep `M_agent` as **one unbroken continuous stream** while extracting rich, orthogonal control axes across timescales, `worklet.js` applies a **4-level Haar wavelet decomposition** along the 64-slot river:

| Haar Horizon | Timescale | Intrinsic Axes (`W_12x120`) | Cohesive Psytrance Steering |
| :--- | :--- | :--- | :--- |
| **`h0 = mean(M[0..63])`** | Full `2.0 s` bar | `z[0..2]` | **Subgenre & Tempo (`112–170 BPM`):** Psybient ↔ Progressive ↔ Goa ↔ Forest ↔ Hi-Tech; **Breakdowns & Drops**; **4 Bass Grids** (Rolling 16th, Offbeat, Gallop, Syncopated). |
| **`h1 = mean(M[32..63]) − mean(M[0..31])`** | `1.0 s` half-bar velocity | `z[3..5]` | **Shared Root Key (`F#1..B1`)** & **5 Exotic Scales** (`Hijaz`, `Phrygian Dark`, `Hungarian Minor`, `Hirajoshi`, `Dorian`) locked on bar boundaries across ALL instruments + **Rhythmic Density / Rests**. |
| **`h2 = mean(M[48..63]) − mean(M[32..47])`** | `0.5 s` beat motif | `z[6..8]` | **In-Key Step-Latched 303 Acid Lead** (smooth legato slide, resonant cutoff sweep, octave FM, musical breathing rests). |
| **`h3 = M[63] − mean(M[56..62])`** | `~100 ms` micro-innovation | `z[9..11]` | **In-Key Hocket Forest Call-and-Response** (fires strictly in 303 gaps with consonant 5th FM), **Formant Filter**, and **Tempo-Synced Dotted-8th Stereo Ping-Pong Dub Delay** + **Sidechained 3-Voice Psy-Pad**. |

---

## 5. Mobile-Safe `GL_R32F` WebGL2 Mandala & Unclipped 16-CH `DEBUG` Bench

* **Mobile WebGL2 (`visualizer.js`):** All 120-dipole amplitudes, temperatures, 48 trail points, and 16 electrode positions are packed into a single **`120 × 4` `GL_R32F` texture** sampled via `texelFetch` (`NEAREST`), using only **3 fragment uniforms** (well below the WebGL2 / GLES 3.0 minimum limit of 224 uniform vectors on Adreno/Mali GPUs) with explicit `LINK_STATUS` checking.
* **Unclipped `DEBUG` Bench (`app.js`):** Displays 16 unaltered raw ADC waveforms (window-mean centered, global peak auto-scale, read-only rail saturation indicators), **8 live Intrinsic Manifold axis bars**, and **6 unit-circle pure-phase band waves**.

---

## 6. Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & Verified SPI Truth)

* **GATT Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
* **Data Characteristic (`NOTIFY`):** `beb5483e-36e1-4688-b7f5-ea07361b26a8` (51-byte packets: `0xA0`, `packetId`, 16 × 24-bit signed big-endian samples, `0xC0`)
* **Command Characteristic (`WRITE` / `NOTIFY`):** `c0de0001-36e1-4688-b7f5-ea07361b26a8`
* **Verified Silicon Readback:** Reads actual `ADS131M08` registers (`0x03` OSR/SPS, `0x04`/`0x05` GAIN1/2, `0x08` DC Block, `0x09 + i*5` MUX) on connect and after every write before trusting any hardware state.

---

## 7. Local Development & Related Ecosystem

```bash
git clone https://github.com/neuroidss/neuro_pedal_web.git
cd neuro_pedal_web
python3 -m http.server 8080 --bind 127.0.0.1
# Open http://localhost:8080 in Chrome / Edge
```

* **Desktop GPU Engine (`RTX 3060` / Compile-First Triton + `CUDAGraph` + Zero-Copy CUDA–OpenGL PBO):** [neuroidss/neuro_pedal_gpu](https://github.com/neuroidss/neuro_pedal_gpu)
* **Hardware Schematics, KiCad PCB & Firmware (`CERN-OHL-S v2` / `AGPL-3.0`):** [neuroidss/FreeEEG16-alpha2](https://github.com/neuroidss/FreeEEG16-alpha2)
* **3D-DiT Video World & 32 kHz MusicGen Neocortical Heterarchy:** [neuroidss/neuro_heterarchy](https://github.com/neuroidss/neuro_heterarchy)

---

## 8. License & Scientific References

* **License:** GNU Affero General Public License v3.0 (`AGPL-3.0`).

1. **Bruña, R., Maestú, F., & Pereda, E. (2018).** *Phase Locking Value revisited: teaching new tricks to an old dog.* J. Neural Eng., 15(5), 056011. https://doi.org/10.1088/1741-2552/aacfe4
2. **Sadtler, P. T., Quick, K. M., Golub, M. D., Chase, S. M., Ryu, S. I., Tyler-Kabara, E. C., Yu, B. M., & Batista, A. P. (2014).** *Neural constraints on learning.* Nature, 512, 423–426. https://doi.org/10.1038/nature13665
3. **Lisman, J. E., & Jensen, O. (2013).** *The θ–γ neural code.* Neuron, 77(6), 1002–1016. https://doi.org/10.1016/j.neuron.2013.03.007
4. **Miller, E. K., Lundqvist, M., & Bastos, A. M. (2018).** *Working Memory 2.0.* Neuron, 100(2), 463–475. https://doi.org/10.1016/j.neuron.2018.09.023
5. **Hawkins, J., Leadholm, N., & Clay, V. (2025/2026).** *The Thousand Brains Theory 2.0: An Extension for the Long-Range Connections of the Neocortical Heterarchy.* arXiv:2507.05888. https://doi.org/10.48550/arXiv.2507.05888
6. **Ding, N., Melloni, L., Zhang, H., Tian, X., & Poeppel, D. (2016).** *Cortical tracking of hierarchical linguistic structures in connected speech.* Nature Neuroscience, 19(1), 158–164. https://doi.org/10.1038/nn.4186
7. **Fan, Y., Wang, M., Ding, N., & Luo, H. (2024).** *Two-dimensional neural geometry underpins hierarchical organization of sequence in human working memory.* Nature Human Behaviour, 8, 2150–2163. https://doi.org/10.1038/s41562-024-02047-8
8. **Yang, B., & Yu, S. (2026).** *Orthogonal-rotational dynamics supports efficient encoding and updating for streaming information in working memory.* J. Neurosci., 46(3), e2220242025. https://doi.org/10.1523/JNEUROSCI.2220-24.2025
9. **Canolty, R. T., et al. (2006).** *High gamma power is phase-locked to theta oscillations in human neocortex.* Science, 313(5793), 1626–1628. https://doi.org/10.1126/science.1128115
10. **Palva, J. M., Monto, S., Kulashekhar, S., & Palva, S. (2010).** *Neuronal synchrony reveals working memory networks and predicts individual memory capacity.* PNAS, 107(16), 7580–7585. https://doi.org/10.1073/pnas.0913113107
11. **Makarova, M., Fedosov, N., Nekrasova, J., & Ossadtchi, A. (2025).** *Hardware-enabled low latency rhythmic brain state tracking for brain stimulation applications (HarPULL).* NeuroImage, 319, 121437. https://doi.org/10.1016/j.neuroimage.2025.121437
12. **Luo, C., & Ester, E. F. (2025).** *Traveling waves link human visual and frontal cortex during working memory–guided behavior.* PNAS, 122(30), e2415573122. https://doi.org/10.1073/pnas.2415573122
13. **Han, H.-B., Brincat, S. L., Buschman, T. J., & Miller, E. K. (2026).** *Working memory readout varies with frontal theta rhythms.* Neuron, 114, 1–8. https://doi.org/10.1016/j.neuron.2025.09.031
14. **Gao, R., van den Brink, R. L., Pfeffer, T., & Voytek, B. (2020).** *Neuronal timescales are functionally dynamic and shaped by cortical microarchitecture.* eLife, 9, e61277. https://doi.org/10.7554/eLife.61277

