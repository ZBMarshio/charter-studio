# Charter Studio · 新服装与分块角色设定集标准工作流

> 适用范围：为角色新增任意一套常服皮肤（`Skin`）、换装（`Outfit`）、独立配饰（`Accessory`）以及分块制作 4K 角色设定集（`Sheet`）。<br>
> 当前新版主力常服锚点：`assets/models/casual_knit/base.png`（奶油白针织开衫 + 雾灰蓝细坑条打底 + 烟灰蓝呢料百褶裙 + 奶白微堆堆袜 + 浅木扣 + 雾灰蓝侧鬓细发带）。

---

## 一、不可违背的审美与工程铁律（防翻车总纲）

1. **角色本体辨识度锚点（永不改变）**
   - **屏幕观察者视角左右约定**：
     - **`L`（画面左侧）**：暖琥珀金瞳 `#E09F35`、下巴至胸口雪白挑染发缕（自然垂在衣领/胸口外侧）、背后正中伸出向左下弯出的白尖 J 弯素面猫尾。
     - **`R`（画面右侧）**：冰晶青蓝瞳 `#3CB0E5`、右眼外侧下小泪痣、可选右侧极简小发饰（如雾灰蓝侧鬓细发带）。
   - **共同特征**：雾霾蓝轻盈长直发、轻薄微透空气刘海、干净素面绒毛猫耳（粉白内耳、白尖）、清冷带约 15% 微扬的猫系淡笑、5.6～5.7 头身娇小比例、正面微张双臂自然站姿（袖子与裙摆保持清晰空隙，方便后续 2.5D 拆层）。
2. **色系同源原则（防头身割裂）**
   - 浅雾蓝长发与猫尾占大面积冷调视觉；新服装主色优先选用**冷中性色 / 邻近色**（奶油白、雾灰蓝、深藏青、烟灰蓝、冷炭灰、纯黑/暗银等）。
   - 暖色仅作**极小面积点缀**（如浅木色小圆扣、少量香槟金细节），呼应左眼暖琥珀金瞳；**避免大面积浑浊土棕/暖褐**导致头身割裂。
3. **极简但不简陋（保结构、去挂件）**
   - Base 底图坚持留白，**不堆砌零碎小挂件**（项链、耳环、大珍珠球、腰链、怀表、腿环、繁复蕾丝）。
   - 用**服装剪裁结构与面料纹理错层**撑起高级感（如粗细针织对比、呢料百褶竖向节奏、微堆堆袜褶皱、鞋面微光泽），避免无结构的“平纹打底 + 光板裙”。
4. **Base 做减法，2.5D 素材做「结构细分 + 模块化开关」**
   - **提升 2.5D 立体感靠结构细分，不靠堆饰品**：引擎已原生支持前发拆为 `hair_front_L / hair_front_C / hair_front_R` 三片独立物理、完整低领颈部、以及带 `physics` 的前景微摆层（如针织开衫前襟）。
   - **趣味与节日元素全部进独立槽位**：圣诞帽、鹿角发卡、眼镜、耳机、围巾做进 `accessories`；星星眼、爱心眼、流汗、黑线做进 `overlays`，右键一键开关，绝不污染耐看的日常 Base。
5. **GPT 提示词写作心法**
   - 使用自然流畅的场景化英文美术指导描述，不堆砌 Tag；
   - 优先用**正向描述素面/干净/留白状态**（如 `clean bare cat ears`、`plain unembellished hem`、`uncluttered bare neck`），少写长串否定词，防止模型反向画出多余配件；
   - **设定集分块出图时一律要求零文字（zero text/labels）**，所有中英文标题、标签、边框、色卡留给本地拼版脚本无损排版，彻底杜绝 AI 糊字错字。

---

## 二、标准目录与命名规范

按扩展类型归档，保持仓库长期整洁：

```text
assets/
├── avatar_manifest.json             # 角色总清单（登记 sheets / skins / outfits / accessories / overlays）
└── models/
    └── <id>/                  # winter_coat、casual_knit、chibi 等独立形态
        ├── base.png            # 定稿正视图
        ├── head_crop.png       # 头部特写
        ├── head_crop_meta.json # 裁切与回贴坐标
        ├── raw_layers/         # 本地原始分层
        ├── layers/             # 透明 PNG 和 rig_config.json
        ├── outfits/<outfit_id>/ # 可选，局部换装的参考图与分层
        └── sheets/             # 可选，设定集与制作素材
            ├── turnaround.png  # 登记至 character.sheets
            ├── sheet.config.json
            ├── side.png、back.png、expressions.png、details.png
            └── head_turn/      # 左右半转及去前发参考
```

---

## 三、六步标准生产流水线（可直接复制执行）

### Step 1：生成并定稿新服装正视图（`base.png`）

> **当前 `casual_knit` 请直接跳过本步，从 Step 2 开始！** 本步仅用于以后从零新增**下一套新衣服**（如夏装、睡衣、礼服等）时，先出定稿正面图。

1. **操作**：新建 ChatGPT 对话，上传现有最干净的主底图（推荐 `assets/models/casual_knit/base.png`）作为唯一角色锚点，填空复制下方模板生成 `2:3` 竖版纯白底正视图：

```text
Using the uploaded full-body character illustration as an EXACT pixel-aligned character reference, keep the character herself 100% identical while redesigning ONLY her outfit.

[STRICTLY LOCKED — KEEP IDENTICAL TO THE UPLOADED IMAGE]
- Canvas, Framing & Pose: Keep the exact same 2:3 vertical aspect ratio, pure solid flat #FFFFFF white background, identical vertical framing (~86% height), petite 5.7-head-tall Japanese moe proportions, and relaxed front-facing standing pose with arms resting naturally down and slightly clear of her hips and skirt edges.
- Art Style & Lighting: Keep the exact same razor-sharp fine colored 2D Japanese anime lineart, luminous translucent pastel shading, fair matte skin with soft rosy cheeks, and clean even front studio lighting.
- Identity Anchors (100% unchanged): Exact same delicate oval face, light airy wispy misty-blue bangs, serene cool-cute expression with a subtle ~15% gentle cat-like smile, heterochromatic jewel eyes (viewer's LEFT: warm amber-gold #E09F35; viewer's RIGHT: crystalline ice-cyan blue #3CB0E5 with the tiny beauty mark beneath the outer right eye), waist-length silky misty ice-blue straight hair, the distinct viewer's-LEFT snow-white chin-to-chest hair lock draping naturally OVER her chest clothing, clean bare velvety misty-blue cat ears, and the unadorned fluffy misty-blue J-curve cat tail with curled snow-white tip sweeping out to the viewer's LEFT.

[ONLY REPLACE — NEW OUTFIT DESIGN]
Design a cohesive, modern Japanese minimalist outfit that harmonizes naturally with her cool misty ice-blue hair (using cool neutrals / analogous hues as primary tones, with warm tones reserved for tiny jewel-like accents echoing her amber-gold eye):
- Side Hair Accent (Viewer's Right, optional): 【保持同色系雾面细发带 / 换成极简小缎带结 / 或填 clean bare hair】
- Outer Layer / Upper Body: 【描述外套与内搭的版型、领口露颈呼吸感、以及两层不同的面料纹理错层】
- Lower Body: 【描述裙装或下装剪裁、面料纹理与平整收边，保持高腰比例】
- Socks & Footwear: 【描述袜子长度、质感与极简鞋款，脚底带极柔和落地接触阴影】

[3D LAYERING & CLEANLINESS]
- Keep neck, wrists, waist, and upper thighs cleanly uncluttered.
- Render clear, natural cast shadows where outer layers overlap inner tops/skirts, where the skirt hem meets upper thighs, beneath the viewer's-left snow-white hair lock, and on the upper tail root peeking from deep under-skirt shadow behind her legs.
```

2. **定稿验收 4 眼自查**：
   - 左右异瞳、右眼下泪痣、左胸雪白挑染是否 100% 在位且不被浅色上衣吞掉；
   - 服装配色是否与浅雾蓝发色和谐一体（不割裂、不沉闷）；
   - 双臂与衣摆/裙摆之间是否留出干净空隙（方便后续抠图拆层）；
   - 确认满意后（可顺手超分至 2K/4K），存为 `assets/models/<id>/base.png`（或 `assets/models/<id>/outfits/<outfit_id>/base.png`）。

---

### Step 2：分块生成角色设定集素材（告别整张一次性硬画）

> **核心原则**：正面图已经定稿，**绝不让 AI 重新画正面**！只拆成 **4 个独立小块（侧视图 / 背视图 / 表情 / 细节）**，每块独占整张画幅、**禁止 AI 写任何文字**，清晰度翻倍、单块微调互不影响。

#### 分块 A1 · 独立侧视图 → 存至 `assets/models/<id>/sheets/side.png` `[⚠️ 待优化]`

> **⚠️ 实测标记（待后续重构提示词）**：仅上传正面 `base.png` 配合下方单图文字提示词，模型容易在侧脸头身比例/后发蓬松度、以及左右解剖对应（异色瞳、发带、白尾尖方向）上跑偏。本次实测最终是通过**同时上传历史已定稿三视图作为侧/背结构参考**才稳定出图的；后续需将本节与分块 A2 重构为「双图参考（正视图锁角色服装 + 骨架参考图锁三视结构）」模板。

- **上传图片**：刚定稿的 `base.png`（临时建议同时附带旧版三视图作侧面姿态/头型结构参考）
- **推荐画幅**：**竖版 `2:3`**（与 `base.png` 完全一致的构图比例与 ~86% 人物高度，纯白 `#FFFFFF` 底，无任何文字/边框）
- **左右解剖提醒**：
  - 面朝画面**右侧（`RIGHT →`）**露出的是角色的**右侧面**（对应正面画面左侧：暖琥珀金瞳 `#E09F35`、左胸雪白挑染）；
  - 面朝画面**左侧（`← LEFT`）**露出的是角色的**左侧面**（对应正面画面右侧：冰晶青蓝瞳 `#3CB0E5`、泪痣、侧鬓细发带与开衫浅木扣）。
- **通用提示词（默认朝左展示左脸/发带/木扣；当前已填好 `casual_knit` 版，直接可用）**：

```text
Using the uploaded front-view full-body character illustration as the 100% strict design, proportion, color, and art-style source of truth, generate a crystal-clear FULL-BODY SIDE PROFILE VIEW (facing directly to the viewer's LEFT) in the exact same vertical 2:3 aspect ratio on a pure solid flat #FFFFFF white background.

[CRITICAL RULES]
- Pure artwork ONLY: ZERO text, ZERO labels, ZERO borders, ZERO watermarks, ZERO color swatches.
- Match the EXACT same vertical 2:3 framing (~86% canvas height, head top and shoe soles aligned at the exact same vertical heights as the uploaded front view), identical petite 5.7-head-tall proportions, crisp fine-line 2D anime art style, soft translucent shading, and even flat studio lighting.

[SIDE PROFILE DETAILS — Character's Left Side Facing Viewer]
- Head, Face & Hair: Clean anime side profile facing left with a serene subtle gentle smile, crystalline ice-cyan blue eye (#3CB0E5) with the tiny beauty mark beneath its outer corner, airy wispy misty-blue bangs over the forehead, sleek bare velvety misty-blue cat ear (pale-pink inner fur, white tip), her 【当前 casual_knit：small dusty blue-grey matte slim criss-cross side ribbon hairclip with trailing narrow ribbon】 neatly pinned at the temple, and sleek slender waist-length misty ice-blue straight back hair (compact skull silhouette, NOT puffy/helmet-like, cascading naturally with light feathered tips curving gently away from her back).
- Outfit Profile: Exact side silhouette matching the uploaded front view — 【当前 casual_knit：relaxed open cream chunky-fine ribbed knit cardigan with gently dropped shoulder, full-length cuffed knit sleeve resting cleanly down at her side, and the 3 light-wood round buttons along the front placket over the misty blue-grey ribbed low-neck inner top; smoky blue-grey matte wool pleated mini skirt in clean restrained A-line profile; smooth bare thighs; crinkled cream slouchy mid-calf socks; and sleek matte-satin black leather penny loafers with refined low heels and subtle ground contact shadow】.
- Cat Tail: Unadorned fluffy misty-blue cat tail rooting naturally from her lower center-back beneath the pleated skirt hem, curving smoothly backward and upward into a fuller curled snow-white tip.
```

#### 分块 A2 · 独立背视图 → 存至 `assets/models/<id>/sheets/back.png` `[⚠️ 待优化]`

> **⚠️ 实测标记（待后续重构提示词）**：同分块 A1，单靠正视图 + 下方文字提示词在背面轮廓、猫尾镜像方向及左侧发带保留上稳定性不足，本次实测需借助历史已生成的背面结构图作为姿态参考。后续需与分块 A1 一并升级为双图结构参考提示词。

- **上传图片**：刚定稿的 `base.png`（临时建议同时附带旧版背面结构参考图；若侧视图已满意，也可一并上传）
- **推荐画幅**：**竖版 `2:3`**（与 `base.png` 完全一致的构图与 ~86% 身高，纯白 `#FFFFFF` 底，无任何文字/边框）
- **通用提示词（严格锁死背面解剖左右镜像；当前已填好 `casual_knit` 奶油白开衫版，直接可用）**：

```text
Using the uploaded front-view full-body character illustration as the 100% strict design, proportion, color, and art-style source of truth, generate a crystal-clear FULL-BODY BACK VIEW (facing directly away from the viewer) in the exact same vertical 2:3 aspect ratio on a pure solid flat #FFFFFF white background.

[CRITICAL RULES]
- Pure artwork ONLY: ZERO text, ZERO labels, ZERO borders, ZERO watermarks, ZERO color swatches.
- Match the EXACT same vertical 2:3 framing (~86% canvas height, head top and shoe soles aligned at the exact same vertical heights as the uploaded front view), identical petite 5.7-head-tall proportions, relaxed symmetrical standing posture with arms resting slightly clear of the hips/skirt, crisp fine-line 2D anime art style, soft translucent shading, and even flat studio lighting.

[BACK VIEW DETAILS — Strict Horizontal Anatomical Mirror of Front]
- Hair, Cat Ears & Headpiece Mirroring: Back view of her sleek bare velvety misty-blue cat ears (soft white tips) and long silky straight waist-length misty ice-blue hair cascading naturally down her back, gently parting near the lower tips to show the knit back cleanly. Strictly maintain anatomical mirror consistency: her 【当前 casual_knit：small dusty blue-grey matte slim criss-cross side ribbon hairclip with trailing narrow ribbon】 is visible on the viewer's LEFT side of her head (her anatomical left side), while the viewer's RIGHT side of her head is clean and bare.
- Outfit Back Silhouette: Exact rear construction matching the uploaded front view — 【当前 casual_knit：relaxed cream chunky-fine knit cardigan draping smoothly across her shoulders and back with clean ribbed cuffs and a clean ribbed bottom hem covering the upper waist of the smoky blue-grey matte wool pleated mini skirt; crisp full rear pleats with clean hem and subtle cast shadow onto her smooth bare upper thighs; crinkled cream slouchy mid-calf socks; and rear heels of the matte-satin black leather penny loafers with subtle ground contact shadow】.
- Cat Tail (Mirrored Sweep): Unadorned fluffy misty-blue cat tail emerging cleanly from her center-back beneath the pleated skirt hem and sweeping gently outward toward the viewer's RIGHT (strictly mirroring the front view's leftward sweep) with a curled snow-white tip.
```

#### 分块 B · 4 格表情参考（2×2 或 1×4）→ 存至 `assets/models/<id>/sheets/expressions.png`

- **上传图片**：`base.png`
- **推荐画幅**：`1:1`（2×2 四宫格，单格像素最高、最清晰！）或 `16:9`（1×4 横排）
- **提示词（当前已适配 `casual_knit`，换新衣服只需改领口 1 句）**：

```text
Using the uploaded character illustration as the 100% exact character reference, create a crisp 2x2 grid of FOUR equal square close-up bust/headshot expression panels on a pure solid #FFFFFF white background separated by thin clean white gutters.

[CRITICAL RULES]
- Pure artwork ONLY: ZERO text, ZERO captions, ZERO emojis, ZERO frame decorations.
- Keep her face shape, airy wispy misty-blue bangs, waist-length misty-blue hair, viewer's-LEFT snow-white hair lock, bare velvety misty-blue cat ears, viewer's-RIGHT 【当前 casual_knit：dusty blue-grey slim criss-cross side ribbon hairclip】, viewer's-LEFT amber-gold eye, viewer's-RIGHT ice-cyan blue eye with tiny beauty mark beneath outer corner, and upper collar of her 【当前 casual_knit：cream knit cardigan over misty blue-grey ribbed low-neck top】 100% identical across all 4 panels.

[THE 4 EXPRESSIONS]
- Top-Left: Serene, cool-cute gentle cat-like smile (softly closed smiling lips, calm luminous heterochromatic eyes looking toward viewer).
- Top-Right: Playful charming wink (viewer's LEFT amber-gold eye sparkling open; viewer's RIGHT eye happily closed in a curved crescent lash; subtle playful cute smile).
- Bottom-Left: Joyful laughing face (both eyes closed into cheerful upward crescents ⌒ ⌒, soft rosy cheeks, cute happy open smile showing one tiny adorable cat fang).
- Bottom-Right: Shy, slightly flustered face (warm soft pink cheek blush, both cat ears subtly flattened outward into cute airplane ears, slight bashful sideways glance with both heterochromatic eyes open, petite pouty-shy mouth).
```

#### 分块 C · 核心细节与材质特写（2×2 四宫格）→ 存至 `assets/models/<id>/sheets/details.png`

- **上传图片**：`base.png`
- **推荐画幅**：`1:1`（2×2 四宫格，纯白分割、零文字）
- **提示词（按当套服装替换 4 格内容；以下为 `casual_knit` 现成版）**：

```text
Using the uploaded character illustration as the 100% exact reference, create a razor-sharp 2x2 grid of FOUR clean close-up material and detail callout crops on a pure solid #FFFFFF white background separated by thin clean white gutters.

[CRITICAL RULES]
- Pure artwork ONLY: ZERO text, ZERO labels, ZERO arrows, ZERO borders.
- Keep exact 2D fine anime lineart, textures, colors, and proportions identical to the uploaded image.

[THE 4 DETAIL CROPS]
- Top-Left (Eyes & Bangs Macro): Close-up horizontal macro crop of both sparkling heterochromatic eyes (viewer's LEFT warm amber-gold #E09F35, viewer's RIGHT crystalline ice-cyan blue #3CB0E5 with the tiny beauty mark under outer corner) framed by airy wispy misty-blue bangs.
- Top-Right (Cat Ears & Side Ribbon): Close-up of the velvety misty-blue cat ears (pale-pink inner fur, soft white tips) and the minimalist dusty blue-grey matte slim criss-cross ribbon hairclip with trailing ribbon on the viewer's right temple.
- Bottom-Left (Knitwear & Skirt Layering): Close-up of her upper torso showing the crisp texture contrast between the cozy cream ribbed knit cardigan with light-wood round buttons, the sleek misty blue-grey fine-ribbed low-neck inner top, the snow-white hair lock draping cleanly on the viewer's left, and the smoky blue-grey matte wool pleated skirt waistband.
- Bottom-Right (Tail, Slouchy Socks & Loafers): Clean split-composition close-up showcasing the curled snow-white-tipped fluffy misty-blue cat tail alongside a crisp three-quarter close-up of the crinkled cream mid-calf socks and sleek matte-satin black leather penny loafers.
```

---

### Step 3：本地无损拼版合成 4K 终版设定集（`assets/models/<id>/sheets/turnaround.png`）

1. 将 `base.png`（正面）+ `side.png`（侧面）+ `back.png`（背面）+ `expressions.png`（4 格表情）+ `details.png`（4 格细节）凑齐后，复制一份 `assets/models/casual_knit/sheets/sheet.config.json` 改成当套服装的标题、标签与色卡，直接运行本地一键 4K 拼版脚本：
   ```powershell
   node tools/compose_sheet.mjs assets/models/<id>/sheets/sheet.config.json
   ```
   脚本会自动检测三视图像素包围盒并统一身高/鞋底基准线、精准切分 2×2 表情与细节格、套用「星穹瓷白画室风」边框/星芒/色卡与矢量中英文字体，约 2 秒无损导出 `3840×2560` 4K PNG（`assets/models/<id>/sheets/turnaround.png`）。若后续替换了任意一张散图，只需重跑同一条命令即可 1 秒刷新终稿。
2. 在 `assets/avatar_manifest.json` 的 `character.sheets` 数组追加登记：
   ```json
   {
     "id": "casual_knit_turnaround",
     "name": "奶油白针织日常装 · 三视图与细节设定集 (4K)",
     "file": "/assets/models/casual_knit/sheets/turnaround.png"
   }
   ```

---

### Step 4：头部转向校准参考稿生产（对应 [HEAD_TURN_TECHNICAL_PLAN.md](HEAD_TURN_TECHNICAL_PLAN.md)）

> **本步目标**：为新定稿皮肤建立 `0° / ±25°~30°` 水平转头脸形与遮挡真值，用于离线 28 点标注与 `head_pose.json` 局部校正。参考稿仅参与离线标注，**不打包进运行时播放器**。
>
> **总原则**：
> 1. **统一以 1:1 `head_crop.png` 为唯一画幅与坐标基准**（当前 `casual_knit` 已无损裁切就绪：`assets/models/casual_knit/head_crop.png` + `assets/models/casual_knit/head_crop_meta.json`，`1024×1024` 对应 `base.png` 的 `x=508, y=80`）。所有角度必须与 `head_crop.png` 共用同一 1:1 画幅、颈根锚点、头部比例、平视镜头高度与光源，**切勿按单张脸包围盒重新缩放**。
> 2. **左右严格按观众视角且绝不镜像**：`L`（画面左）= 暖琥珀金瞳 `#E09F35` + 左胸雪白挑染；`R`（画面右）= 冰晶青蓝瞳 `#3CB0E5` + 右眼外下泪痣 + 右侧雾灰蓝细发带（`4B`）。**严禁把 `yaw_L.png` 水平翻转当 `yaw_R.png`！**
> 3. **先出有发版，再基于对应有发版局部去前发**：`yaw_L_clear.png` 必须以定稿后的 `yaw_L.png` 为唯一底图局部编辑（`yaw_R_clear.png` 同理基于 `yaw_R.png`），确保显发版与去发版的轮廓、眉、眼、鼻、嘴、颈根像素级严格重合。

#### 资产交付优先级总览

| 批次 | 文件路径（以 `casual_knit` 为例） | 作用与时机 |
|---|---|---|
| **首批必做（现在生成）** | `assets/models/casual_knit/sheets/head_turn/yaw_L.png`、`yaw_R.png` | 鼻尖分别朝画面左、右约 25°–30°；确定半转脸形、远近眼收窄、鼻尖/嘴中线偏移与发束遮挡 |
| **首批必做（现在生成）** | `assets/models/casual_knit/sheets/head_turn/yaw_L_clear.png`、`yaw_R_clear.png` | 基于对应有发版隐藏前发与细发带，露出双眉、眼角、太阳穴与双颊轮廓供 28 点精准标注 |
| **绑定前必做（见 Step 5）** | `assets/models/casual_knit/raw_layers/` 全套绿幕层（含 `12a/12b/12c` 三片前发） | 补齐发下脸底、低领颈部与领口，支持远侧鬓发遮罩裁切与独立五官驱动 |
| **按需后补（先不画）** | `yaw_L_15.png` / `yaw_R_15.png`（检验草图）、`pitch_up/down` 及斜向、鼻影/远眼眼线差分 | 等阶段 B/C 水平三姿态验收通过后，仅在半程检验、俯仰扩展或出现线条挤压时再补 |

---

#### 参考稿 H1 · 朝画面左半转 25°–30°（有发版）→ 存至 `assets/models/<id>/sheets/head_turn/yaw_L.png`

- **上传图片**：`assets/models/casual_knit/head_crop.png`（务必新开对话，保证 1:1 构图与比例基准不被污染；如需补充鼻尖/下颌侧面感觉，可附注以 `head_crop.png` 为 100% 尺寸与构图标尺）
- **推荐画幅**：**`1:1` 正方形**，纯白 `#FFFFFF` 背景，无任何文字/角度标注/边框
- **复制给 GPT 的提示词（已填好 `casual_knit` 版，直接可用）**：

```text
Using the uploaded 1:1 front-view anime bust close-up (head_crop.png) as a 100% strict scale, framing, proportion, and art-style anchor, redraw ONLY the character's head turned smoothly 25 to 30 degrees to the viewer's LEFT (a gentle three-quarter view facing front-left), while keeping her shoulders, torso, collar, and neck root anchored in the exact same position on the canvas.

[STRICTLY LOCKED — IDENTICAL TO UPLOADED head_crop.png]
- Canvas, Scale & Anchor: Exact 1:1 square canvas on a pure solid flat #FFFFFF white background. ZERO text, ZERO labels, ZERO borders, ZERO watermarks. Keep the EXACT same head size, crown height, eye-level camera height, neck-root anchor position, shoulder width, and cardigan/collar placement as the uploaded image (do NOT zoom in, zoom out, crop her cat ears, or shift her torso).
- Art Style & Lighting: Identical razor-sharp fine colored 2D Japanese anime lineart, luminous pastel shading, fair matte skin with soft rosy cheeks, and clean even flat studio lighting.
- Static Torso & Collar (viewer's perspective): Keep her relaxed open cream chunky-fine ribbed knit cardigan (with the single light-wood round button on the viewer's RIGHT placket), misty blue-grey fine-ribbed low-neck inner top, and open bare collarbone/neck area in the exact same front-facing position.

[HEAD TURN POSE — 25° TO 30° TOWARD VIEWER'S LEFT]
- Angle & Head Attitude: Nose tip and facial centerline turned smoothly 25°–30° toward the viewer's LEFT. Strictly level eye-line (0° pitch — NOT looking up or down) and strictly upright head (0° roll — NOT tilted).
- Expression & Gaze: Identical serene, cool-cute expression with a subtle ~15% closed-lip cat-like smile, both eyes naturally open. Her gaze follows her turned head naturally toward the front-left (do NOT look sideways back at the camera).
- Strict Viewer's-Perspective Identity & 3D Foreshortening (NO mirroring):
  - Far side (viewer's LEFT): Her warm amber-gold jewel eye (#E09F35) naturally foreshortens slightly along the gently curving far-left cheek contour while keeping crisp lashes and clean separation from the nose bridge. Her distinct viewer's-LEFT snow-white hair lock wraps slightly toward the far-left cheek edge and drapes naturally down over the front of the knit collar/chest.
  - Near side (viewer's RIGHT): Her crystalline ice-cyan blue jewel eye (#3CB0E5) is fuller and prominent on the near side, with the tiny beauty mark clearly preserved beneath its outer corner. Her smooth near-right cheek and jawline are clearly visible, and her small dusty blue-grey matte slim criss-cross side ribbon hairclip with narrow trailing ribbon sits cleanly on her near-right temple.
  - Centerline, Ears & Hair: Subtle delicate anime nose tip and closed smiling mouth sit naturally along the turned front-left facial centerline, aligned smoothly with the chin. Both clean bare velvety misty-blue cat ears (pale-pink inner fur, soft white tips) rotate in matching 3D perspective on top of the skull. Her light airy wispy misty-blue bangs curve smoothly over the turned forehead, and her silky misty-blue back hair flows cleanly behind her neck and shoulders.
```

---

#### 参考稿 H2 · 朝画面右半转 25°–30°（有发版）→ 存至 `assets/models/<id>/sheets/head_turn/yaw_R.png`

- **上传图片**：`assets/models/casual_knit/head_crop.png`（**务必新开对话独立生成，严禁将 `yaw_L.png` 水平翻转！**）
- **推荐画幅**：**`1:1` 正方形**，纯白 `#FFFFFF` 背景，无文字
- **复制给 GPT 的提示词（已填好 `casual_knit` 版，直接可用）**：

```text
Using the uploaded 1:1 front-view anime bust close-up (head_crop.png) as a 100% strict scale, framing, proportion, and art-style anchor, redraw ONLY the character's head turned smoothly 25 to 30 degrees to the viewer's RIGHT (a gentle three-quarter view facing front-right), while keeping her shoulders, torso, collar, and neck root anchored in the exact same position on the canvas.

[STRICTLY LOCKED — IDENTICAL TO UPLOADED head_crop.png]
- Canvas, Scale & Anchor: Exact 1:1 square canvas on a pure solid flat #FFFFFF white background. ZERO text, ZERO labels, ZERO borders, ZERO watermarks. Keep the EXACT same head size, crown height, eye-level camera height, neck-root anchor position, shoulder width, and cardigan/collar placement as the uploaded image (do NOT zoom in, zoom out, crop her cat ears, or shift her torso).
- Art Style & Lighting: Identical razor-sharp fine colored 2D Japanese anime lineart, luminous pastel shading, fair matte skin with soft rosy cheeks, and clean even flat studio lighting.
- Static Torso & Collar (viewer's perspective): Keep her relaxed open cream chunky-fine ribbed knit cardigan (with the single light-wood round button on the viewer's RIGHT placket), misty blue-grey fine-ribbed low-neck inner top, and open bare collarbone/neck area in the exact same front-facing position.

[HEAD TURN POSE — 25° TO 30° TOWARD VIEWER'S RIGHT]
- Angle & Head Attitude: Nose tip and facial centerline turned smoothly 25°–30° toward the viewer's RIGHT. Strictly level eye-line (0° pitch — NOT looking up or down) and strictly upright head (0° roll — NOT tilted).
- Expression & Gaze: Identical serene, cool-cute expression with a subtle ~15% closed-lip cat-like smile, both eyes naturally open. Her gaze follows her turned head naturally toward the front-right (do NOT look sideways back at the camera).
- Strict Viewer's-Perspective Identity & 3D Foreshortening (NO mirroring):
  - Near side (viewer's LEFT): Her warm amber-gold jewel eye (#E09F35) is fuller and prominent on the near side, with her smooth near-left cheek and jawline clearly visible. Her distinct viewer's-LEFT snow-white hair lock drapes prominently along the near-left cheek edge and curves down cleanly over the front of the misty blue-grey top and cream cardigan.
  - Far side (viewer's RIGHT): Her crystalline ice-cyan blue jewel eye (#3CB0E5) naturally foreshortens slightly along the gently curving far-right cheek contour while keeping crisp lashes and clean separation from the nose bridge, with the tiny beauty mark still clearly preserved beneath its outer corner. Her small dusty blue-grey matte slim criss-cross side ribbon hairclip with narrow trailing ribbon follows the far-right temple curving naturally toward the far side of her head.
  - Centerline, Ears & Hair: Subtle delicate anime nose tip and closed smiling mouth sit naturally along the turned front-right facial centerline, aligned smoothly with the chin. Both clean bare velvety misty-blue cat ears (pale-pink inner fur, soft white tips) rotate in matching 3D perspective on top of the skull. Her light airy wispy misty-blue bangs curve smoothly over the turned forehead, and her silky misty-blue back hair flows cleanly behind her neck and shoulders.
```

---

#### 参考稿 H3 · 左半转去前发版 → 存至 `assets/models/<id>/sheets/head_turn/yaw_L_clear.png`
#### 参考稿 H4 · 右半转去前发版 → 存至 `assets/models/<id>/sheets/head_turn/yaw_R_clear.png`

> **严格对齐铁律**：生成 `yaw_L_clear.png` 时**只上传刚刚定稿的 `yaw_L.png`**；生成 `yaw_R_clear.png` 时**只上传刚刚定稿的 `yaw_R.png`**（各开一个新对话），不要传 `head_crop.png`！下方同一段像素锁定去发提示词可通用两张图。

- **推荐画幅**：**`1:1` 正方形**，与上传的原图完全像素重合
- **复制给 GPT 的提示词（通用 H3 / H4，直接可用）**：

```text
Perform a strictly pixel-aligned inpainting edit on the uploaded 1:1 three-quarter anime bust illustration to create a "front-hair hidden" anatomical reference version for 2D rigging landmark calibration.

[STRICTLY LOCKED — ZERO MOVEMENT OR RE-DRAWING]
- Keep 100% of the canvas framing, head angle, skull/jawline/cheekbone silhouette, chin, neck, shoulders, cardigan, inner top, BOTH bare cat ears, BOTH heterochromatic eyes (amber-gold on viewer's left, ice-cyan blue with tiny beauty mark on viewer's right), exact eye shapes and gaze direction, nose, closed gentle smile, skin shading, and the long misty-blue back hair behind her neck/shoulders in the EXACT SAME PIXEL POSITIONS as the uploaded image. Do NOT re-pose, resize, shift, or re-render her face or expression.

[ONLY REMOVE & CLEANLY INPAINT]
- Completely remove ONLY: (1) all front bangs covering the forehead and eyebrows, (2) the left and right cheek-framing side hair locks (including the viewer's-LEFT snow-white front hair lock), and (3) the dusty blue-grey side ribbon hairclip on the viewer's right temple.
- Smoothly and naturally inpaint the newly uncovered bare forehead, temples, hairline edge (swept cleanly back behind the forehead/temples into her back hair), both full uninterrupted delicate misty-blue eyebrows, both outer eye corners, both full cheek contours, and the tiny section of knit collar/cardigan previously covered by the snow-white front lock.
- Pure solid flat #FFFFFF white background, identical fine anime lineart and soft pastel shading, ZERO text or markings.
```

#### Step 4 出图验收 5 眼自查（通过后再进入 Step 5）
1. **画幅与颈根重合**：把 `head_crop.png`、`yaw_L.png`、`yaw_R.png` 轮流切图对照，头顶猫耳高度、头部大小、颈根和针织领口几乎不动；
2. **角度与平视**：鼻尖与嘴中线相对正面清晰转向左/右约 25°–30°（不夸张成 45° 侧脸，也不偷懒画成几乎正面），无抬头/低头/歪头；
3. **目光与身份**：目光顺着脸部朝向看向前左/前右（不斜眼回看镜头）；`yaw_L` 和 `yaw_R` 均为左金瞳 + 左白挑染、右蓝瞳 + 右泪痣 + 右细发带，绝无身份互换；
4. **有发/去发严丝合缝**：把 `yaw_L.png` 与 `yaw_L_clear.png`（以及 `yaw_R` 一组）半透明叠放，双眼、下颌、鼻尖、嘴唇和颈领轮廓完全重合，双眉全段、太阳穴和双颊无发丝残留；
5. **角度记录**：若实际成图观感更接近 25° 或 30°，在 `assets/models/<id>/sheets/head_turn/` 留注实际约定角度，供后续 `head_pose.json` 标注使用。

---

### Step 5：2.5D 绿幕拆层与自动抠图对齐（双轨可选）

根据你想投入的精力，自由选择**轻量换装轨**或**完整新形态轨**：

#### 轨道 A · 轻量换装轨（`Outfit`，复用现有头部，仅拆 2～5 张绿幕图）
- 适用于保留现有皮肤的头部/五官/表情、只换衣服的情况；
- 生成纯绿幕 `#00FF00` 拆分图放进 `assets/models/<id>/outfits/<outfit_id>/raw_layers/`：
  - 必选：`03_body`（新衣服全身，擦除头与前发、在颈根/锁骨自然补底）
  - 可选：`01_tail`（新尾饰或素面尾巴）、`15_ear_L` / `18_hair_bow`（若耳饰/发饰有变化）
- 用 [tools/process_layers.py](../tools/process_layers.py) 一键抠绿、去绿边、NCC 对齐输出到 `assets/models/<id>/outfits/<outfit_id>/layers/`；
- 在 `avatar_manifest.json` 对应 Skin 的 `outfits` 数组追加 `layerOverrides`（旧版不需要的图层如 `"collar_back": null` 直接隐藏）。

#### 轨道 B · 完整新形态轨（`Skin v2`，最大化 2.5D 立体感 & 适配头部转向方案）
- 适用于换了新版发丝/刘海/神态/全身服装的新主力形态（如 `casual_knit`）：
  1. **全身大件（上传 `base.png`，2:3 竖版绿幕 `#00FF00`）**：
     - `01_tail`：素面白尖猫尾（补全裙后尾根，参考 [LAYERING_GUIDE_2K.md](LAYERING_GUIDE_2K.md) 并去掉旧版尾铃/蓝绳描述）
     - `02_hair_back`：完整后发（补全颈肩后被遮挡区域，不含白挑染、猫耳与细发带）
     - `03_body`：完整服装躯干 + 双腿 + 袜鞋（**低领补底重点**：擦除头、颈上部与全部前后发，重点擦净压在左胸前的雪白挑染，完整补齐雾灰蓝细坑条打底低圆领与奶油白针织开衫左前襟）
     - *(可选进阶)* `03c_cardigan_front`：若想让敞开的开衫前襟随呼吸/摇摆有额外前景视差，可单独拆开衫左右前襟并配置 `parent: "body"` + `physics`（引擎已原生支持！）
  2. **1:1 头部高清特写（全部上传 `assets/models/<id>/head_crop.png`，绿幕 `#00FF00`）**：
     - **基础层**（沿用 [LAYERING_GUIDE_2K.md](LAYERING_GUIDE_2K.md) 规范，保留原眼白/虹膜/睫毛/眉/嘴独立控制）：
       - `04_head_base`：**低领补底重点** — 裸脸底 + 完整裸颈（向下自然延伸 ~30px 以便塞入雾灰蓝低圆领后方不露缝），保留鼻尖小点、柔和腮红与右眼外下小泪痣，擦净所有头发、猫耳、发带、眉眼与嘴；
       - `05_eye_whites`、`06_irises`、`07_eyelids`、`07b_eyelids_closed`、`07c_eyelids_happy`、`08_brows`（左右合并出图，脚本自动按中轴拆 L/R）；
       - `09_mouth_closed`、`09b_mouth_smile`、`10_mouth_open_fang`、`10b_mouth_small_o`；
       - `11_ears`（一对干净素面雾蓝猫耳，无耳夹，脚本自动拆 `15_ear_L` / `16_ear_R`）。
     - **【新转向方案必拆】三片独立物理前发（取代旧版单片 `12_hair_front`，供远侧鬓发脸颊遮挡与独立双摆物理）**：
       - `12a_hair_front_L.png`（画面左侧贴脸鬓发 + 完整雪白挑染，含压在领口前的白发尾）：
         ```text
         Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the viewer's-LEFT cheek-framing side hair lock together with the entire distinct viewer's-LEFT snow-white chin-to-chest hair lock draping over her collar/cardigan.
         - Keep the exact same 1:1 square canvas, exact pixel position, wispy strand ends, and delicate anime shading.
         - Completely remove the center forehead bangs, the viewer's-RIGHT side hair, the dusty blue-grey side ribbon, all back hair behind the shoulders, both cat ears, the entire face, eyes, neck, and all clothing.
         - Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or green reflections on the white hair lock.
         ```
       - `12b_hair_front_C.png`（中间额前轻薄空气刘海，不含左右长鬓发）：
         ```text
         Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the light airy wispy center forehead bangs across the forehead/brow area (ending cleanly at the left and right temple boundaries).
         - Keep the exact same 1:1 square canvas, exact pixel position, translucent wispy tips, and delicate misty-blue anime hair shading.
         - Completely remove the left and right long cheek-framing side locks (including the viewer's-LEFT snow-white lock), the dusty blue-grey side ribbon, all back hair, both cat ears, the face, eyebrows, eyes, neck, and clothing.
         - Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
         ```
       - `12c_hair_front_R.png`（画面右侧贴脸鬓发，不含细发带）：
         ```text
         Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the viewer's-RIGHT cheek-framing misty-blue side hair lock (cleanly inpainting the tiny band where the side ribbon hairclip previously crossed over it).
         - Keep the exact same 1:1 square canvas, exact pixel position, delicate strand tips, and soft misty-blue anime hair shading.
         - Completely remove the center forehead bangs, the viewer's-LEFT side hair and snow-white lock, the dusty blue-grey side ribbon hairclip, all back hair behind the shoulders, both cat ears, the entire face, eyes, beauty mark, neck, and clothing.
         - Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
         ```
     - **【独立可开关发饰】** `13_hair_bow.png`（画面右侧雾灰蓝细交叉发带 + 垂尾，建议作为 `head` 子层或独立 `Accessory` 槽位）：
       ```text
       Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the small dusty blue-grey matte slim criss-cross side ribbon hairclip and its narrow trailing ribbon on the viewer's RIGHT temple.
       - Keep the exact same 1:1 square canvas, exact pixel position, crisp matte fabric texture, and fine anime lineart.
       - Completely remove all hair, cat ears, face, eyes, neck, and clothing.
       - Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
       ```
  3. **完整 `casual_knit` 全量绿幕提示词手册**：已单独整理至 [LAYERING_GUIDE_CASUAL_KNIT.md](LAYERING_GUIDE_CASUAL_KNIT.md)（共 16 必选 + 4 可选进阶，零旧冬装残留，直接按表复制执行）。
  4. **运行 Python 自动抠图与 Rig 生成流水线**（`tools/process_layers.py` 已原生支持三片前发 `12a/12b/12c_hair_front_L/C/R`、可选 `03c_cardigan_front` 及低圆领 `--no-collar-split`）：
     ```powershell
     python tools/process_layers.py `
       --base assets/models/<id>/base.png `
       --head-meta assets/models/<id>/head_crop_meta.json `
       --input assets/models/<id>/raw_layers `
       --output assets/models/<id>/layers `
       --no-collar-split
     ```

---

### Step 6：清单登记与上线验收（零引擎代码改动）

1. 在 `assets/avatar_manifest.json` 注册新 Skin / Outfit / Accessory / Overlay（结构严格遵循 [shared/avatar_manifest.schema.json](../shared/avatar_manifest.schema.json)）。
2. 如本次仅改动了 `assets/` 资产与 `avatar_manifest.json`，**无需重新构建 `web/dist`**，直接重启桌面挂件即可热加载生效；若同时改了 `web/src/`，执行以下验证命令：
   ```powershell
   npm --prefix web run build
   node --check desktop/main.cjs
   node --check desktop/preload.cjs
   node web/src/engine/physicsAndPointer.test.mjs
   node web/src/engine/headProjection.test.mjs
   node web/src/engine/tailSpine.test.mjs
   node web/src/tracking/tracking.test.mjs
   ```
