# Charter-Live2D 项目实施路线图与多方协作分工

> **项目目标**：将最终定稿的二次元角色立绘，通过 **Gemini Pro 语义拆层 → 自动化抠图对齐 → 本机 Zero-SDK 网页可动控制台 → MediaPipe 本机摄像头实时面捕**，打造成流畅、精致、完全本地运行的可动虚拟形象。

---

## 一、全流程 5 大阶段

### Phase 0：基准原图入库与高清化（当前准备）
- **原图归档**：将 ChatGPT 导出的无损原图 PNG 放入 `assets/base.png`（当前已先备份对话上传版至 `assets/base_preview.jpg`）。
- **可选超分**：利用本机 Windows + RTX 独显（Real-ESRGAN Anime / Upscayl）将原图无损锐化至 2K 级，作为所有拆分图层的统一基准分辨率。

### Phase 1：Gemini Pro 语义拆层与遮挡补全（核心美术管线）
- **核心技巧（防白边杀手锏）**：角色包含大量奶白毛衣、雪白毛领、白挑染与白蕾丝，**严禁用白底抠图**！由于角色全身零纯绿色，统一指令 Gemini Pro 在 **纯绿幕背景（`#00FF00`）** 上输出各个对齐的独立部件，再由脚本自动 Chroma Key + 去绿边（Despill），边缘干净度媲美画师原稿 PSD。
- **分层策略（先 MVP 12 核心层跑通，再扩展至完整 20+ 精致层）**：
  - **MVP 第一批（先让全身活起来）**：
    1. `tail`：独立铃铛猫尾（补全尾根 + 可顺手抹掉铃铛两根小绳耳）
    2. `hair_back`：完整后发（补全颈肩后被遮挡区域）
    3. `body`：身体 + 外套 + 毛衣 + 怀表 + 裙子 + 双腿（擦除头部与前垂长发，补全毛领后方）
    4. `head_base`：纯净无五官脸底 + 脖子（擦除刘海/眉/眼/嘴，补全额头与脸颊）
    5. `eye_white_L` / `eye_white_R`：左右眼白蒙版底
    6. `iris_L` / `iris_R`：左右异色宝石瞳孔（左暖金 × 右冰蓝）
    7. `eyelid_L` / `eyelid_R`：左右眼眶与睫毛（含闭眼笑眼状态）
    8. `brow_L` / `brow_R`：左右眉毛
    9. `mouth_closed` / `mouth_open_fang`：平静闭嘴 + **张嘴露可爱小虎牙口腔**
    10. `ear_L` / `ear_R`：左右独立猫耳（左耳带银星耳夹）
    11. `hair_front`：前刘海 + 两侧贴脸长发（含左侧下巴至胸口雪白漂染缕；二期可拆为左/中/右三片增强立体晃动）
    12. `hair_bow`：右侧深蓝丝绒蝴蝶结 + 大虹彩珍珠球

### Phase 2：本地自动化抠图、像素对齐与配置打包（Asset Pipeline）
- 编写 Python 脚本 `tools/process_layers.py`，一键完成：
  1. **精准绿幕抠图 + 绿溢色去除（Despill）**；
  2. **像素级对齐校准**（基于特征点/相关性对齐到 `assets/base.png` 坐标系，解决 Gemini 偶发 2~5px 偏移）；
  3. 输出透明 RGBA PNG 到 `assets/models/winter_coat/layers/` 并自动生成基础 `rig_config.json`（Z-index、父子层级、枢轴点 `pivot`、边界框）。

### Phase 3：阶段一成果 —— 本机网页端可动舞台 + 右侧实时滑块控制台
- 技术栈：`Vite + TypeScript + PixiJS / WebGL2`（纯本地前端，零商业 Live2D SDK 依赖，参考 `Return7-T/nano-live2d-studio` 架构）。
- 核心动效能力：
  - **层级骨骼树 + 2.5D 转头视差/网格变形（Yaw / Pitch / Roll）**
  - **眼眶蒙版裁剪（Eye Mask）**：异色宝石瞳孔在眼白内丝滑跟随，不越界
  - **多通道弹簧物理（Spring Physics）**：转头/呼吸带动后发、白挑染侧发、猫耳、珍珠蝴蝶结与铃铛猫尾自然惯性晃动
  - **右侧高颜值滑块控制台**：实时拖动测试头 XYZ、左右眨眼（单眼 Wink）、眼神 XY（含鼠标跟随开关）、眉毛情绪、张嘴露小虎牙、害羞腮红、猫耳抖动/压耳、猫尾摆动、快捷键表情预设与枢轴点可视化微调器

### Phase 4：阶段二成果 —— 接入本机摄像头实时面捕
- 浏览器本地集成 **MediaPipe Face Landmarker（52 ARKit Blendshapes + 3D Head Pose）**，纯本机运行零隐私外传、RTX 独显满帧 60FPS。
- 加入 **One-Euro Filter 抗抖动平滑算法**，支持一键切换「手动滑块模式 / 鼠标跟随模式 / 本机摄像头实时面捕模式」，并预留 OBS 透明/纯色背景推流模式。

### Phase 5（远期彩蛋）：同人设 Q 版大头娃娃皮肤
- 复用同一套网页舞台与面捕系统，仅替换轻量 8~10 层 Q 版贴图即可一键切换。

---

## 二、三方并行协作分工（Antigravity × 你 × Codex）

为避免代码冲突，按目录与数据契约完全解耦，三线同时推进：

### 1. 你（使用 Gemini Pro 网页端）
- 负责按我出具的《Gemini 绿幕拆层提示词手册》逐层出图并丢进 `assets/models/winter_coat/raw_layers/`；
- 肉眼确认每张拆分部件的画风一致性。

### 2. 我（Antigravity 主控）
- 定义全局共享契约（`shared/types.ts`：`AvatarParams` 参数协议、`RigConfig` 图层配置协议）；
- 编写《Gemini Pro 绿幕拆层与遮挡补全逐层提示词手册》并逐张帮你验图防穿帮；
- 搭建 `web/` 核心 **2.5D 舞台渲染引擎、眼眶蒙版、弹簧物理系统与最终总联调**。

### 3. 可直接下派给 Codex 的 3 个独立任务包（互不打架，随时可并行开干！）

| 任务包 | 目标目录 | 任务范围 | 验收标准 |
| :--- | :--- | :--- | :--- |
| **Codex 任务包 1** | `tools/process_layers.py` | 编写纯 Python（OpenCV + Pillow + NumPy）绿幕抠图、去绿边 Despill、与基准图自动像素对齐、自动生成 `rig_config.json` 的 CLI 批处理工具 | 丢进任意绿幕测试图，一键输出无绿边透明 PNG 且与原图重合误差 `< 1px` |
| **Codex 任务包 2** | `web/src/ui/` | 严格按我定好的 `AvatarParams` TypeScript 类型，开发右侧毛玻璃滑块控制台、表情快捷预设栏、鼠标跟随开关、枢轴点（Pivot）调试面板 | 脱离真实渲染引擎也能用 Mock 状态跑通全部交互和数值绑定 |
| **Codex 任务包 3** | `web/src/tracking/` | 封装 `@mediapipe/tasks-vision` Face Landmarker 本地摄像头采集 + 头部欧拉角解算 + One-Euro Filter 抗抖动滤波 + 52 参数到 `AvatarParams` 的映射器 | 打开本地摄像头即可在回调里稳定输出 60FPS 平滑 `AvatarParams` JSON |
