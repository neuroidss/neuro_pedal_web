# 🧠 NeuroPedal 23,040-D Web — Zero-Install Web-BLE, AudioWorklet & WebGL2 Toroidal Cortical Synthesizer

### Sub-Millisecond Browser-Native Causal Working Memory Engine (`6 Bands × 4 Delta Slots × 8 Theta Slots × 120 Dipoles`), Independent $\Delta \times \theta$ Toroidal Clocks, Direct `6 × 120-D` Multi-Dimensional Synthesis, 136-Dipole `FreeEEG16-alpha2` Traveling-Wave Geometry, and Live Web-BLE Closed-Loop Neurofeedback

[![Live Demo](https://img.shields.io/badge/Live_App-Launch_NeuroPedal_Web-2ee6a6?style=for-the-badge)](https://neuroidss.github.io/neuro_pedal_web/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg?style=for-the-badge)](https://www.gnu.org/licenses/agpl-3.0)
[![Web-BLE](https://img.shields.io/badge/API-Web_Bluetooth_%7C_AudioWorklet-0284c7?style=for-the-badge)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API)
[![WebGL2](https://img.shields.io/badge/GPU-WebGL2_GLSL_300_es-f5b041?style=for-the-badge)](https://www.khronos.org/webgl/)

[![DOI:10.1088/1741-2552/abc8d7](https://img.shields.io/badge/DOI-10.1088%2F1741--2552%2Fabc8d7-ff6b6b.svg)](https://doi.org/10.1088/1741-2552/abc8d7)
[![DOI:10.1016/j.neuroimage.2025.121437](https://img.shields.io/badge/DOI-10.1016%2Fj.neuroimage.2025.121437-ff6b6b.svg)](https://doi.org/10.1016/j.neuroimage.2025.121437)
[![DOI:10.1088/1741-2552/aacfe4](https://img.shields.io/badge/DOI-10.1088%2F1741--2552%2Faacfe4-yellow.svg)](https://doi.org/10.1088/1741-2552/aacfe4)
[![DOI:10.1016/j.neuron.2018.09.023](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2018.09.023-purple.svg)](https://doi.org/10.1016/j.neuron.2018.09.023)
[![DOI:10.1038/s41562-024-02047-8](https://img.shields.io/badge/DOI-10.1038%2Fs41562--024--02047--8-brightgreen.svg)](https://doi.org/10.1038/s41562-024-02047-8)
[![DOI:10.1016/j.neuron.2024.07.024](https://img.shields.io/badge/DOI-10.1016%2Fj.neuron.2024.07.024-red.svg)](https://doi.org/10.1016/j.neuron.2024.07.024)
[![DOI:10.1073/pnas.2107797119](https://img.shields.io/badge/DOI-10.1073%2Fpnas.2107797119-green.svg)](https://doi.org/10.1073/pnas.2107797119)
[![DOI:10.48550/arXiv.2507.05888](https://img.shields.io/badge/arXiv-2507.05888-b31b1b.svg)](https://doi.org/10.48550/arXiv.2507.05888)

---

## 🌐 Live Interactive App

👉 **[Launch NeuroPedal 23,040-D Web](https://neuroidss.github.io/neuro_pedal_web/)**

* **No EEG hardware required to test:** Tap **`DEMO SIM (NO EEG)`** to run the built-in 6-band + 136-dipole traveling-wave + cortical ripple EEG generator driving the direct `6 × 120-D` modal synthesizer and WebGL2 cortical mandala in real time.
* **With `FreeEEG16-alpha2` hardware:** Tap **`1. CONNECT BLE + AUDIO`** in Chrome (Desktop / Android), the native Android APK release, or Bluefy (iOS) to stream 16-channel uHD EEG directly from the 26 mm sensor patch into the browser with zero server round-trip.

---

## 📑 Table of Contents
1. [Overview & Motivation](#1-overview--motivation)
2. [Zero-Build Modular Architecture](#2-zero-build-modular-architecture)
3. [Mathematical Core: 23,040-D Toroidal Working Memory & 136-Dipole Geometry](#3-mathematical-core-23040-d-toroidal-working-memory--136-dipole-geometry)
4. [Direct 6 × 120-D Multi-Dimensional Synthesis & WebGL2 Cortical Mandala](#4-direct-6--120-d-multi-dimensional-synthesis--webgl2-cortical-mandala)
5. [Passive Zero-Calibration Closed-Loop Diagnostics (`REG`, `INT`, `AUD`, `VIS`, `RDM`)](#5-passive-zero-calibration-closed-loop-diagnostics-reg-int-aud-vis-rdm)
6. [Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & SPI)](#6-hardware-protocol-freeeeg16-alpha2-web-ble--spi)
7. [Local Development & Secure Context Testing](#7-local-development--secure-context-testing)
8. [Related Repositories & Ecosystem](#8-related-repositories--ecosystem)
9. [License & Scientific References (Verified DOIs)](#9-license--scientific-references-verified-dois)

---

## 1. Overview & Motivation

**NeuroPedal Web** brings a full-rank **23,040-dimensional causal Working Memory & direct `6 × 120-D` cortical synthesizer** directly into mobile and desktop web browsers using pure client-side Web APIs (**Web Bluetooth**, **AudioWorklet**, and **WebGL2**)—with **zero backend servers, zero build steps, and zero external dependencies**.

Conventional browser EEG tools rely on 250–500 ms FFT windows that miss the **< 10 ms synaptic plasticity window** (*Belinskaia et al., 2020*; *Smetanin et al., 2020*; *Semenkov et al., 2023*; *Makarova et al., 2025*) [[1]](#ref-1)[[2]](#ref-2)[[3]](#ref-3)[[4]](#ref-4) and collapse 16 channels into scalar band powers or linear 1D difference vectors. Our engine executes **zero FFTs, zero complex types, zero `atan2` calls, and zero heap allocations in the audio loop**, running the entire 48-resonator × 16-channel ENBW-normalized filterbank, 136-dipole `ciPLV` field, and 120-mode cross-modulated FM/harmonic synthesizer inside a dedicated real-time `AudioWorkletProcessor` thread while a 60 FPS WebGL2 fragment shader renders the physical 26-mm cortical manifold on the device GPU.

---

## 2. Zero-Build Modular Architecture

The repository consists of **4 self-contained files** ready for direct static hosting on GitHub Pages (plus an automated GitHub Actions workflow `.github/workflows/build-android.yml` compiling a cryptographically attested Android APK via Capacitor):

| File | Role | Execution Thread / Hardware |
| :--- | :--- | :--- |
| **`index.html`** | Responsive mobile-first HUD, 3 real-time telemetry pills (`RΔ`, `Rθ (Hz | θ/Δ)`, `Gate`, `RMS`, `1/f`, `In`, `LGA`, `FitR`, `HRS`, `CoRip`, `W_bg`, `REG`, `INT`, `AUD`, `VIS`, `Drops`), and controls. | Main UI Thread |
| **`worklet.js`** | Full **23,040-D Working Memory Core**, 136-dipole 26-mm physical geometry (`16 active + REF + GND`), per-dipole 120-D Push-Pull Gate-In & Beta Clear-Out, independent $\Delta \times \theta$ toroidal clocks, direct **`6 × 120-D` multi-dimensional synthesizer** (`50..6400 Hz`), and passive 16-ch TRF/RDM diagnostics. | Dedicated Real-Time Audio Thread (`AudioWorkletProcessor`, zero-GC) |
| **`visualizer.js`** | Physical 26-mm `FreeEEG16-alpha2` projection (`16 active electrodes + REF + GND`) and **WebGL2 Fragment Shader** (`#version 300 es`) rendering the 120-dipole web, 120 polar spectral rays, toroidal trajectory arc, and live Alpha/Beta & Fast-Gamma traveling-wave arrows. | Mobile / Desktop GPU (60 FPS) |
| **`app.js`** | **Web Bluetooth (Web-BLE)** & native Capacitor BLE driver, verified SPI register bridge (`PGA Gain` & `250/500 SPS` live switching), `getUserMedia` microphone routing, OLED power-save blackout mode, and telemetry bridge. | Main UI Thread |

---

## 3. Mathematical Core: 23,040-D Toroidal Working Memory & 136-Dipole Geometry

1. **Independent $\Delta \times \theta$ Toroidal Phase Clocks ($R_\Delta, R_\theta, f_\theta / f_\Delta$):**
   Delta ($1.15–3.10\text{ Hz}$) and Theta ($3.50–8.80\text{ Hz}$) Kuramoto PLLs run at their true independent cortical frequencies without any fixed 1:4 lock, winding quasi-periodically around the 2-torus $T^2 = S^1_\Delta \times S^1_\theta$ (*Ding et al., 2016; Fan et al., 2024*) [[9]](#ref-9)[[10]](#ref-10).
2. **Physical 26-mm `FreeEEG16-alpha2` 136-Dipole Field (`16 Active + REF + GND`):**
   Combines all $\binom{16}{2} = 120$ inter-electrode dipoles with the $16$ radial electrode-to-REF dipoles (`REF` at $+5.50, 0.0\text{ mm}$; `GND` at $-5.49, 0.0\text{ mm}$, cf. *Lee et al., 2022*) [[25]](#ref-25) to track 2D cortical traveling-wave velocity vectors and the **TBT-2.0 rotation-invariant relative angle $\cos\Delta\alpha_{\beta\gamma}$** (*Hawkins, Ahmad, & Cui, 2017; Hawkins, Leadholm, & Clay, 2025/2026; Luo & Ester, 2025; Zeng et al., 2026*) [[15]](#ref-15)[[16]](#ref-16)[[21]](#ref-21)[[22]](#ref-22).
3. **ENBW-Normalized 6-Band Filterbank & Energy-Weighted 8-Bin `ciPLV`:**
   Across **6 neurophysiological bands** (`0: Delta 1.1–3.4 Hz`, `1: Theta 3.8–8.4 Hz`, `2: Alpha/Beta 9.2–28.8 Hz`, `3: Slow Gamma 31–55 Hz`, `4: Fast Gamma 58–94 Hz`, `5: Cortical Ripples 80–99 Hz`), complex phasor cross-products are energy-pooled across the 8 sub-bins *prior* to regularized `ciPLV` normalization (*Bruña, Maestú, & Pereda, 2018*) [[5]](#ref-5), eliminating small-$B\tau$ noise floor jumps with zero added delay.
4. **Full-Rank 120-D Per-Dipole Push-Pull Gate-In & Beta Clear-Out (*Miller, Lundqvist, & Bastos, 2018*):**
   Every dipole $d \in \{0..119\}$ maintains its own ENBW-normalized log-PSD z-scores (`Alpha`, `Beta`, `SlowG`, `FastG`), driving per-dipole `gateIn120`, per-dipole `clearOut120`, and per-dipole `prosp120` (*Bastos et al., 2015, 2020; Miller et al., 2018; Colgin et al., 2009; Bieri et al., 2014*) [[6]](#ref-6)[[7]](#ref-7)[[8]](#ref-8)[[12]](#ref-12)[[13]](#ref-13) into the **23,040-D Bar Pattern Tensor ($\mathbf{M}_{\text{bar}} \in \mathbb{R}^{6 \times 4 \times 8 \times 120}$)** with zero scalar collapse.

---

## 4. Direct 6 × 120-D Multi-Dimensional Synthesis & WebGL2 Cortical Mandala

### Direct `6 × 120-D` Audio Synthesis (`worklet.js` — Zero Linear Reductions)
Instead of reducing $\mathbf{M}_{\text{bar}}$ to linear 1D difference vectors (`Chord`, `Sagitta`, `Temporality`) or feeding debug scalars into audio, the synthesizer reads the full-rank **`6 × 120-D` cortical slice $\mathbf{W}_{6 \times 120}(\phi_\Delta, \phi_\theta)$** directly:
* **`Psytrance` (7 Styles + `Style Assist`):** Kick is clocked by true Delta phase $\phi_\Delta$; Rolling Acid Bass and 2D toroidal matrix steps are clocked by **independent Theta phase $\phi_\theta$** (*Han, Brincat, Buschman, & Miller, 2026*) [[24]](#ref-24).
* **120-D Harmonic Meaning Lattice & Cross-Band FM/PM:** Layer $\mathbf{W}_2$ (Alpha/Beta top-down model) cross-resonates fifth (`±10`) and octave (`±17`) neighbors of Gamma ($\mathbf{W}_3, \mathbf{W}_4$), while $\mathbf{W}_3$ (SlowG memory) directly phase-modulates the 120 FastG ($\mathbf{W}_4$) modal carriers and $\mathbf{W}_5$ (anti-EMG 89.5 Hz co-ripples, *Dickey et al., 2022*) [[14]](#ref-14) injects crystalline 2nd/3rd harmonic binding transients.
* **`Generator` & `Mic Duet` (`accompaniment`):** Drumless 6×120-D toroidal working-memory field or live guitar/voice 120-band sympathetic resonator duet.

### Visual Cortical Mandala (`visualizer.js`)
* **True 26-mm `FreeEEG16-alpha2` Layout:** Renders all 16 active electrodes at their exact physical coordinates alongside the glowing crimson **`REF` pin (`+5.50, 0`)** and emerald **`GND` pin (`-5.49, 0`)**.
* **120-Dipole Web, Polar Spectral Crown & Traveling-Wave Arrows:** Displays live 2D traveling-wave vectors for Alpha/Beta (red) and Fast Gamma (cyan) plus the orbiting 120-D state trajectory.

---

## 5. Passive Zero-Calibration Closed-Loop Diagnostics (`REG`, `INT`, `AUD`, `VIS`, `RDM`)

Computed strictly in a passive read-only diagnostic branch (0.00% influence on audio generation):
* **`1/f`, `LGA`, `FitR`, `HRS`:** ENBW-normalized aperiodic $1/f$ E/I slope (*Frelih et al., 2024/2025*) [[20]](#ref-20) and online Toroidal ($S^1_G \times S^1_L$) `16×16` Mahalanobis RDM fitted against 171 parametric `(LGA, LGS)` models (*Fan et al., 2024; Chen et al., 2024; Yang & Yu, 2025/2026*) [[10]](#ref-10)[[11]](#ref-11)[[23]](#ref-23).
* **`AUD` & `VIS` (16-Channel Multivariate Causal vs. Acausal TRF):** Correlates 16-channel 1–28 Hz EEG against the user's own endogenous 120-D audio onset flux and endogenous 120-D visual motion flux across 12 causal lags (`+48..+224 ms`) vs. 12 acausal null lags (`-224..-48 ms`).
* **`REG` & `INT` (Stimulus-Relative 6-Region Classifier):** Identifies `Oz`, `Pz`, `Cz`, `FCz`, `F3/F4`, or `Fpz/AFz` in real time by fusing evoked A/V latency and modality contrast with causal Intrinsic Neural Timescale (`INT`, *Gao et al., 2020*) [[17]](#ref-17), Natural Peak Frequency (*Capilla et al., 2022; Keitel & Gross, 2016*) [[18]](#ref-18)[[19]](#ref-19), and passive EOG dipole density.

---

## 6. Hardware Protocol (`FreeEEG16-alpha2` Web-BLE & SPI)

Compatible directly with the **26 mm `FreeEEG16-alpha2`** uHD patch (16 active channels + local Ref & GND on a single 26 mm circular PCB):

* **GATT Service UUID:** `4fafc201-1fb5-459e-8fcc-c5c9c331914b`
* **Data Characteristic (`NOTIFY`):** `beb5483e-36e1-4688-b7f5-ea07361b26a8` (51-byte packets: `0xA0` header, `packetId`, 16 × 24-bit signed big-endian samples, `0xC0` footer)
* **Command Characteristic (`WRITE` / `NOTIFY`):** `c0de0001-36e1-4688-b7f5-ea07361b26a8` (verified register read/write bridge for live `PGA Gain` `1x..128x` on regs `0x04`/`0x05`, `Sample Rate` `250/500 SPS` on reg `0x03`, and `DC Block` on reg `0x08`)

---

## 7. Local Development & Secure Context Testing

Web Bluetooth and `AudioWorklet` require a **Secure Context** (`https://` or `http://localhost`).

### Desktop Localhost (No SSL required)
```bash
git clone https://github.com/neuroidss/neuro_pedal_web.git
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

## 8. Related Repositories & Ecosystem

* **Hardware Schematics, KiCad PCB & Firmware (`CERN-OHL-S v2` / `AGPL-3.0`):** [neuroidss/FreeEEG16-alpha2](https://github.com/neuroidss/FreeEEG16-alpha2)
* **Desktop CUDA / Triton / `CUDAGraph` & 100% GPU GLSL Zero-Copy PBO Engine (`RTX 3060` / `Tang 20K FPGA`):** [neuroidss/neuro_pedal_gpu](https://github.com/neuroidss/neuro_pedal_gpu)

---

## 9. License & Scientific References (Verified DOIs)

* **License:** Licensed under the **GNU Affero General Public License v3.0 (`AGPL-3.0`)** ([https://www.gnu.org/licenses/agpl-3.0](https://www.gnu.org/licenses/agpl-3.0)). Commercial / non-AGPL licensing with grant-back terms is available upon request from the author.

### Selected Scientific Foundations
1. <a id="ref-1"></a>**Belinskaia, A., Smetanin, N., Lebedev, M., & Ossadtchi, A. (2020).** *Short-delay neurofeedback facilitates training of the parietal alpha rhythm.* Journal of Neural Engineering, 17(6), 066012. [https://doi.org/10.1088/1741-2552/abc8d7](https://doi.org/10.1088/1741-2552/abc8d7)
2. <a id="ref-2"></a>**Smetanin, N., Belinskaya, A., Lebedev, M., & Ossadtchi, A. (2020).** *Digital filters for low-latency quantification of brain rhythms in real time.* Journal of Neural Engineering, 17(4), 046022. [https://doi.org/10.1088/1741-2552/ab890f](https://doi.org/10.1088/1741-2552/ab890f)
3. <a id="ref-3"></a>**Semenkov, I., Fedosov, N., Makarov, I., & Ossadtchi, A. (2023).** *Real-time low latency estimation of brain rhythms with deep neural networks.* Journal of Neural Engineering, 20(5), 056008. [https://doi.org/10.1088/1741-2552/acf7f3](https://doi.org/10.1088/1741-2552/acf7f3)
4. <a id="ref-4"></a>**Makarova, M., Fedosov, N., Nekrasova, J., & Ossadtchi, A. (2025).** *Hardware-enabled low latency rhythmic brain state tracking for brain stimulation applications (HarPULL).* NeuroImage, 319, 121437. [https://doi.org/10.1016/j.neuroimage.2025.121437](https://doi.org/10.1016/j.neuroimage.2025.121437)
5. <a id="ref-5"></a>**Bruña, R., Maestú, F., & Pereda, E. (2018).** *Phase Locking Value revisited: teaching new tricks to an old dog.* Journal of Neural Engineering, 15(5), 056011. [https://doi.org/10.1088/1741-2552/aacfe4](https://doi.org/10.1088/1741-2552/aacfe4)
6. <a id="ref-6"></a>**Miller, E. K., Lundqvist, M., & Bastos, A. M. (2018).** *Working Memory 2.0.* Neuron, 100(2), 463–475. [https://doi.org/10.1016/j.neuron.2018.09.023](https://doi.org/10.1016/j.neuron.2018.09.023)
7. <a id="ref-7"></a>**Bastos, A. M., Vezoli, J., Bosman, C. A., Schoffelen, J.-M., Oostenveld, R., Dowdall, J. R., De Weerd, P., Kennedy, H., & Fries, P. (2015).** *Visual areas exert feedforward and feedback influences through distinct frequency channels.* Neuron, 85(2), 390–401. [https://doi.org/10.1016/j.neuron.2014.12.018](https://doi.org/10.1016/j.neuron.2014.12.018)
8. <a id="ref-8"></a>**Bastos, A. M., Lundqvist, M., Waite, A. S., Kopell, N., & Miller, E. K. (2020).** *Layer and rhythm specificity for predictive routing.* Proceedings of the National Academy of Sciences (PNAS), 117(49), 31459–31469. [https://doi.org/10.1073/pnas.2014868117](https://doi.org/10.1073/pnas.2014868117)
9. <a id="ref-9"></a>**Ding, N., Melloni, L., Zhang, H., Tian, X., & Poeppel, D. (2016).** *Cortical tracking of hierarchical linguistic structures in connected speech.* Nature Neuroscience, 19(1), 158–164. [https://doi.org/10.1038/nn.4186](https://doi.org/10.1038/nn.4186)
10. <a id="ref-10"></a>**Fan, Y., Wang, M., Ding, N., & Luo, H. (2024).** *Two-dimensional neural geometry underpins hierarchical organization of sequence in human working memory.* Nature Human Behaviour, 8, 2150–2163. [https://doi.org/10.1038/s41562-024-02047-8](https://doi.org/10.1038/s41562-024-02047-8)
11. <a id="ref-11"></a>**Chen, J., Zhang, C., Hu, P., Min, B., & Wang, L. (2024).** *Flexible control of sequence working memory in the macaque frontal cortex.* Neuron, 112(20), 3502–3514. [https://doi.org/10.1016/j.neuron.2024.07.024](https://doi.org/10.1016/j.neuron.2024.07.024)
12. <a id="ref-12"></a>**Colgin, L. L., Denninger, T., Fyhn, M., Hafting, T., Bonnevie, T., Jensen, O., Moser, M.-B., & Moser, E. I. (2009).** *Frequency of gamma oscillations routes flow of information in the hippocampus.* Nature, 462(7271), 353–357. [https://doi.org/10.1038/nature08573](https://doi.org/10.1038/nature08573)
13. <a id="ref-13"></a>**Bieri, K. W., Bobbitt, K. N., & Colgin, L. L. (2014).** *Slow and fast gamma rhythms coordinate different spatial coding modes in hippocampal place cells.* Neuron, 82(3), 670–681. [https://doi.org/10.1016/j.neuron.2014.03.013](https://doi.org/10.1016/j.neuron.2014.03.013)
14. <a id="ref-14"></a>**Dickey, C. W., Verzhbinsky, I. A., Jiang, X., Rosen, B. Q., Kajfez, S., Stedelin, B., Shih, J. J., Ben-Haim, S., Raslan, A. M., Eskandar, E. N., Gonzalez-Martinez, J., Cash, S. S., & Halgren, E. (2022).** *Widespread ripples synchronize human cortical activity during sleep, waking, and memory recall.* Proceedings of the National Academy of Sciences (PNAS), 119(28), e2107797119. [https://doi.org/10.1073/pnas.2107797119](https://doi.org/10.1073/pnas.2107797119)
15. <a id="ref-15"></a>**Hawkins, J., Ahmad, S., & Cui, Y. (2017).** *A Theory of How Columns in the Neocortex Enable Learning the Structure of the World.* Frontiers in Neural Circuits, 11:81. [https://doi.org/10.3389/fncir.2017.00081](https://doi.org/10.3389/fncir.2017.00081)
16. <a id="ref-16"></a>**Hawkins, J., Leadholm, N., & Clay, V. (2025/2026).** *The Thousand Brains Theory 2.0: An Extension for the Long-Range Connections of the Neocortical Heterarchy.* arXiv:2507.05888 [q-bio.NC]. [https://doi.org/10.48550/arXiv.2507.05888](https://doi.org/10.48550/arXiv.2507.05888)
17. <a id="ref-17"></a>**Gao, R., van den Brink, R. L., Pfeffer, T., & Voytek, B. (2020).** *Neuronal timescales are functionally dynamic and shaped by cortical microarchitecture.* eLife, 9, e61277. [https://doi.org/10.7554/eLife.61277](https://doi.org/10.7554/eLife.61277)
18. <a id="ref-18"></a>**Capilla, A., Arana, L., García-Huéscar, M., Melcón, M., Gross, J., & Campo, P. (2022).** *The natural frequencies of the resting human brain: An MEG-based atlas.* NeuroImage, 258, 119373. [https://doi.org/10.1016/j.neuroimage.2022.119373](https://doi.org/10.1016/j.neuroimage.2022.119373)
19. <a id="ref-19"></a>**Keitel, A., & Gross, J. (2016).** *Individual Human Brain Areas Can Be Identified from Their Characteristic Spectral Activation Fingerprints.* PLOS Biology, 14(6), e1002498. [https://doi.org/10.1371/journal.pbio.1002498](https://doi.org/10.1371/journal.pbio.1002498)
20. <a id="ref-20"></a>**Frelih, T., Matkovič, A., Mlinarič, T., Bon, J., & Repovš, G. (2024/2025).** *Modulation of aperiodic EEG activity provides sensitive index of cognitive state changes during working memory task.* eLife, 13, RP101071. [https://doi.org/10.7554/eLife.101071](https://doi.org/10.7554/eLife.101071)
21. <a id="ref-21"></a>**Luo, C., & Ester, E. F. (2025).** *Traveling waves link human visual and frontal cortex during working memory-guided behavior.* Proceedings of the National Academy of Sciences (PNAS), 122(27), e2501342122. [https://doi.org/10.1073/pnas.2501342122](https://doi.org/10.1073/pnas.2501342122)
22. <a id="ref-22"></a>**Zeng, T., Hilla, Y., Peylo, C., Taylor, P., Imbach, L., Sarnthein, J., Alamia, A., & Sauseng, P. (2026).** *Traveling brain waves support flexible storage of human working memory.* bioRxiv. [https://doi.org/10.1101/2026.10.11.723309](https://doi.org/10.1101/2026.10.11.723309)
23. <a id="ref-23"></a>**Yang, Y.-P., & Yu, Q. (2025/2026).** *Orthogonal-rotational dynamics supports efficient encoding and updating for streaming information in working memory.* Journal of Neuroscience, 46(2), e1030252025. [https://doi.org/10.1523/JNEUROSCI.1030-25.2025](https://doi.org/10.1523/JNEUROSCI.1030-25.2025)
24. <a id="ref-24"></a>**Han, Z., Brincat, S. L., Buschman, T. J., & Miller, E. K. (2026).** *Working memory readout varies with frontal theta rhythms.* Neuron, 114(1), 158–171. [https://doi.org/10.1016/j.neuron.2025.10.029](https://doi.org/10.1016/j.neuron.2025.10.029)
25. <a id="ref-25"></a>**Lee, H. S., Schreiner, L., Jo, S.-H., Sieghartsleitner, S., Jordan, M., Pretl, H., Guger, C., & Park, H.-S. (2022).** *Individual finger movement decoding using a novel ultra-high-density electroencephalography-based brain-computer interface system.* Frontiers in Neuroscience, 16:1009878. [https://doi.org/10.3389/fnins.2022.1009878](https://doi.org/10.3389/fnins.2022.1009878)

