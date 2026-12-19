# Charter Studio

零商业 SDK 依赖的本地二次元 **Live2D-style 2.5D** 软体虚拟形象舞台与透明桌面挂件。支持 **冬日毛领制服、奶油白针织常服、Q 版** 一键热切换、**100% 离线 60FPS 摄像头面捕**，以及可随时扩展新服装、独立配饰与贴图表情的四层资产清单架构。

> 本项目为独立开源的 2.5D 软体渲染实现，未使用任何商业 SDK 或 `.moc3` 格式，与 Live2D Inc. 无任何关联。

---

## 核心特性

- **2.5D 软体网格与物理引擎（PixiJS v8）**
  - 4×4 三次贝塞尔 FFD 脸部透视变形 + 独立颈部/高领前后景层级（常服模式）+ 独立圆下巴模式（Q 版）。
  - 二阶阻尼双摆物理 + 几何保长重力垂发（前发、白挑染、后发、蝴蝶结飘带、2D 平面左右摆动猫尾）。
  - 眨眼/单眼 Wink 触发同侧猫耳轻颤、40 点精确眼白模板裁剪、四段互斥嘴型（冷萌闭嘴 / 微笑猫嘴 / 微张小口 / 小虎牙大笑）。
- **100% 离线本地摄像头面捕（MediaPipe Face Landmarker）**
  - 全部模型与 WASM 资源本地化托管于 `web/public/mediapipe/`，视频流完全不离机、不联网。
  - 内置 6 轴 3D 透视与戴眼镜补偿：3D 欧氏眼高宽比（EAR）+ 个人睁眼基准校准、侧头远侧眼防误闭、抬头看屏幕防误闭眼、低头防误触发飞机耳、双太阳穴中点解耦转头与身体平移。
- **无边框透明桌面挂件（Electron）**
  - 零标题栏/零边框直接悬浮在桌面，透明区域像素级鼠标穿透，左键拖拽任意移动（已针对 Windows 125%/150%/175% 缩放防拖拽放大）。
  - 按景别（脸部特写 / 半身展示 / 全身构图）与形态（常服 2K / Q 版）自动适配窗口比例，支持 Windows 原生右键菜单与系统托盘管理。
- **四层可扩展资产接口（`assets/avatar_manifest.json`）**
  - **Skin（形态）**：独立底图、图层、支点、景别预设与比例微调参数（已内置 `default` 常服 2K 与 `chibi` Q 版）。
  - **Outfit（换装）**：按图层 ID 覆盖（或 `null` 隐藏）衣着图层，复用同一颗头与全部表情。
  - **Accessory（独立配饰）**：支持 `head / body / ear_L / ear_R / eye_L / eye_R / mouth / root` 自动骨骼跟随，随时开关。
  - **Overlay（表情贴图）**：预留可开关透明叠加层（星星眼、流汗、墨镜等），可与表情预设联动。

---

## 快速启动

### 方式一：桌面透明挂件（推荐）
直接双击根目录的 [start_avatar.bat](start_avatar.bat)：
- 首次启动会自动安装依赖、构建前端产物，并在**项目根目录与 Windows 桌面**自动创建静默启动快捷方式 `Charter Studio.lnk`；
- 之后直接双击根目录或桌面的 `Charter Studio` 快捷方式即可约 1 秒直达透明桌面挂件，无常驻命令行黑框（若移动过文件夹，可运行 `start_avatar.bat shortcut` 一键刷新快捷方式路径）。

### 方式二：浏览器网页舞台
```powershell
start_avatar.bat web
```
或在 `web/` 目录手动运行：
```powershell
cd web
npm install
npm run dev
```

---

## 常用操作与快捷键

| 操作 / 快捷键 | 说明 |
| :--- | :--- |
| **右键人物** | 打开快捷菜单（切换面捕/鼠标/手动、表情预设、展示比例、形态与配饰、挂件尺寸、置顶、展开/收起控制台、退出） |
| **左键拖拽人物** | 挂件模式下移动桌面位置；网页模式下平移画布 |
| **鼠标滚轮** | 微调镜头缩放 |
| **`1` ~ `5`** | 切换 5 组预设表情（冷萌默认 / 虎牙轻笑 / 俏皮 Wink / 害羞飞机耳 / 微傲娇斜眼） |
| **`C`** | 面捕模式下回正头部基准面与个人眼型基准 |
| **`H`** | 展开 / 隐藏侧边「星穹瓷白画室」控制面板 |
| **`R`** | 一键复位姿态与物理链 |
| **`Space`** | 开关自动呼吸与自动眨眼 |

---

## 目录结构

```text
charter-studio/
├── assets/
│   ├── avatar_manifest.json       # 四层角色清单（形态 / 换装 / 配饰 / 表情贴图）
│   ├── charter_studio.*           # 桌面图标
│   └── models/
│       ├── winter_coat/           # 冬日毛领制服（初版）
│       ├── casual_knit/           # 奶油白针织常服
│       └── chibi/                 # Q 版
├── desktop/                       # Electron 无边框透明桌面挂件外壳与内置静态服务
├── docs/                          # 拆层提示词清单、角色最终提示词与路线图
├── shared/                        # rig_config 与 avatar_manifest JSON Schema 契约
├── tools/                         # Python 绿幕抠图、去绿边、自动对齐与 Rig 生成流水线
├── web/                           # PixiJS 渲染引擎、瓷白控制面板与 MediaPipe 面捕模块
├── LICENSE                        # 双轨授权（代码 MIT / 角色美术资产保留版权）
├── THIRD_PARTY_NOTICES.md         # 第三方依赖与离线模型版权声明
└── start_avatar.bat               # Windows 一键启动器（挂件模式 / web 网页模式）
```

---

## 扩展新形态 / 换装 / 配饰

详见[美术资产索引](assets/README.md)和[设定集与换装流程](docs/OUTFIT_AND_SHEET_WORKFLOW.md)。

1. **制作新形态或新服装图层**：参考 [docs/LAYERING_GUIDE_2K.md](docs/LAYERING_GUIDE_2K.md) 或 [docs/LAYERING_GUIDE_CHIBI.md](docs/LAYERING_GUIDE_CHIBI.md) 输出绿幕分层图，使用 Python 流水线自动抠图对齐：
   ```powershell
   python -m pip install -r tools/requirements.txt
   python tools/process_layers.py --base <底图> --head-meta <头图元数据> --input <绿幕目录> --output <输出目录>
   # Q 版大头娃娃可加 --no-neck-split 跳过独立脖子切分
   ```
2. **登记进清单**：在 [assets/avatar_manifest.json](assets/avatar_manifest.json) 中按 [shared/avatar_manifest.schema.json](shared/avatar_manifest.schema.json) 填入新条目即可热加载，无需改动引擎代码。

---

## 校验与测试

```powershell
# 前端类型检查与生产构建
npm --prefix web run build

# 面捕映射与 3D 透视补偿自动化测试
node web/src/tracking/tracking.test.mjs

# Python 抠图与对齐流水线自测
python tools/test_process_layers.py
```

---

## 致谢（Acknowledgements）

- **开源技术思路参考**（均遵循 MIT License，启发了本项目的软体网格、贝塞尔头部变形与阻尼物理设计）：
  - **iki**（Zeikar）
  - **mesh-avatar-studio**（Yuki Shindo）
  - **nano-live2d-studio**（NanoLive2D Studio Contributors）
- **核心开源生态**：[PixiJS](https://pixijs.com/)（MIT）、[Google MediaPipe](https://github.com/google-ai-edge/mediapipe)（Apache-2.0）、[Electron](https://www.electronjs.org/)（MIT）。
- **AI 创作与协作工具**：**OpenAI ChatGPT / GPT Image** 与 **Google Gemini**（参与了角色形象多轮迭代、Q 版大头娃娃化以及绿幕分层素材生成）。

---

## 许可证与免责声明（License & Disclaimer）

- **源代码（MIT License）**：除 `assets/` 目录外，本仓库中的全部引擎、桌面挂件壳、面捕模块、Python 拆层工具与文档均采用 MIT 协议开源，欢迎自由学习与二次开发。
- **角色美术资产（All Rights Reserved）**：`assets/` 目录下的原创角色立绘、Q 版形象、分层透明 PNG 与设定图**不包含在 MIT 授权内**，仅限随本项目本地运行与预览，未经作者许可禁止商用、冒充或单独再分发。如需使用本引擎驱动你自己的形象，替换 `assets/` 并在 `avatar_manifest.json` 注册即可。
- **第三方离线模型声明**：详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- **商标声明**：`Live2D` 为日本 Live2D Inc. 的注册商标；本项目为社区独立实现的 2.5D 网格动画工具，与 Live2D Inc. 无任何隶属或授权关系。

