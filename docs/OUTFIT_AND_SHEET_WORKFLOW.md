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
6. **全流程色彩与曝光锁死协议（解决一次出图偏暗/偏黄/发色漂移）**
   - AI 生图默认会做“隐式后期调色”（拉高对比度、加深暗部阴影、给浅色衣服加暖黄滤镜、把浅雾蓝头发压暗或染紫）。
   - **三条铁律必须写进每一条出图提示词**：
     1. **角色与结构双图隔离**：同时上传多张参考图时，务必显式声明 **`IMAGE 1` = 100% 唯一的配色、明度、材质与画风真值**，**`IMAGE 2` = 仅作姿态/人体比例/透视骨架蓝图（完全忽略图 2 的衣服款式与色调）**；
     2. **高调平光曝光锁死（High-Key Exposure Lock）**：强制声明 `exact same high-key luminous pastel exposure and brightness curve as IMAGE 1 — ZERO contrast boost, ZERO darkening, ZERO warm/yellow color grading, ZERO ambient-occlusion heavy shading`；
     3. **直接取色指令**：明确要求把肤色亮度、浅雾蓝发色（高明度低饱和冰蓝，非深蓝/非紫）、纯白 `#FFFFFF` 背景以及服装各单品固有色直接按 `IMAGE 1` 同画布取色复刻。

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
- Art Style, Color & Exposure Lock: Keep the exact same razor-sharp fine colored 2D Japanese anime lineart, luminous translucent pastel shading, fair matte skin with soft rosy cheeks, and clean even front studio lighting. Sample the exact high-key brightness curve, porcelain skin luminance, and light airy pastel misty ice-blue hair shade directly from the uploaded image — ZERO extra contrast boost, ZERO darkening, ZERO warm/yellow color grading.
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

#### 分块 A1 · 独立侧视图（双图结构参考版）→ 存至 `assets/models/<id>/sheets/side.png`

- **上传图片（严格按顺序上传 2 张图！）**：
  1. **图 1（IMAGE 1）**：当前新服装正面定稿 `assets/models/<id>/base.png`（**唯一**的角色外貌、服装设计、面料纹理、色彩明度与画风真值）
  2. **图 2（IMAGE 2）**：历史已定稿侧视图（如 `assets/models/casual_knit/sheets/side.png`）（**仅作**侧身人体比例、头骨厚度、后发体积、猫耳透视与姿态骨架参考，彻底忽略图 2 的旧衣服款式与颜色）
- **推荐画幅**：**竖版 `2:3`**，纯白 `#FFFFFF` 底，零文字/边框
- **常见透视错误避坑（已内嵌进下方提示词）**：
  - **左右解剖严格对应（最高频翻车点！）**：正面站立面向观众时，画面左侧 = 角色解剖**右侧**（暖琥珀金瞳 + 左胸雪白挑染），画面右侧 = 角色解剖**左侧**（冰晶青蓝瞳 + 泪痣 + 侧鬓发带）。
    - 因此侧视图**面朝画面左（`← LEFT`）**时，面向镜头的是角色的**解剖左侧**（冰晶青蓝瞳 + 泪痣 + 侧鬓发带）；
    - 若改为**面朝画面右（`RIGHT →`）**，面向镜头的是角色的**解剖右侧**（暖琥珀金瞳 + 雪白挑染）。
    - ⚠️ 若历史参考图（图 2）曾画反过眼睛颜色，下方提示词已显式以图 1 的解剖逻辑为准，绝不被图 2 误导！
  - **头骨与后发不过度蓬松**：锁定图 2 紧凑的头骨厚度与顺滑垂落的后发，避免长发后脑勺鼓成“头盔大头”。
  - **双猫耳前后 3D 透视**：近侧猫耳完整在前，远侧猫耳在头顶后方透视探出耳尖（不画扁、不丢远耳）。
  - **开衫/外套层次不糊成套头衫**：侧面清楚区分外层开衫袖筒、前襟边缘与内搭领口。
- **复制给 GPT 的双图提示词（默认面朝左 `← LEFT`；`【...】` 处按新衣服替换即可）**：

```text
You are given TWO reference images with STRICTLY SEPARATE roles:
- IMAGE 1 (Front View): The 100% EXCLUSIVE source of truth for character identity, outfit design, garment construction, fabric textures, exact colors, skin brightness, hair shade, lineart weight, and art style.
- IMAGE 2 (Previous Side Profile): Strictly a STRUCTURAL & PERSPECTIVE BLUEPRINT ONLY — follow its side-profile head-to-body ratio, compact skull depth, sleek back-hair volume, relaxed standing posture, vertical height alignment, and 3D ear/tail placement, while COMPLETELY IGNORING IMAGE 2's old outfit design, old colors, and any eye-color swap.

Generate a crystal-clear FULL-BODY SIDE PROFILE VIEW (character facing directly to the viewer's LEFT) in the exact same vertical 2:3 aspect ratio on a pure solid flat #FFFFFF white background.

[COLOR, EXPOSURE & STYLE LOCK — SAMPLE DIRECTLY FROM IMAGE 1]
- Match IMAGE 1's exact high-key luminous pastel exposure, bright fair porcelain skin luminance, light airy pastel misty ice-blue hair color (high brightness, low-medium saturation — NOT darker blue, NOT purple), and exact garment base colors & shadow hues as if color-picked on the same digital canvas.
- Apply ZERO extra contrast boost, ZERO overall darkening, ZERO warm/yellow color cast, and ZERO heavy ambient-occlusion shadows.
- Pure artwork ONLY: ZERO text, ZERO labels, ZERO borders, ZERO watermarks, ZERO color swatches.

[PERSPECTIVE & ANATOMY GUARDRAILS — NO COMMON SIDE-VIEW ERRORS]
- Exact Vertical Alignment: Head crown, eye line, chin, shoulders, waist, skirt hem, knees, sock cuffs, and shoe soles must align horizontally at the EXACT same vertical heights (~86% canvas height) as IMAGE 1 and IMAGE 2.
- Compact Skull & Sleek Hair Volume: Follow IMAGE 2's compact, natural anime skull depth (do NOT inflate the back of the head into a puffy helmet). Waist-length misty ice-blue straight back hair cascades smoothly with light feathered tips curving gently away from her back.
- True 3D Cat-Ear Perspective: Near-side velvety misty-blue cat ear (pale-pink inner fur, soft white tip) in clean foreground profile; far-side cat ear peeking naturally slightly behind/above the crown in accurate 3D perspective.
- True Anatomical Left-Side Features (Facing Viewer's LEFT): Because she turned 90° clockwise from IMAGE 1 to face left, her anatomical LEFT side faces the viewer — showing her crystalline ice-cyan blue eye (#3CB0E5) with the tiny beauty mark beneath its outer corner, airy wispy misty-blue bangs, serene subtle gentle smile, and 【当前服装右侧发饰，如：her small dusty blue-grey matte slim criss-cross side ribbon hairclip with trailing narrow ribbon】 pinned neatly at the temple. (Keep the snow-white lock tucked on her far right side, NOT on this near left side.)
- Outfit Side Construction (100% from IMAGE 1): Accurately translate IMAGE 1's exact outfit into clean side profile without merging layers — 【替换新衣侧视结构，例：relaxed open cream chunky-fine ribbed knit cardigan with gently dropped shoulder, full-length cuffed knit sleeve hanging relaxed down at her side, and front placket edge with light-wood round buttons cleanly overlapping the misty blue-grey ribbed inner top; smoky blue-grey matte wool pleated mini skirt in restrained A-line profile; smooth bare thighs; crinkled cream slouchy mid-calf socks; matte-satin black leather penny loafers with refined low heels and subtle ground contact shadow】.
- Cat Tail Root & Curve: Unadorned fluffy misty-blue cat tail emerging cleanly from her lower center-back beneath the skirt hem (never from the waist or side hip), sweeping smoothly backward and curling upward into a fuller snow-white tip.
```

#### 分块 A2 · 独立背视图（双图结构参考版）→ 存至 `assets/models/<id>/sheets/back.png`

- **上传图片（严格按顺序上传 2 张图！）**：
  1. **图 1（IMAGE 1）**：当前新服装正面定稿 `assets/models/<id>/base.png`（**唯一**的配色、明度、面料、服装设计与画风真值）
  2. **图 2（IMAGE 2）**：历史已定稿背视图（如 `assets/models/casual_knit/sheets/back.png`）（**仅作**背面对称站姿、双臂微张间隙、头身比例与后发分布的骨架蓝图，彻底忽略图 2 旧衣服款式与色调）
- **推荐画幅**：**竖版 `2:3`**，纯白 `#FFFFFF` 底，零文字/边框
- **常见透视错误避坑（已内嵌进下方提示词）**：
  - **严格左右水平镜像**：正面在画面右侧的发带，背面必须在**画面左侧**；正面朝画面左甩出的猫尾，背面必须朝**画面右侧**甩出！
  - **猫耳只露耳背**：背面只能看到浅雾蓝毛绒耳背与白耳尖，绝不错误画出正面粉白内耳。
  - **均匀平光不发暗**：背视图最容易被模型加背光暗影，强制锁死与图 1 一致的高调亮白平光。
- **复制给 GPT 的双图提示词（`【...】` 处按新衣服替换即可）**：

```text
You are given TWO reference images with STRICTLY SEPARATE roles:
- IMAGE 1 (Front View): The 100% EXCLUSIVE source of truth for character identity, outfit design, fabric textures, exact colors, skin brightness, hair shade, lineart weight, and art style.
- IMAGE 2 (Previous Back View): Strictly a STRUCTURAL & POSTURE BLUEPRINT ONLY — follow its symmetrical relaxed standing posture, exact vertical height alignment (~86% canvas height), clear gaps between her arms and hips/skirt, head-to-body ratio, back-of-head hair silhouette, and rear tail sweep, while COMPLETELY IGNORING IMAGE 2's old outfit design and old colors.

Generate a crystal-clear FULL-BODY BACK VIEW (character facing directly away from the viewer) in the exact same vertical 2:3 aspect ratio on a pure solid flat #FFFFFF white background.

[COLOR, EXPOSURE & STYLE LOCK — SAMPLE DIRECTLY FROM IMAGE 1]
- Match IMAGE 1's exact high-key luminous pastel exposure, bright fair porcelain skin tone on her legs/hands, light airy pastel misty ice-blue hair shade (NOT darkened or tinted purple), and exact garment colors sampled directly from IMAGE 1.
- Use the EXACT same bright, even, flat studio lighting as IMAGE 1 — ZERO heavy backlighting, ZERO darkened rear shadow cast, ZERO contrast boost, ZERO warm/yellow color grading.
- Pure artwork ONLY: ZERO text, ZERO labels, ZERO borders, ZERO watermarks, ZERO color swatches.

[PERSPECTIVE & ANATOMICAL MIRROR GUARDRAILS]
- Rear Cat Ears ONLY: Show ONLY the fluffy misty ice-blue outer backs of both bare cat ears (with soft white tips) — do NOT show front pink inner-ear fur from behind.
- Strict Horizontal Mirror of Front Asymmetry:
  - Her 【当前服装正面右侧发饰，如：small dusty blue-grey matte slim criss-cross side ribbon hairclip with trailing narrow ribbon】 MUST appear on the viewer's LEFT side of her head (her anatomical left side), while the viewer's RIGHT side of her head is clean and bare.
  - Her unadorned fluffy misty-blue cat tail MUST emerge cleanly from her center-back beneath the skirt hem and sweep gently outward toward the viewer's RIGHT (strictly mirroring IMAGE 1's leftward sweep) with a curled snow-white tip.
- Back Hair & Outfit Readability: Long silky waist-length misty ice-blue straight hair cascades smoothly down her back, gently tapering/parting near the lower ends so the back silhouette of her outfit remains crisp and readable.
- Outfit Back Construction (100% from IMAGE 1): Accurately construct the rear view of IMAGE 1's outfit — 【替换新衣背视结构，例：relaxed cream chunky-fine ribbed knit cardigan draping smoothly across her shoulders and back with clean ribbed cuffs and ribbed bottom hem resting over the upper waist of the smoky blue-grey matte wool pleated mini skirt; full crisp rear skirt pleats with subtle cast shadow onto her smooth bare upper thighs; crinkled cream slouchy mid-calf socks; rear heels of the matte-satin black leather penny loafers with subtle ground contact shadow】.
- Symmetrical Clear Posture: Arms rest naturally down and slightly clear of her hips and skirt edges (matching IMAGE 2's silhouette) with clean white space between sleeves and skirt.
```

#### 分块 B · 4 格表情参考（2×2 或 1×4）→ 存至 `assets/models/<id>/sheets/expressions.png`

- **上传图片**：`base.png`
- **推荐画幅**：`1:1`（2×2 四宫格，单格像素最高、最清晰！）或 `16:9`（1×4 横排）
- **提示词（当前已适配 `casual_knit`，换新衣服只需改领口 1 句）**：

```text
Using the uploaded character illustration as the 100% exact character reference, create a crisp 2x2 grid of FOUR equal square close-up bust/headshot expression panels on a pure solid #FFFFFF white background separated by thin clean white gutters.

[CRITICAL RULES]
- Pure artwork ONLY: ZERO text, ZERO captions, ZERO emojis, ZERO frame decorations.
- Color & Exposure Lock: Sample the exact high-key luminous pastel exposure, bright fair porcelain skin luminance, light airy pastel misty ice-blue hair shade, and garment colors directly from the uploaded image — ZERO contrast boost, ZERO darkening, ZERO warm/yellow color grading across all 4 panels.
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
- Color & Exposure Lock: Match the exact high-key luminous pastel brightness curve and sampled palette of the uploaded image — ZERO contrast boost, ZERO darkening, ZERO warm/yellow color cast.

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
| **首批必做（已完成）** | `assets/models/casual_knit/sheets/head_turn/yaw_L.png`、`yaw_R.png`、`yaw_L_clear.png`、`yaw_R_clear.png` | 水平左右半转与去前发参考稿，已完成 28 点标定与阶段 B+C 落地 |
| **阶段 D 俯仰扩展（现在补充）** | `assets/models/casual_knit/sheets/head_turn/pitch_up.png`、`pitch_down.png`（及对应 `_clear.png`） | 温和抬头/低头约 `±15°~20°`，接入 `head_pose.json` 的 `pitchKeys: [-1, 0, 1]` 二维姿态网格（缺角自动以 `yaw + pitch` 合成预览） |
| **绑定前必做（见 Step 5）** | `assets/models/casual_knit/raw_layers/` 全套绿幕层（含 `12a/12b/12c` 三片前发） | 补齐发下脸底、低领颈部与领口，支持远侧鬓发遮罩裁切与独立五官驱动 |
| **按需后补** | 四个斜向参考（`yaw_L_up` 等）、鼻影/远眼眼线差分 | 等抬头/低头接入并预览四角合成效果后，仅对确有需要的斜向单独补画 |

---

#### 参考稿 H1 · 朝画面左半转 25°–30°（有发版）→ 存至 `assets/models/<id>/sheets/head_turn/yaw_L.png`

- **上传图片**：`assets/models/casual_knit/head_crop.png`（务必新开对话，保证 1:1 构图与比例基准不被污染；如需补充鼻尖/下颌侧面感觉，可附注以 `head_crop.png` 为 100% 尺寸与构图标尺）
- **推荐画幅**：**`1:1` 正方形**，纯白 `#FFFFFF` 背景，无任何文字/角度标注/边框
- **复制给 GPT 的提示词（已填好 `casual_knit` 版，直接可用）**：

```text
Using the uploaded 1:1 front-view anime bust close-up (head_crop.png) as a 100% strict scale, framing, proportion, and art-style anchor, redraw ONLY the character's head turned smoothly 25 to 30 degrees to the viewer's LEFT (a gentle three-quarter view facing front-left), while keeping her shoulders, torso, collar, and neck root anchored in the exact same position on the canvas.

[STRICTLY LOCKED — IDENTICAL TO UPLOADED head_crop.png]
- Canvas, Scale & Anchor: Exact 1:1 square canvas on a pure solid flat #FFFFFF white background. ZERO text, ZERO labels, ZERO borders, ZERO watermarks. Keep the EXACT same head size, crown height, eye-level camera height, neck-root anchor position, shoulder width, and cardigan/collar placement as the uploaded image (do NOT zoom in, zoom out, crop her cat ears, or shift her torso).
- Art Style, Color & Exposure Lock: Identical razor-sharp fine colored 2D Japanese anime lineart, luminous pastel shading, fair matte skin with soft rosy cheeks, and clean even flat studio lighting. Sample the exact high-key brightness curve, porcelain skin luminance, and light airy pastel misty ice-blue hair shade directly from head_crop.png — ZERO contrast boost, ZERO darkening, ZERO warm/yellow color grading.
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
- Art Style, Color & Exposure Lock: Identical razor-sharp fine colored 2D Japanese anime lineart, luminous pastel shading, fair matte skin with soft rosy cheeks, and clean even flat studio lighting. Sample the exact high-key brightness curve, porcelain skin luminance, and light airy pastel misty ice-blue hair shade directly from head_crop.png — ZERO contrast boost, ZERO darkening, ZERO warm/yellow color grading.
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

#### 参考稿 H5 · 轻度抬头 10°–12°（有发版 v2，防气球下巴/人耳/翻白眼）→ 存至 `assets/models/<id>/sheets/head_turn/pitch_up.png`

- **上传图片**：`assets/models/casual_knit/head_crop.png`（新开对话，1:1 画幅）
- **角度秘诀**：模型通常会把提示词角度自动放大约 1.5 倍，所以写 **`10°–12°`（subtle gentle tilt）** 才能稳定落在最适合 2.5D 绑定的真实 `13°–16°` 区间。
- **复制给 GPT 的 v2 提示词（已适配 `casual_knit` 直接可用）**：

```text
Using the uploaded 1:1 front-view anime bust close-up (head_crop.png) as a 100% strict scale, framing, color, exposure, and art-style anchor, redraw ONLY the character's head tilted VERY GENTLY upward by 10 to 12 degrees around her neck joint (a subtle, delicate chin-lift — NEVER an extreme low-angle view), while keeping her shoulders, torso, collar, and neck root anchored in the EXACT same pixel position on the canvas.

[COLOR, EXPOSURE & CANVAS LOCK — ZERO DRIFT FROM head_crop.png]
- Canvas & Anchor: Exact 1:1 square canvas on a pure solid flat #FFFFFF white background. ZERO text, ZERO labels, ZERO borders, ZERO watermarks. Keep the EXACT same head size, neck-root position, shoulder width, and cardigan/collar placement (do NOT stretch her neck taller or zoom in/out).
- Color & Exposure Lock: Sample every color directly from head_crop.png — exact same bright fair porcelain skin luminance, light airy pastel misty ice-blue hair (high brightness, low-medium saturation — NOT darker or purple), cream ribbed cardigan, light-wood button on viewer's RIGHT placket, misty blue-grey ribbed low-neck top, and dusty blue-grey side ribbon. Apply ZERO extra contrast boost, ZERO darkening, and ZERO warm/yellow color cast.

[SUBTLE +10° TO +12° UPWARD PITCH — NATURAL ANIME PROPORTIONS]
- Head Attitude: Strictly symmetrical front-facing (0° yaw, 0° roll), rotating gently back around the neck pivot by only 10°–12°.
- Delicate Tapered Chin & Natural Neck (CRITICAL): Keep her chin small, dainty, and softly V/U-tapered just like head_crop.png — NEVER inflate it into a wide round balloon chin, and NEVER blend the underside of the jaw into a big flat skin disc. Reveal only a slightly longer section of neck with a very soft, subtle pastel jawline shadow underneath the delicate chin (do NOT stretch into an elongated giraffe neck).
- Clear Gentle Eyes & Balanced Facial Proportions (CRITICAL): Keep her exact large, clear, warm, serene anime eyes from head_crop.png with bright luminous iris highlights, looking calmly and gently toward the viewer (NO upward-rolling eyes, NO vacant/blank stare, NO excessive white sclera below the irises). Eyebrows and eyes follow only a very subtle gentle upward arch (︵), preserving her natural nose-to-mouth and mouth-to-chin spacing (do NOT crush the nose into the eyes or leave an oversized blank gap under the mouth). Keep her exact subtle ~15% closed-lip cat-like smile.
- True 3D Cat Ears & Clean Hairline (CRITICAL): Both bare velvety misty-blue cat ears tilt subtly backward with the skull, appearing slightly lower and softly foreshortened behind the crown (NOT standing tall and flat-front like neutral). Keep her light airy wispy misty-blue bangs, viewer's-LEFT snow-white lock, viewer's-RIGHT dusty blue-grey slim criss-cross side ribbon hairclip, viewer's-LEFT warm amber-gold eye (#E09F35), and viewer's-RIGHT ice-cyan blue eye (#3CB0E5) with tiny under-eye beauty mark 100% consistent.
- STRICTLY NO human ears visible at the sides of her face or behind her side locks (keep the exact clean anime cat-girl cheek-to-hair silhouette of head_crop.png).
```

#### 参考稿 H6 · 轻度低头 10°–12°（有发版 v2，防黑化瞪眼/头顶长高/猫耳反翘）→ 存至 `assets/models/<id>/sheets/head_turn/pitch_down.png`

- **上传图片**：`assets/models/casual_knit/head_crop.png`（新开对话，1:1 画幅）
- **复制给 GPT 的 v2 提示词（已适配 `casual_knit` 直接可用）**：

```text
Using the uploaded 1:1 front-view anime bust close-up (head_crop.png) as a 100% strict scale, framing, color, exposure, and art-style anchor, redraw ONLY the character's head tilted VERY GENTLY downward by 10 to 12 degrees around her neck joint (a subtle, gentle nod — NEVER an extreme top-of-head view), while keeping her shoulders, torso, collar, and neck root anchored in the EXACT same pixel position on the canvas.

[COLOR, EXPOSURE & CANVAS LOCK — ZERO DRIFT FROM head_crop.png]
- Canvas & Anchor: Exact 1:1 square canvas on a pure solid flat #FFFFFF white background. ZERO text, ZERO labels, ZERO borders, ZERO watermarks. Keep the EXACT same head size, neck-root position, shoulder width, and cardigan/collar placement.
- Color & Exposure Lock: Sample every color directly from head_crop.png — exact same bright fair porcelain skin luminance, light airy pastel misty ice-blue hair (high brightness, low-medium saturation — NOT darker or purple), cream ribbed cardigan, light-wood button on viewer's RIGHT placket, misty blue-grey ribbed low-neck top, and dusty blue-grey side ribbon. Apply ZERO extra contrast boost, ZERO darkening, and ZERO warm/yellow color cast.

[SUBTLE -10° TO -12° DOWNWARD PITCH — LOCKED CROWN HEIGHT & SOFT GENTLE EYES]
- Head Pivot & Crown Height Lock (CRITICAL): Strictly symmetrical front-facing (0° yaw, 0° roll), pivoting gently forward/downward around the neck joint by only 10°–12°. The top of her head/crown MUST stay at or slightly BELOW the crown height of head_crop.png (NEVER expand or grow taller upward). Her delicate chin tucks slightly lower toward her collarbone, slightly shortening the visible neck with a soft delicate shadow under the chin.
- Warm, Soft, Unchanged Gentle Expression (CRITICAL): Preserve 100% of her serene, warm, cute, gentle open anime eyes and bright sparkling iris highlights from head_crop.png, looking softly and warmly toward the viewer. Upper eyelids MUST remain open and naturally arched (do NOT flatten or droop heavy eyelids over the top half of the irises; NO glaring, NO gloomy/dark/smug/sanpaku stare; keep light airy bangs gently parted so strands do NOT stab heavily over the pupil centers).
- Natural Subtle Downward Perspective: Slightly more of the upper hair crown/parting shows as the head tips gently forward; brows, eyes, tiny nose dot, and gentle ~15% closed smiling mouth follow a very subtle downward-curving arc (︶) while keeping a soft, cute, natural jawline (not overly sharp or pointy).
- True 3D Cat-Ear Forward Tilt (CRITICAL): Both bare velvety misty-blue cat ears tip slightly forward with the skull, sitting at or slightly lower than neutral height — showing slightly more of the fluffy pale-blue upper ear-back slope while the pale-pink inner ear openings angle slightly narrower (do NOT make the cat ears taller or more upright than head_crop.png).
- Identity (100% unchanged, viewer's perspective): Viewer's LEFT = warm amber-gold eye (#E09F35) + snow-white hair lock draping down over her left collar; viewer's RIGHT = ice-cyan blue eye (#3CB0E5) + tiny beauty mark beneath outer corner + dusty blue-grey slim criss-cross side ribbon hairclip; NO human ears visible.
```

#### 参考稿 H7 / H8 · 抬头与低头去前发版（推荐同步生成，标定精度 < 1 px）
- `assets/models/<id>/sheets/head_turn/pitch_up_clear.png`（**只上传定稿后的 `pitch_up.png`**）
- `assets/models/<id>/sheets/head_turn/pitch_down_clear.png`（**只上传定稿后的 `pitch_down.png`**）
- 直接复用上方 **H3 / H4 通用像素锁定去发提示词** 即可（只需把第一句 `three-quarter anime bust` 改成 `front-facing tilted anime bust`，其余 100% 不动；如果只想先出 H5/H6 两张有发版让我先验收角度与色彩，也可以等确认满意后再 1 分钟补 H7/H8！）。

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
