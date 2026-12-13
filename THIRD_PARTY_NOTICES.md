# Third-Party Notices

This repository incorporates or depends on the following third-party open-source software and prebuilt runtime artifacts.

---

## 1. Bundled Offline Runtime Artifacts (`web/public/mediapipe/`)

### Google MediaPipe Tasks Vision & Face Landmarker Model
- **Files**: `web/public/mediapipe/face_landmarker.task`, `web/public/mediapipe/wasm/*`
- **Source**: https://github.com/google-ai-edge/mediapipe
- **License**: Apache License, Version 2.0
- **Copyright**: Copyright (c) Google LLC

Licensed under the Apache License, Version 2.0 (the "License"); you may not
use these files except in compliance with the License. You may obtain a copy
of the License at:

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
License for the specific language governing permissions and limitations under
the License.

---

## 2. Core Runtime & Build Dependencies (Installed via npm / pip)

| Package | License | Purpose |
| :--- | :--- | :--- |
| `pixi.js` | MIT | WebGL/WebGPU 2D mesh rendering |
| `@mediapipe/tasks-vision` | Apache-2.0 | Local face landmark & blendshape inference |
| `electron` | MIT | Frameless transparent desktop widget shell |
| `vite` | MIT | Frontend dev server & production bundler |
| `typescript` | Apache-2.0 | Type checking |
| `opencv-python` | Apache-2.0 / MIT | Chroma-keying, despill, and NCC layer alignment |
| `numpy` | BSD-3-Clause | Numerical image processing |
| `Pillow` | MIT-CMU | PNG/ICO image I/O |

---

## 3. Architectural Inspiration & Open-Source References

The 2.5D soft-body mesh deformation, Bezier FFD head projection, and damped
pendulum physics in `web/src/engine/` were independently written while drawing
conceptual inspiration from the following MIT-licensed community projects:

- **iki** — MIT License, Copyright (c) 2026 Zeikar
- **mesh-avatar-studio** — MIT License, Copyright (c) 2026 Yuki Shindo
- **nano-live2d-studio** — MIT License, Copyright (c) 2026 NanoLive2D Studio Contributors
