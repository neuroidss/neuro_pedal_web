# 🧠 NeuroPedal 23,040-D Web — Zero-Install Web-BLE, AudioWorklet & WebGL2 Cortical Synthesizer

### Sub-Millisecond Browser-Native Causal Working Memory Engine (`6 Bands × 4 Beats × 8 Substeps × 120 Dipoles`), Biological JEPA Trajectory Geometry (`Chord`, `Sagitta`, `Temporality`), and Live `FreeEEG16-alpha2` Web-BLE Closed-Loop Neurofeedback

[![Live Demo](https://shields.io)](https://neuroidss.github.io/neuro_pedal_web/)
[![License: AGPL v3](https://shields.io)](https://gnu.org)
[![Web-BLE](https://shields.io)](https://github.com)
[![WebGL2](https://shields.io)](https://khronos.org)

---

## 🌐 Live Interactive App

👉 **[Launch NeuroPedal 23,040-D Web](https://neuroidss.github.io/neuro_pedal_web/)**

* **No EEG hardware required to test:** Tap **`DEMO SIM (NO EEG)`** to run the built-in 6-band + cortical ripple EEG generator driving the 120-mode synthesizer and WebGL2 cortical mandala in real time.
* **With `FreeEEG16-alpha2` hardware:** Tap **`1. CONNECT BLE + AUDIO`** in Chrome (Desktop / Android) or Bluefy (iOS) to stream 16-channel uHD EEG directly from the 26 mm sensor patch into the browser with zero server round-trip.

---

## 📑 Table of Contents
1. [Overview & Motivation](#1-overview--motivation)
2. [Zero-Build Modular Architecture](#2-zero-build-modular-architecture)
3. [Mathematical Core: 23,040-D Working Memory & JEPA Geometry](#3-mathematical-core-23040-d-working-memory--jepa-geometry)
4. [Synthesis Modes & WebGL2 Cortical Mandala](#4-synthesis-modes--webgl2-cortical-mandala)
5. [Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & SPI)](#5-hardware-protocol-freeeeg16-alpha2-web-ble--spi)
6. [Local Development & Secure Context Testing](#6-local-development--secure-context-testing)
7. [Related Repositories & Ecosystem](#7-related-repositories--ecosystem)
8. [License & Scientific References](#8-license--scientific-references)

---

## 1. Overview & Motivation

**NeuroPedal Web** brings a full-rank **23,040-dimensional causal Working Memory & Biological JEPA engine** directly into mobile and desktop web browsers using pure client-side Web APIs (**Web Bluetooth**, **AudioWorklet**, and **WebGL2**)—with **zero backend servers, zero build steps, and zero external dependencies**.

Conventional browser EEG visualizers rely on 250–500 ms FFT windows that miss the **< 10 ms synaptic plasticity window** (*Belinskaia et al., 2020*; *Makarova et al., 2025*) and collapse 16 channels into scalar band powers. Because our mathematical core uses **zero FFTs, zero complex types, and zero `atan2` calls** (pure real `MAC` + `inversesqrt`), the entire 48-resonator × 16-channel filterbank and 120-dipole `ciPLV` matrix executes inside a dedicated high-priority `AudioWorklet` thread alongside a 120-mode audio synthesizer, while a 60 FPS WebGL2 fragment shader renders the cortical manifold on the device GPU.

---

## 2. Zero-Build Modular Architecture

The repository consists of **4 self-contained files** ready for direct static hosting on GitHub Pages:

| File | Role | Execution Thread / Hardware |
| :--- | :--- | :--- |
| **`index.html`** | Responsive mobile-first HUD, real-time telemetry pills (`RΔ`, `Rθ`, `Gate`, `RMS`, `Chord`, `Sagitta`, `Temporality`, `Drops`), and controls. | Main UI Thread |
| **`worklet.js`** | Full **23,040-D Working Memory Core**, BLE packet-burst pacer (1 sample/block smoothing), 120-mode 7-octave synthesizer (`50..6400 Hz`), and dotted-8th stereo delay. | Dedicated Real-Time Audio Thread (`AudioWorkletProcessor`) |
| **`visualizer.js`** | Orthonormal 2D dipole projection and **WebGL2 Fragment Shader** rendering the 16-electrode ring, 120-dipole web, Bézier JEPA trajectory arc, and 120 polar spectral rays. | Mobile / Desktop GPU (60 FPS) |
| **`app.js`** | **Web Bluetooth (Web-BLE)** driver, verified SPI register bridge (`PGA Gain` & `250/500 SPS` live switching), `getUserMedia` microphone routing, and telemetry bridge. | Main UI Thread |

---

## 3. Mathematical Core: 23,040-D Working Memory & JEPA Geometry

1. **Amplitude-Invariant Kuramoto Phase-Locked Loops ($R_\Delta, R_\theta$):**
   Each channel's causal Delta ($2.1\text{ Hz}$) and Theta ($5.2\text{ Hz}$) resonator output is unit-normalized prior to spatial averaging to prevent single-electrode artifacts from hijacking rhythm tracking.
2. **6-Band × 120-Dipole Causal `ciPLV` (720 Live Coherences/Sample):**
   Across **6 neurophysiological bands** (`Delta 1.1–3.4 Hz`, `Theta 3.8–8.4 Hz`, `Beta 14–29 Hz`, `Slow Gamma 31–55 Hz`, `Fast Gamma 58–94 Hz`, `Cortical Ripples 76–99 Hz`; 8 sub-bins each = 48 resonators × 16 channels), corrected imaginary Phase-Locking Value (`ciPLV`, *Bruña et al., 2018*) is computed across all $\binom{16}{2} = 120$ bipolar dipoles without volume conduction.
3. **23,040-D Bar Pattern Tensor ($\mathbf{M}_{\text{bar}} \in \mathbb{R}^{6 \times 4 \times 8 \times 120}$):**
   Soft phase addressing along Delta ($G=4$ beats) and Theta ($L=8$ subdivisions) writes multi-band dipole coherences weighted by predictive coding error ($\mathbf{e}_\gamma = \mathbf{v}_{\text{fast}\gamma} - \hat{\mathbf{p}}_\beta$) into a 32-step × 120-dipole × 6-band working memory score (*Fan et al., 2024*).
4. **Full 120-D Trajectory Decomposition:**
   * **Chord ($\mathbf{v}_{\text{chord}} \in \mathbb{R}^{120}$):** Trajectory direction from Past (early Theta / Fast Gamma) to Future (late Theta / Slow Gamma).
   * **Sagitta ($\mathbf{v}_{\text{sagitta}} \in \mathbb{R}^{120}$):** Nonlinear trajectory curvature orthogonal to the Chord.
   * **Temporality ($\mathbf{v}_{\text{temp}} \in [-1, +1]^{120}$):** Per-dipole retrospective vs. prospective acceleration asymmetry.

---

## 4. Synthesis Modes & WebGL2 Cortical Mandala

### Audio Modes (`worklet.js`)
* **`Psytrance` (7 Styles + `Style Assist`):** Blends rhythmic priors (`Forest`, `Psytrance`, `Goa`, `Techno`, `Breakbeat`, `IDM`, `Freeform 0%`) with the brain's live 32-step pattern matrix $\mathbf{M}_{\text{bar}}$—controlling kick weight, off-beat 16th acid bass intervals, and 120-mode time-multiplexed harmonic droplets.
* **`Generator`:** Drumless 120-mode working memory harmonic/formant sequencer with brain-synced dotted-8th stereo feedback delay.
* **`Mic Duet` (`accompaniment`):** Captures live guitar/voice via `getUserMedia` into a 120-band resonator bank (`50..6400 Hz`) and synthesizes a sympathetic & orthogonal brain counter-voice locked to the performer's pitch.

### Visual Cortical Mandala (`visualizer.js`)
* **120-Dipole Web & Polar Spectral Crown:** Colored dynamically by **120-D Temporality** (Cyan/Emerald = Past $\leftrightarrow$ Gold/Magenta = Future) with 3 switchable palettes (`PALETTE 1/2/3`).
* **Curved JEPA Bézier Arc:** Plots $\mathbf{z}_{\text{past}} \to \mathbf{z}_{\text{now}} \to \mathbf{z}_{\text{fut}}$ bent in real time by the 120-D **Sagitta** curvature vector alongside the orbiting state vector $\mathbf{s}(t)$.

---

## 5. Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & SPI)

Compatible directly with the **26 mm `FreeEEG16-alpha2`** uHD patch (16 active channels + local Ref & GND on a single 26 mm circular PCB):

* **GATT Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
* **Data Characteristic (`NOTIFY`):** `beb5483e-36e1-4688-b7f5-ea07361b26a8` (51-byte packets: `0xA0` header, `packetId`, 16 × 24-bit signed big-endian samples, `0xC0` footer)
* **Command Characteristic (`WRITE` / `NOTIFY`):** `c0de0001-36e1-4688-b7f5-ea07361b26a8` (verified register read/write bridge for live `PGA Gain` `1x..128x` on regs `0x04`/`0x05`, `Sample Rate` `250/500 SPS` on reg `0x03`, and `DC Block` on reg `0x08`)
* **BLE Burst Smoothing:** Incoming BLE notification bursts are queued and paced at 1 sample per 128-sample `AudioWorklet` quantum (~375 Hz at 48 kHz) with audio-rate linear interpolation (`.lerp`), eliminating packet-arrival clicks.

---

## 6. Local Development & Secure Context Testing

Web Bluetooth and `AudioWorklet` require a **Secure Context** (`https://` or `http://localhost`).

### Desktop Localhost (No SSL required)
```bash
git clone https://github.com
cd neuro_pedal_web
python3 -m http.server 8080 --bind 127.0.0.1
# Open http://localhost:8080 in Chrome / Edge
```

### Mobile Testing over Wi-Fi (HTTPS Tunnel)
```bash
python3 -m http.server 8080
cloudflared tunnel --url http://localhost:8080
# Open the generated https://*.trycloudflare.com URL on your phone
```

---

## 7. Related Repositories & Ecosystem

* **Hardware Schematics, KiCad PCB & Firmware (`CERN-OHL-S v2` / `AGPL-3.0`):** [neuroidss/FreeEEG16-alpha2](https://github.com/neuroidss/FreeEEG16-alpha2)
* **Desktop CUDA / Triton / `CUDAGraph` & Zero-Copy CUDA-IPC Engine (`RTX 3060` / `Tang 20K FPGA`):** `NeuroPedal GPU Engine`

---

## 8. License & Scientific References

* **License:** Licensed under the **GNU Affero General Public License v3.0 (`AGPL-3.0`)**. Commercial / non-AGPL licensing with grant-back terms is available upon request from the author.

### Selected Scientific Foundations
1. **Belinskaia, A., Smetanin, N., Lebedev, M., & Ossadtchi, A. (2020).** *Short-delay neurofeedback facilitates training of the parietal alpha rhythm.* Journal of Neural Engineering, 17(6), 066012. [https://doi.org](https://doi.org)
2. **Makarova, M., Fedosov, N., Nekrasova, J., & Ossadtchi, A. (2025).** *Hardware-enabled low latency rhythmic brain state tracking for brain stimulation applications (HarPULL).* NeuroImage, 319, 121437. [https://doi.org](https://doi.org)
3. **Bruña, R., Maestú, F., & Pereda, E. (2018).** *Phase Locking Value revisited: teaching new tricks to an old dog.* Journal of Neural Engineering, 15(5), 056011. [https://doi.org](https://doi.org)
4. **Fan, Y., Wang, M., Ding, N., & Luo, H. (2024).** *Two-dimensional neural geometry underpins hierarchical organization of sequence in human working memory.* Nature Human Behaviour, 8, 2150–2163. [https://doi.org](https://doi.org)
5. **Bastos, A. M., Lundqvist, M., Waite, A. S., Kopell, N., & Miller, E. K. (2020).** *Layer and rhythm specificity for predictive routing.* Proceedings of the National Academy of Sciences (PNAS), 117(49), 31459–31469. [https://doi.org](https://doi.org)
6. **Colgin, L. L., Denninger, T., Fyhn, M., Hafting, T., Bonnevie, T., Jensen, O., Moser, M.-B., & Moser, E. I. (2009).** *Frequency of gamma oscillations routes flow of information in the hippocampus.* Nature, 462(7271), 353–357. [https://doi.org](https://doi.org)
7. **Dickey, C. W., Verzhbinsky, I. A., Jiang, X., Rosen, B. Q., Kajfez, S., Stedelin, B., Shih, J. J., Ben-Haim, S., Raslan, A. M., Eskandar, E. N., Gonzalez-Martinez, J., Cash, S. S., & Halgren, E. (2022).** *Widespread ripples synchronize human cortical activity during sleep, waking, and memory recall.* Proceedings of the National Academy of Sciences (PNAS), 119(28), e2107797119. [https://doi.org](https://doi.org)
8. **Lee, H. S., Schreiner, L., Jo, S.-H., Sieghartsleitner, S., Jordan, M., Pretl, H., Guger, C., & Park, H.-S. (2022).** *Individual finger movement decoding using a novel ultra-high-density electroencephalography-based brain-computer interface system.* Frontiers in Neuroscience, 16:1009878. [https://doi.org](https://doi.org)

