# 🧠 NeuroPedal 23,040-D Web — Zero-Install Web-BLE, AudioWorklet & WebGL2 Dual-Gradient Working Memory Synthesizer

### Browser-Native Causal Working Memory Engine (`6 Bands × 4 Delta Words × 8 Theta Syllables × 120 Dipoles`), Dual-Gradient Control (`AI Prior ↔ Brain` & `Stochasticity ↔ Brain`), 32-Band Orthonormal Spectral Noise Basis, 136-Dipole `FreeEEG16-alpha2` Geometry, Verified SPI Hardware Bench, and Live Web-BLE Closed-Loop Neurofeedback

[![Live Demo](https://img.shields.io/badge/Live_App-Launch_NeuroPedal_Web-2ee6a6?style=for-the-badge)](https://neuroidss.github.io/neuro_pedal_web/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg?style=for-the-badge)](https://www.gnu.org/licenses/agpl-3.0)
[![Web-BLE](https://img.shields.io/badge/API-Web_Bluetooth_%7C_AudioWorklet-0284c7?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API)
[![WebGL2](https://img.shields.io/badge/GPU-WebGL2_GLSL_300_es-f5b041?style=for-the-badge)](https://www.khronos.org/webgl/)

[![DOI:10.1016/j.neuroimage.2025.121437](https://img.shields.io/badge/DOI-10.1016%2Fj.neuroimage.2025.121437-ff6b6b.svg)](https://doi.org/10.1016/j.neuroimage.2025.121437)
[![DOI:10.1088/1741-2552/aacfe4](https://img.shields.io/badge/DOI-10.1088%2F1741--2552%2Faacfe4-yellow.svg)](https://doi.org/10.1088/1741-2552/aacfe4)
[![DOI:10.1016/j.neuron.2018.09.023](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2018.09.023-purple.svg)](https://doi.org/10.1016/j.neuron.2018.09.023)
[![DOI:10.1038/s41562-024-02047-8](https://img.shields.io/badge/DOI-10.1038%2Fs41562--024--02047--8-brightgreen.svg)](https://doi.org/10.1038/s41562-024-02047-8)
[![DOI:10.1016/j.neuron.2024.07.024](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2024.07.024-red.svg)](https://doi.org/10.1016/j.neuron.2024.07.024)
[![DOI:10.1038/s41467-025-65423-w](https://img.shields.io/badge/DOI-10.1038%2Fs41467--025--65423--w-magenta.svg)](https://doi.org/10.1038/s41467-025-65423-w)
[![DOI:10.1073/pnas.2107797119](https://img.shields.io/badge/DOI-10.1073%2Fpnas.2107797119-green.svg)](https://doi.org/10.1073/pnas.2107797119)
[![DOI:10.1016/j.neuron.2025.09.031](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2025.09.031-orange.svg)](https://doi.org/10.1016/j.neuron.2025.09.031)
[![DOI:10.1523/JNEUROSCI.2220-24.2025](https://img.shields.io/badge/DOI-10.1523%2FJNEUROSCI.2220--24.2025-cyan.svg)](https://doi.org/10.1523/JNEUROSCI.2220-24.2025)

---

## 🌐 Live Interactive App

👉 **[Launch NeuroPedal 23,040-D Web](https://neuroidss.github.io/neuro_pedal_web/)**

* **No EEG hardware required to test:** Tap **`DEMO SIM (PLAY)`** to launch the Dual-Gradient Pro-DJ Embedding-Psytrance engine and sweep the **`🧠 Sim WM ↔ Brain`**, **`AI Prior ↔ Brain`**, and **`Stoch ↔ Brain(0)`** sliders in real time, or tap **`DEBUG`** to inspect the 16-channel raw oscilloscope, 1–100 Hz Log-PSD spectrum, 6 filtered band waveforms, and `WM QUALITY` score.
* **With `FreeEEG16-alpha2` hardware:** Tap **`1. CONNECT BLE + AUDIO`** in Chrome (Desktop / Android), the native Android APK release, or Bluefy (iOS) to read and verify actual `ADS131M08` silicon registers (`PGA`, `SPS`, `MUX`, `DC Block`) and stream unaltered 24-bit 16-channel uHD EEG directly from the 26-mm sensor patch into the browser with zero server round-trip.

---

## 📑 Table of Contents
1. [Overview & Dual-Gradient Working Memory Architecture](#1-overview--dual-gradient-working-memory-architecture)
2. [Zero-Build Modular File Layout](#2-zero-build-modular-file-layout)
3. [Mathematical Core: 23,040-D Toroidal Working Memory, SIGReg Whitening & 32-Band Spectral Noise Basis](#3-mathematical-core-23040-d-toroidal-working-memory-sigreg-whitening--32-band-spectral-noise-basis)
4. [Pro-DJ Embedding-Psytrance Synthesis & WebGL2 Cortical Mandala](#4-pro-dj-embedding-psytrance-synthesis--webgl2-cortical-mandala)
5. [Unclipped 16-CH Hardware Oscilloscope, 1–100 Hz Spectrum & Passive WM Quality Diagnostics (`DEBUG`)](#5-unclipped-16-ch-hardware-oscilloscope-1100-hz-spectrum--passive-wm-quality-diagnostics-debug)
6. [Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & Verified SPI Truth)](#6-hardware-protocol-freeeeg16-alpha2-web-ble--verified-spi-truth)
7. [Local Development & Secure Context Testing](#7-local-development--secure-context-testing)
8. [Related Repositories & Ecosystem](#8-related-repositories--ecosystem)
9. [License & Scientific References (Verified DOIs)](#9-license--scientific-references-verified-dois)

---

## 1. Overview & Dual-Gradient Working Memory Architecture

**NeuroPedal Web** runs a full-rank **23,040-dimensional causal Working Memory core and Pro-DJ Embedding-Psytrance synthesizer** directly inside mobile and desktop web browsers using pure client-side Web APIs (**Web Bluetooth**, **AudioWorklet** with ES modules, and **WebGL2**)—with **zero backend servers, zero build steps, and zero external dependencies**.

To make the full dimensionality of human Working Memory steerable in real time without losing studio musicality, the engine provides a **Unified Neural Mastery slider (`🧠 Sim WM ↔ Brain`)** backed by **two orthogonal control gradients**:

1. **`AI Prior ↔ Brain` (`eegMix` $\in [0\%, 100\%]$):**
   Smoothly transitions via equal-authority unit-sphere interpolation ($S^{119}$), SIGReg-inspired online isotropic whitening (*D'Agostino et al., 2026; Balestriero & LeCun, 2025*), and Confidence-Weighted Kuramoto circular phase coupling ($S^1$) from the **Ideal WM Psytrance Prior (`IdealWMEmulator`)** to your **live Macro/Meso Working Memory Embeddings** (4 Delta words, 16 step-latched Theta syllables with orthogonal salience gating for rests/accents, Beta–Gamma push-pull gates, SlowG/FastG prospective glides, and dynamic timescale $\tau$).
2. **`Stoch ↔ Brain(0)` (`stochastic` $\in [1.00, 0.00]$):**
   Smoothly replaces **100% of PRNG stochasticity** (32-band 909 hi-hat and breakdown riser noise, Gumbel acid note improvisation, and analog filter micro-drift) with **whitened 120-D Fast-Gamma, 89.5 Hz Co-Ripple, and Hodge Curl Working Memory embeddings** (`SpectralStochasticBasisWeb`). At `0.00`, there is **zero random number generation** anywhere in the audio thread, yet the 909 hats, risers, and acid squelches retain 100% of their studio texture while being 100% deterministically sculpted by the macrocolumns beneath your `FreeEEG16-alpha2` patch.

---

## 2. Zero-Build Modular File Layout

The repository is cleanly split into **7 self-contained ES module / static files** ready for direct GitHub Pages hosting and Capacitor Android APK packaging:

| File | Role | Execution Thread |
| :--- | :--- | :--- |
| **`index.html`** | Mobile-first HUD, 3 telemetry pills (`EEG Δ Hz`, `EEG θ Hz`, `Synth BPM`, `RMS`, `50Hz%`, `1/f`, `WM_SNR`, `In`, `LGA`, `FitR`, `HRS`, `Deff`, `REG`, `INT`, `AUD`, `VIS`, `Drops`), hardware selectors (`PGA`, `SPS`, `MUX`, `DCBlk`), preset buttons (`0%`, `50%`, `100%`), and unified + dual sliders (`🧠 Sim WM ↔ Brain`, `AI Prior ↔ Brain`, `Stoch ↔ Brain(0)`). | Main UI Thread |
| **`wm_core.js`** | **`WMCore`**: Preserves 100% unaltered raw 24-bit ADC signal (`lastRaw16`), analysis-only causal 50/100 Hz IIR Notch, 1/f-flattened Delta & Theta peak Hz estimators, 48-resonator ENBW-normalized 6-band filterbank, 136-dipole 26-mm physical geometry (`16 active + REF + GND`), Discrete Hodge basis (`U_120x120`), multi-band Activity-Silent Push-Pull Gate-In & Beta Clear-Out, Dynamic Timescale $\tau$, **23,040-D tensor $\mathbf{M}_{\text{bar}}$**, and passive 16-ch TRF/RDM diagnostics. | `AudioWorklet` Thread (ES Module, zero-GC) |
| **`wm_emulator.js`** | **`IdealWMEmulator`**: Discrete 16-step latched 23,040-D Working Memory Psytrance prior (4 FIFO-rotated Delta words, sparse Phrygian 303 acid motif with mode-14 salience contrast, 105-mode Hodge Curl spiral traveling wave, K-B-B-B rolling bass, 16-bar filter build, bar-16 Beta breakdown, and 89.5 Hz Co-Ripple drop). | `AudioWorklet` Thread (ES Module, zero-GC) |
| **`noise_basis.js`** | **`SpectralStochasticBasisWeb`**: 32 disjoint orthonormal spectral noise strips (`2.4–16.5 kHz`) + spherical `Stochastic ↔ 120-D WM` replacer for 909 stereo hats, breakdown risers, Gumbel note improvisation, and analog micro-drift. | `AudioWorklet` Thread (ES Module, zero-GC) |
| **`worklet.js`** | **`NeuroPedalWorklet`**: Equal-authority spherical blender (`sblend120`), SIGReg online isotropic whitening of 120-D Brain WM, Orthogonal Syllable Salience Gating, Confidence-Weighted Tempo Lock, and Pro-DJ Embedding-Psytrance synthesizer. | `AudioWorklet` Thread (`AudioWorkletProcessor`, zero-GC) |
| **`visualizer.js`** | Physical 26-mm `FreeEEG16-alpha2` projection (`16 active + REF + GND`) and **WebGL2 Fragment Shader** (`#version 300 es`) at 60 FPS. | Mobile / Desktop GPU |
| **`app.js`** | **Web Bluetooth (Web-BLE)** & native Capacitor BLE driver, **verified SPI register reader & writer** (reads actual `0x03`, `0x04`, `0x05`, `0x08`, `0x09` from silicon before trusting any parameter), **`DEBUG` 16-CH Unclipped Oscilloscope + 1–100 Hz Spectrum + 6 Filtered Band Waves + `WM QUALITY` Bench**, and OLED power-save blackout mode. | Main UI Thread |

---

## 3. Mathematical Core: 23,040-D Toroidal Working Memory, SIGReg Whitening & 32-Band Spectral Noise Basis

1. **Physical 26-mm `FreeEEG16-alpha2` 136-Dipole Field (`16 Active + REF + GND`):**
   Combines all $\binom{16}{2} = 120$ inter-electrode dipoles with $16$ radial electrode-to-REF dipoles (`REF` at $+5.50, 0.0\text{ mm}$; `GND` at $-5.49, 0.0\text{ mm}$, cf. *Lee et al., 2022*) [[25]](#ref-25) and decomposes the field into **15 Exact Hodge Gradient modes** (planar traveling waves, *Luo & Ester, 2025; Han et al., 2026*) and **105 Co-Exact Hodge Curl modes** (mesoscopic columnar vortices).
2. **Multi-Band Activity-Silent Push-Pull Gate-In & Beta Clear-Out (*Miller et al., 2018; Gao et al., 2020*):**
   Each dipole $d \in \{0..119\}$ maintains ENBW-normalized log-PSD z-scores (`Alpha`, `Beta`, `SlowG`, `FastG`), gating multi-band cortical writes (`Theta + Alpha/Beta + SlowG/FastG`) into the **23,040-D tensor** while scaling memory decay with the live Intrinsic Neural Timescale `intTauMs` (*Gao et al., 2020*).
3. **Equal-Authority Spherical Blending ($\mathbb{S}^{119}$) & SIGReg Online Isotropic Whitening (*D'Agostino et al., 2026*):**
   Standardizes all 120 live brain WM coordinates online (zero-mean, unit-variance) and normalizes both `emu` and `eeg` onto $\mathbb{S}^{119}$ prior to blending (`sblend120`), eliminating static electrode DC offsets and ensuring full 120-dipole steering authority across the entire slider range.
4. **32-Band Orthonormal Spectral Noise Basis (`noise_basis.js`):**
   Projects the high-frequency cortical field (Fast Gamma + 89.5 Hz Ripples + Sensory novelty) onto 32 orthogonal Hodge Curl/Ripple modes ($S^{31}$) to weight 32 disjoint spectral bands (`2.4–16.5 kHz`), replacing PRNG noise with 100% deterministic macrocolumnar Working Memory at `stochastic = 0.0`.

---

## 4. Pro-DJ Embedding-Psytrance Synthesis & WebGL2 Cortical Mandala

* **Zero Hardcoded LFOs or Beating Artifacts:** Delta ($\phi_\Delta$) and Theta ($\phi_\theta$) strictly clock the Kick, phase-locked 16th-note Rolling Bass (`ph_b = 2π f_bass t_b`), and 16th-note step-latching triggers.
* **Step-Latched Analog TB-303 Acid Lead + Dotted 3/16th Stereo Ping-Pong Delay:** Pitch, accent, and rests are latched on 16th-note boundaries using orthogonal syllable salience (`salZ`); `SlowG` drives 303 slide; `intTauMs` controls acid decay and dotted 3/16th ping-pong delay feedback.
* **WebGL2 Cortical Mandala (`visualizer.js`):** Renders the physical 26-mm layout (16 electrodes + crimson `REF` + emerald `GND`), 120-dipole web, 120 polar spectral rays, curved trajectory arc, and live Alpha/Beta & Fast-Gamma traveling-wave vectors.

---

## 5. Unclipped 16-CH Hardware Oscilloscope, 1–100 Hz Spectrum & Passive WM Quality Diagnostics (`DEBUG`)

Tapping **`DEBUG`** opens a real-time scientific & hardware verification bench (0.00% alteration or clipping of the raw ADC signal):
* **Left — 16-Channel Unclipped Raw ADC Oscilloscope:** Plots `lastRaw16` centered by per-channel window mean and scaled by the true global peak (`±scaleUv`, identical to `Neuro_Test_Bench_PRO_16CH`), with per-channel AC RMS (`µV`), yellow flat-pin warning (`< 0.25 µV`), and read-only red ADC rail indicator (`|raw| >= 0.98 * 1.2V / PGA`).
* **Top-Right — 40-Bin `1–100 Hz` Log-PSD Spectrum + Live $1/f$ Fit:** Displays the live log-power spectrum across `Δ, θ, α, β, sγ, fγ` bands with the dashed $1/f$ aperiodic line and 50 Hz mains marker.
* **Mid-Right — 6 Live Scrolling Filtered Band Waveforms:** Real-time temporal dynamics of `Δ 1-3Hz`, `θ 4-8Hz`, `α 9-13`, `β 14-29`, `sγ 31-55`, and `fγ 58-94`.
* **Bottom-Right — `WM QUALITY (0–100%)` + 5 Correlate LEDs (`CNT`, `50Hz`, `1/f`, `TORUS`, `SNR`) + 8 Phrygian Hodge Bars:** Quantifies hardware contact quality, 2D toroidal working memory structure (`FitR`, `LGA`), `WM_SNR`, `Deff`, and live melodic steering.

---

## 6. Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & Verified SPI Truth)

* **GATT Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
* **Data Characteristic (`NOTIFY`):** `beb5483e-36e1-4688-b7f5-ea07361b26a8` (51-byte packets: `0xA0`, `packetId`, 16 × 24-bit signed big-endian samples, `0xC0`)
* **Command Characteristic (`WRITE` / `NOTIFY`):** `c0de0001-36e1-4688-b7f5-ea07361b26a8`
  * **Zero Assumed Defaults:** On connection and after every parameter change, `app.js` reads back the actual `ADS131M08` silicon registers (`0x03` OSR/SPS mask `0x001C`, `0x04`/`0x05` GAIN1/2 mask `0x7777`, `0x08` DC Block mask `0x000F`, `0x09 + i*5` MUX mask `0x0003`) and updates `currentPGA`, `currentSPS`, `MUX`, and `DCBlk` strictly from verified chip readback.

---

## 7. Local Development & Secure Context Testing

```bash
git clone https://github.com/neuroidss/neuro_pedal_web.git
cd neuro_pedal_web
python3 -m http.server 8080 --bind 127.0.0.1
# Open http://localhost:8080 in Chrome / Edge
```

---

## 8. Related Repositories & Ecosystem

* **Hardware Schematics, KiCad PCB & Firmware (`CERN-OHL-S v2` / `AGPL-3.0`):** [neuroidss/FreeEEG16-alpha2](https://github.com/neuroidss/FreeEEG16-alpha2)
* **Desktop CUDA / Triton / `CUDAGraph` & 100% GPU GLSL Zero-Copy PBO Engine (`RTX 3060` / `Tang 20K FPGA`):** [neuroidss/neuro_pedal_gpu](https://github.com/neuroidss/neuro_pedal_gpu)

---

## 9. License & Scientific References (Verified DOIs)

* **License:** GNU Affero General Public License v3.0 (`AGPL-3.0`) ([https://www.gnu.org/licenses/agpl-3.0](https://www.gnu.org/licenses/agpl-3.0)).

1. <a id="ref-1"></a>**Belinskaia, A., Smetanin, N., Lebedev, M., & Ossadtchi, A. (2020).** *Short-delay neurofeedback facilitates training of the parietal alpha rhythm.* J. Neural Eng., 17(6), 066012. [https://doi.org/10.1088/1741-2552/abc8d7](https://doi.org/10.1088/1741-2552/abc8d7)
2. <a id="ref-4"></a>**Makarova, M., Fedosov, N., Nekrasova, J., & Ossadtchi, A. (2025).** *Hardware-enabled low latency rhythmic brain state tracking for brain stimulation applications (HarPULL).* NeuroImage, 319, 121437. [https://doi.org/10.1016/j.neuroimage.2025.121437](https://doi.org/10.1016/j.neuroimage.2025.121437)
3. <a id="ref-5"></a>**Bruña, R., Maestú, F., & Pereda, E. (2018).** *Phase Locking Value revisited: teaching new tricks to an old dog.* J. Neural Eng., 15(5), 056011. [https://doi.org/10.1088/1741-2552/aacfe4](https://doi.org/10.1088/1741-2552/aacfe4)
4. <a id="ref-6"></a>**Miller, E. K., Lundqvist, M., & Bastos, A. M. (2018).** *Working Memory 2.0.* Neuron, 100(2), 463–475. [https://doi.org/10.1016/j.neuron.2018.09.023](https://doi.org/10.1016/j.neuron.2018.09.023)
5. <a id="ref-9"></a>**Ding, N., Melloni, L., Zhang, H., Tian, X., & Poeppel, D. (2016).** *Cortical tracking of hierarchical linguistic structures in connected speech.* Nature Neuroscience, 19(1), 158–164. [https://doi.org/10.1038/nn.4186](https://doi.org/10.1038/nn.4186)
6. <a id="ref-10"></a>**Fan, Y., Wang, M., Ding, N., & Luo, H. (2024).** *Two-dimensional neural geometry underpins hierarchical organization of sequence in human working memory.* Nature Human Behaviour, 8, 2150–2163. [https://doi.org/10.1038/s41562-024-02047-8](https://doi.org/10.1038/s41562-024-02047-8)
7. <a id="ref-11"></a>**Chen, J., Zhang, C., Hu, P., Min, B., & Wang, L. (2024).** *Flexible control of sequence working memory in the macaque frontal cortex.* Neuron, 112(20), 3502–3514. [https://doi.org/10.1016/j.neuron.2024.07.024](https://doi.org/10.1016/j.neuron.2024.07.024)
8. <a id="ref-13"></a>**Bieri, K. W., Bobbitt, K. N., & Colgin, L. L. (2014).** *Slow and fast gamma rhythms coordinate different spatial coding modes in hippocampal place cells.* Neuron, 82(3), 670–681. [https://doi.org/10.1016/j.neuron.2014.03.013](https://doi.org/10.1016/j.neuron.2014.03.013)
9. <a id="ref-14"></a>**Dickey, C. W., et al. (2022).** *Widespread ripples synchronize human cortical activity during sleep, waking, and memory recall.* PNAS, 119(28), e2107797119. [https://doi.org/10.1073/pnas.2107797119](https://doi.org/10.1073/pnas.2107797119)
10. <a id="ref-16"></a>**Hawkins, J., Leadholm, N., & Clay, V. (2025/2026).** *The Thousand Brains Theory 2.0: An Extension for the Long-Range Connections of the Neocortical Heterarchy.* arXiv:2507.05888. [https://doi.org/10.48550/arXiv.2507.05888](https://doi.org/10.48550/arXiv.2507.05888)
11. <a id="ref-17"></a>**Gao, R., van den Brink, R. L., Pfeffer, T., & Voytek, B. (2020).** *Neuronal timescales are functionally dynamic and shaped by cortical microarchitecture.* eLife, 9, e61277. [https://doi.org/10.7554/eLife.61277](https://doi.org/10.7554/eLife.61277)
12. <a id="ref-18"></a>**Capilla, A., et al. (2022).** *The natural frequencies of the resting human brain: An MEG-based atlas.* NeuroImage, 258, 119373. [https://doi.org/10.1016/j.neuroimage.2022.119373](https://doi.org/10.1016/j.neuroimage.2022.119373)
13. <a id="ref-21"></a>**Luo, C., & Ester, E. F. (2025).** *Traveling waves link human visual and frontal cortex during working memory–guided behavior.* PNAS, 122(30), e2415573122. [https://doi.org/10.1073/pnas.2415573122](https://doi.org/10.1073/pnas.2415573122)
14. <a id="ref-23"></a>**Yang, B., & Yu, S. (2026).** *Orthogonal-rotational dynamics supports efficient encoding and updating for streaming information in working memory.* J. Neurosci., 46(3), e2220242025. [https://doi.org/10.1523/JNEUROSCI.2220-24.2025](https://doi.org/10.1523/JNEUROSCI.2220-24.2025)
15. <a id="ref-24"></a>**Han, H.-B., Brincat, S. L., Buschman, T. J., & Miller, E. K. (2026).** *Working memory readout varies with frontal theta rhythms.* Neuron, 114, 1–8. [https://doi.org/10.1016/j.neuron.2025.09.031](https://doi.org/10.1016/j.neuron.2025.09.031)
16. <a id="ref-25"></a>**Lee, H. S., et al. (2022).** *Individual finger movement decoding using a novel ultra-high-density electroencephalography-based brain-computer interface system.* Frontiers in Neuroscience, 16:1009878. [https://doi.org/10.3389/fnins.2022.1009878](https://doi.org/10.3389/fnins.2022.1009878)
17. <a id="ref-26"></a>**Li, J., Chen, J., Zhang, C., Tang, C., Xie, Y., & Wang, L. (2025).** *Flexible use of limited resources for sequence working memory in macaque prefrontal cortex.* Nature Communications, 16, 10386. [https://doi.org/10.1038/s41467-025-65423-w](https://doi.org/10.1038/s41467-025-65423-w)
18. <a id="ref-27"></a>**D'Agostino, F., Gilbert, A., Keller, S., Kapoor, J., Reategui, N., ... Bethge, M., Tolias, A. S., & Willeke, K. F. (2026).** *Evaluating Neural Data Tokenizers: A Framework for Assessing Learned Representations of Spiking Activity.* NeurIPS 2026 (Track on Evaluations and Datasets). [https://github.com/enigma-brain/ntt](https://github.com/enigma-brain/ntt)

