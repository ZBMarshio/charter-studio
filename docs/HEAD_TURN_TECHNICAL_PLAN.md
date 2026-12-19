# Charter Studio 头部转向技术方案

**状态**　设计提案，待美术与原型验证。适用范围为正面至左右约 30° 的二维角色转头。首个目标是让针织常服在左右半转时仍然像同一个角色。

**建议保留现有 PixiJS、TypeScript、MediaPipe 和 Electron。** 先用正面与左右两张半转稿确定脸形，在现有投影上增加按皮肤保存的局部校正。先验收脸部静态形状，再做发束遮挡，最后调动态跟随。首批只需新增两张头部参考稿，无需重画整套服装或制作九张完整角色贴图。

- [美术交付清单](#美术交付清单) · [实现与数据约定](#实现与数据约定) · [分期验收](#分期验收)
- [开源项目对比与源码索引](#开源项目对比与源码索引) · [现有换装与设定集流程](OUTFIT_AND_SHEET_WORKFLOW.md)

## 现状与判断

对照版本为 `81108de`（调整前）与 `c9988e5`（调整后）。此前对冬装和 Q 版进行了固定输入渲染，未用针织常服做运行时对比。当前[角色清单](../assets/avatar_manifest.json)已登记[针织常服设定集](../assets/models/casual_knit/sheets/turnaround.png)，但尚无对应的可播放 rig。先用已有皮肤验证接入和回退，常服拆层完成后再评审最终效果。

[BezierFFD.ts](../web/src/engine/BezierFFD.ts) 的 `sampleHeadTurn` 用五个横向采样点控制约 −29°、−15°、0°、15°、29° 的转角及脸颊、太阳穴和下颌偏移。[AvatarStage.ts](../web/src/engine/AvatarStage.ts) 组合头部变形、眼眶投影和表情。两版冬装满幅右转的几何估算如下，比例以各自正面为基准。

| 观察项 | 调整前 | 调整后 | 应当核对的观感 |
|---|---:|---:|---|
| 远眼眼睑宽度 | 58% | 约 76% | 远眼是否显得偏宽，眼尾是否顺着脸侧收窄 |
| 两眼中心间距 | 约 93% | 约 84% | 两眼是否挤向一处，鼻梁是否仍有空间 |
| 嘴部横移量 | 约 20 px | 约 47 px | 唇峰、鼻尖与下巴是否沿同一条面部中线移动 |

调整后远眼变宽、眼距收窄、嘴部横移增加，可能同时削弱转头感并放大五官滑动感。这是需要对照画稿验证的假设。表中数字来自特定版本和画幅，不能作为跨皮肤目标。即使再增加横向采样点，也需要先确定每个角度的目标形状。

## 美术交付清单

以[针织常服正面](../assets/models/casual_knit/base.png)为准。[侧面](../assets/models/casual_knit/sheets/side.png)用于核对额头、鼻尖、下颌和后脑轮廓，[细节页](../assets/models/casual_knit/sheets/details.png)用于核对角色特征。半转稿还需展示双眼、脸颊和鬓发之间的遮挡关系。

| 优先级 | 建议文件或图层 | 交付要求 |
|---|---|---|
| 首批 | `yaw_L.png`、`yaw_R.png` | 鼻尖分别朝画面左、右约 25°–30°。平视、无歪头、睁眼、轻微闭口笑，目光随头，头顶到颈根完整可见 |
| 首批 | 对应分层源稿或 `yaw_L_clear.png`、`yaw_R_clear.png` | 前发与细发带可隐藏。露出眉、眼角、太阳穴和双颊。显发与隐藏版严格重合 |
| 绑定前 | 正面头部拆层、裁切元数据 | 补齐发下脸底、颈部和领口。前发按 L/C/R 分片，保留原有眼白、虹膜、睫毛、眉和嘴的独立控制 |
| 有缺陷再补 | 鼻影、远眼眼线等局部差分 | 仅在几何校正后仍有线条挤压或缺失时增加。独立鼻部须清除脸底原痕 |
| 后续 | 抬头、低头及四个斜向参考 | 先评审水平转向。斜向只补确有需要的角度，可先用草图 |

建议将参考稿置于 `assets/models/casual_knit/sheets/head_turn/`，与运行时透明贴图分开。各角度共用画幅、颈根锚点、头部比例、镜头高度和光源，记录实际约定角度。保留原始画布坐标，裁切后用各自的 `head_crop_meta.json` 还原。不要沿用冬装的裁切偏移或按每张脸的包围盒重新缩放。

**左右统一按观众看向正面时的画面方位命名。** L 为金瞳与白挑染，R 为蓝瞳、泪痣和细发带。转头期间身份固定，禁止整图镜像生成另一侧。保留素面猫耳。左侧白挑染归 `hair_front_L`，中间刘海归 `hair_front_C`，右鬓发归 `hair_front_R`。另检查白挑染压在针织领口前方的部分。

## 实现与数据约定

以下文件名和接口均为拟议方案。参考图只参与离线标注，播放器无需加载画稿或外部模型。

### 1. 绑定到皮肤

建议在皮肤条目增加可选 `headPoseUrl`，指向同一皮肤的 `layers/head_pose.json`。换衣时沿用头部数据，换皮肤时重新加载。旧冬装、常服和 Q 版分别校准。切换前清空上一个皮肤的校正，异步加载结果按皮肤及版本核验后再启用。

| 配置字段 | 含义与约束 |
|---|---|
| `version`、`skinId`、`rigRevision` | 标识配置版本、所属皮肤及头部绑定版本。头部点序、网格或裁切变化时重导出 |
| `frame` | 正面颈根、正面脸宽 W、脸高 H 和原画布尺寸。坐标向右、向下为正，W、H 必须大于零 |
| `yawKeys`、`pitchKeys` | 首版为 [-1, 0, 1] 和 [0]。横向负值朝画面左，正值朝画面右。扩展时约定俯仰正值为抬头，并在输入层统一符号 |
| `parts` | 按脸底、左右眉眼、鼻、嘴等分组，保存固定点序与每个姿态的归一化偏移。正面偏移为零 |
| `occlusion` | 可选。指定发束、可遮挡区域与过渡范围。缺省时保持原有绘制顺序 |

配置缺失、版本不符、数组长度错误或数值非法时，整套回退到现有投影并给出一次诊断。切勿混用不同皮肤的眼眶与脸形。提供禁用校正的调试开关，便于同一输入下对照。

### 2. 从画稿生成校正

1. 在三张图上标记对应的 28 点。轮廓 5 点、眉各 3 点、眼各 6 点、鼻尖 1 点、嘴 4 点，具体顺序参照下文 Catchlight。颈根另作对齐锚点。被遮挡的点标为不可见，暂不参与拟合。
2. 还原到统一头部局部坐标。关闭物理、自动眨眼、视线偏移及头部平移，保持相同中性表情。正面先检查拆层是否对齐。只消除整体构图偏移，保留转头带来的下巴侧移。
3. 在每个关键姿态记录当前程序预测 P 与目标稿 Q。以正面尺度保存 `delta = ((Q.x - P.x) / W, (Q.y - P.y) / H)`。先拟合轮廓与中线，再在修正后的父级坐标中求眉眼和嘴的剩余偏移，防止父子位移叠加两次。
4. 将稀疏点扩展到各部件控制网格。首版可在离线阶段用带边界约束的平滑最小二乘拟合，固定颈根、限制邻点差值。保存控制网格偏移，检查三角形翻转和边界裂缝。28 个标记点无需与网格顶点一一对应。

### 3. 播放与遮挡

- **输入。** 复用当前平滑后的 `sampleHeadTurn(...).t`，限制在 [-1, 1]。手动、鼠标和面捕走同一校正函数。头部平移、歪头和衣领跟随保持原有通道。
- **水平插值。** 首版取对应侧端点偏移乘 `abs(t)`，正面严格为零。将结果乘回 W、H 后叠加到当前角度的程序投影。先看 ±0.5 半程和穿越正面的速度变化，必要时再用保形曲线或增加半程校正。俯仰尚未标定时保留原俯仰投影。
- **二维扩展。** 水平通过后增加俯仰轴。在相邻四格对偏移做双线性插值。只有上下左右五个姿态时，缺角先用两轴偏移之和预览并标记待审，不能把缺角当作零偏移。每个斜向可以独立替换。
- **眼睛与嘴。** 在 `createEyeSocket` 和 `projectEyePoint` 对应路径中复用同一眼部校正。眼白、虹膜裁剪、睫毛与闭眼线共用变换，视线、眨眼和笑眼在局部空间计算。嘴部以唇线为锚，张嘴保留独立幅度。禁止将表情重新烘焙进转头数据。
- **前发。** 沿用现有三片前发分支。根据变形后的脸颊轮廓，只裁切远侧鬓发与脸的交叠区。单独制作脸部遮罩，保留虹膜的眼白遮罩。完整遮住交界后才允许切层，反向时加回差防闪跳。单片 `hair_front` 保持旧行为。猫耳与细发带单独验收。
- **性能。** 载入时校验点序并预分配缓冲，每帧只采样相邻姿态。记录同机、同分辨率下启用前后的帧耗时与内存变化，再决定是否需要优化。

## 分期验收

| 阶段 | 工作 | 进入下一阶段的条件 |
|---|---|---|
| A · 无新增素材 | 用冬装和 Q 版固定输入复现两个提交，建立五档截图和开关对照。用合成偏移验证插值与回退 | 缺配置或零偏移时与当前基线一致，切换皮肤不串数据，正面不漂移 |
| B · 水平形状 | 常服拆层后接入三姿态，先关前发和物理。并排查看目标稿、基线、校正版 | 左右端点的轮廓、眼角、鼻尖、嘴和下巴更贴近目标。半程无明显挤眼、平移或折线，正常显示尺寸下通过人工评审 |
| C · 遮挡与表情 | 恢复前发和物理，叠加眨眼、笑眼、张嘴、视线与快切 | 无虹膜溢出、双眼线、发束闪跳、脸边露底、领口断开或饰品换侧 |
| D · 驱动与俯仰 | 回放相同参数序列，再分别试鼠标和真人面捕。按需要扩展九宫格 | 区分静态造型与输入延迟问题，斜向无网格翻转，切换服装和皮肤后均可回退 |

**固定对照方法。** 锁定构图和缩放，在 t = −1、−0.5、0、0.5、1 各保存头部特写和正常展示尺寸。端点报告各区域可见标记点到画稿的距离除以 W，记录中位数和最大值。端点参与拟合，另留一张约 15° 草稿作独立检查，或由画师直接评审半程。录制慢速往返、快速反向、停顿和回正。若静态正确而动态仍不自然，再检查输入增益、平滑及头颈延迟。

**开发后的回归命令**（仓库根目录，Node 24）

```powershell
npm --prefix web run typecheck
node --test web/src/engine/headProjection.test.mjs web/src/engine/tailSpine.test.mjs web/src/tracking/tracking.test.mjs
npm --prefix web run build
```

新增校正模块时同步补测试，覆盖关键点精确命中、零姿态、双线性插值、非法配置、切换皮肤、眨眼遮罩和连续扫角下的三角形有向面积。几何测试与真人面捕、画师评审分开记录。若画稿要求显露原图完全缺失的侧面细节，优先补局部美术。需要接近正侧、背面或绕头的视频镜头时另做三维样片评估。

## 开源项目对比与源码索引

以下来自公开源码与示例模型调研，未将本角色上传或在外部引擎中重绑，也未做跨引擎性能排名。实际引入前分别核对代码、模型权重及示例美术许可。

| 项目 | 相对当前引擎最值得借鉴的能力 | 本项目取舍 |
|---|---|---|
| Catchlight | 多角度画稿约束脸形 | 先手工标注，暂缓自动拟合依赖 |
| Iki | 各五官独立的二维姿态网格 | 首版水平三姿态，数据结构预留俯仰 |
| NanoLive2D Studio | 远侧发束与耳部动态遮挡 | 使用本角色的轮廓和左右约定 |
| Inochi Creator | 手工绑定与枢轴设计 | 作为试绑工具参考，保留当前播放器 |
| Mesh Avatar Studio | 可视化区域与姿态测试 | 优先做五档对照预览 |
| See-through | 从合并稿补齐被遮挡图层 | 收到合并立绘时再评估 |
| three-vrm | 三维多视角 | 有大角度视频需求时另做样片 |

### 1. Catchlight 用于确定不同角度的脸形

[项目与许可](https://github.com/hyperlogue/catchlight) · [编辑器演示](https://catchlight.hyperlogue.tech/?demo=editor) · [分层输入说明](https://github.com/hyperlogue/catchlight/blob/493270b16d358e002fae6d1787232723a55743c0/crates/catchlight-auto-rig/README.md)

它的 [头部参考图布局](https://github.com/hyperlogue/catchlight/blob/493270b16d358e002fae6d1787232723a55743c0/crates/catchlight-auto-rig/src/headgraph.rs#L1-L50) 把左、中、右和抬头、平视、低头交叉成九格。参考图中的头部可以去掉头发，让轮廓和五官容易辨认。[拟合器](https://github.com/hyperlogue/catchlight/blob/493270b16d358e002fae6d1787232723a55743c0/crates/catchlight-auto-rig/src/rig/head_fit.rs#L13-L40) 调整转角、面部深度、鼻部突出、下巴和脸颊等参数。[局部校正](https://github.com/hyperlogue/catchlight/blob/493270b16d358e002fae6d1787232723a55743c0/crates/catchlight-auto-rig/src/rig/head_track.rs#L1-L50) 再处理预测位置和画稿之间的差异，也考虑头发是否还盖得住头骨。

可借鉴其 28 点布局，包含脸部轮廓 5 点、两眉各 3 点、两眼各 6 点、鼻 1 点、嘴 4 点。它们是画稿定位点，和摄像头追踪真人的关键点用途不同。详见 [面部点位](https://github.com/hyperlogue/catchlight/blob/493270b16d358e002fae6d1787232723a55743c0/crates/catchlight-auto-rig/src/face_landmarks.rs#L37-L50)。

建议先手工标记三张图的对应点。三张是给 Charter 的小规模试做方案。直接使用 Catchlight 的完整自动拟合另有输入格式与模型权重要求。其单图自动拆层流程还提供付费云服务选项，当前研究没有调用或上传角色。

### 2. Iki 用于组织和播放每个部件的形状

[项目](https://github.com/zeikar/iki) · [在线调参](https://zeikar.dev/iki/playground/) · [分层编辑器](https://zeikar.dev/iki/editor/) · [示例模型数据](https://zeikar.dev/iki/playground/hero.iki)

读到的公开示例包含 29 个部件、25 个参数和 8 个变形器。两眼、两眉、鼻和嘴各有一个独立变形器，均以 `ParamAngleX` 和 `ParamAngleY` 的三档取值组合出 9 个形状。模型给每个形状保存一组点偏移，播放时在相邻四格间插值。对应的 [类型定义](https://github.com/zeikar/iki/blob/1cdc20f5200ff6d8e85e48def68ed5b41df431e0/packages/format/src/types.ts#L264-L306) 和 [插值实现](https://github.com/zeikar/iki/blob/1cdc20f5200ff6d8e85e48def68ed5b41df431e0/packages/engine/src/warp.ts#L49-L138) 可单独阅读。

一个有用的细节是，示例在水平输入取正向最大值、俯仰居中时，画面右侧眼部控制网格首行宽度保留 80%，另一眼约 105%。这是示例模型的局部网格宽度，不能直接当作 Charter 成品眼睛的可见宽度。保留了相对宽的眼睛也可以搭配独立的眉、鼻和嘴形状。具体比例应由我们的半转稿决定。

落地时，可以把每种皮肤的二维姿态数据放在对应的头部配置中。眼白、虹膜裁剪、睫毛和闭眼线共用眼部局部坐标。眨眼与视线仍可独立驱动。只有同一块网格、点序和参考坐标保持一致时，偏移表才可以直接复用。

### 3. NanoLive2D Studio 用于解决鬓发与脸颊遮挡

[项目](https://github.com/Return7-T/nano-live2d-studio) · [动态绘制顺序](https://github.com/Return7-T/nano-live2d-studio/blob/ca352758f5fc292deae8e3564612df1d5452d144/src/engine/webgl2Renderer.ts#L602-L626) · [刘海投影](https://github.com/Return7-T/nano-live2d-studio/blob/ca352758f5fc292deae8e3564612df1d5452d144/src/engine/webgl2Renderer.ts#L779-L816)

它与 Charter 的程序化变形很接近。远侧鬓发和耳朵可以随转头改变绘制顺序。其 [多角度微调](https://github.com/Return7-T/nano-live2d-studio/blob/ca352758f5fc292deae8e3564612df1d5452d144/src/engine/webgl2Renderer.ts#L1405-L1444) 保存四个方向的偏移和缩放，再组合出斜向效果。这样的微调自由度低于给每个斜向单独绘制网格形状。

**对接时核对左右。** [Nano 的 L/R 定义](https://github.com/Return7-T/nano-live2d-studio/blob/ca352758f5fc292deae8e3564612df1d5452d144/src/types/rig.ts#L65-L76) 采用角色视角，Charter 采用观看者视角。正面时，冬装画面左侧金瞳、耳环和白挑染对应 Charter 的 L 与 Nano 的 R。右侧蓝瞳、泪痣和蝴蝶结对应 Charter 的 R 与 Nano 的 L。转身时部件身份保持不变。

建议沿用工作区新增的三片前发约定，通过局部遮罩让远侧发束逐渐被脸颊挡住。只在重叠区域已经遮住时切换绘制顺序，减少闪跳。头顶猫耳需要单独验证，不能照搬人耳的切换阈值。

### 4. Inochi2D / Inochi Creator 用于学习手工绑定

[编辑器](https://github.com/Inochi2D/inochi-creator) · [Aka 头部示例](https://docs.inochi2d.com/en/latest/creator/first-model/tutorial01.html) · [部件分组与支点教程](https://docs.inochi2d.com/en/latest/creator/first-model/tutorial02.html) · [二维参数](https://github.com/Inochi2D/inochi2d/blob/08aa172c65b2f908aa8393301ce6fa85415da4d7/source/inochi2d/param/parameters/param2d.d#L110-L130)

适合用真实的分层稿学习头颈父子关系、局部枢轴和摆姿势。可以在外部做头部试绑，输出对照图供 Charter 校准。若直接替换播放器，需要重建参数映射与模型导入，并处理 [官方 WebAssembly 构建要求](https://github.com/Inochi2D/inochi2d#webassembly)。目前的 rig JSON 不能直接作为 Inochi2D 模型播放。

### 5. Mesh Avatar Studio 用于降低调参和验收成本

[项目与 Pose test](https://github.com/shinshin86/mesh-avatar-studio) · [真实示例 rig](https://github.com/shinshin86/mesh-avatar-studio/blob/a1ce643ae4215cbb236e6aead13dd15382add43c/samples/miko-qipao/rig.json#L59-L117) · [区域参数说明](https://github.com/shinshin86/mesh-avatar-studio/blob/a1ce643ae4215cbb236e6aead13dd15382add43c/docs/rig-fields.md)

示例里鼻、嘴、双眼和下颌分别记录中心和影响范围。可以参考它的可视化拖点和姿态预览，给每套皮肤保留自己的区域。仅靠区域权重无法决定新露出的侧脸应该画成什么样。

### 6. See-through 用于准备新服饰和缺失的部件

[项目与 PSD 输出流程](https://github.com/shitagaki-lab/see-through#scripts--models) · [本地推理说明](https://github.com/shitagaki-lab/see-through/blob/fc4440db7c076518e313f378e28b1504e9886a95/README.md#L122-L150)

它从单张二次元立绘推断并补全被遮挡的部件，输出最多 23 类语义图层的 PSD。适合未来收到合并立绘时做初步拆层。已有分层稿应保留源文件。自动拆层后要核对异色瞳、泪痣、白挑染、衣领和饰品边缘。它不负责转头形状绑定。

### 7. three-vrm 适合另行评估连续大角度视角

[项目和加载示例](https://github.com/pixiv/three-vrm) 提供在 Three.js 中加载 VRM 角色的方式。如果将来的视频经常需要接近正侧、背面或绕头镜头，可以用独立的三维角色样片评估。需要另外建模、贴图、骨骼和表情工作，现有分层 PNG 不能直接变成完整三维模型。当前先保留原有二维画风。
