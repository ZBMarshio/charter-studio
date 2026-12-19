# `casual_knit` 全量 2.5D 绿幕拆层操作手册（适配头部转向方案）

> **目标**：为新版主力常服 `casual_knit`（奶油白针织开衫 + 雾灰蓝细坑条低圆领打底 + 烟灰蓝呢料百褶裙 + 奶白堆堆袜 + 黑色乐福鞋 + 素面猫耳/猫尾 + 雾灰蓝细交叉发带）生成全套绿幕拆层原图，存入 `assets/models/casual_knit/raw_layers/`。<br>
> **升级亮点**：本手册已按 [HEAD_TURN_TECHNICAL_PLAN.md](HEAD_TURN_TECHNICAL_PLAN.md) 升级为**三片独立前发（`12a/12b/12c`）+ 低领完整裸颈补底 + 全套 4 表情嘴型 & 3 状态眼睑**，[process_layers.py](../tools/process_layers.py) 已同步支持一键抠绿、去绿边、对齐与 Rig 生成。

---

## 一、出图前 4 条铁律（防跑偏、防糊边）

1. **每张图务必新开一个对话**，只上传「对应参考底图 + 当层提示词」，不要在同一对话里连续改十几层。
2. **严格区分两张参考底图**：
   - **Part A · 全身大件（3 必选 + 1 可选）** → 上传 **`assets/models/casual_knit/base.png`**（`2:3` 竖版 `2048×3072`）
   - **Part B · 头部与五官（13 必选 + 3 可选进阶）** → 上传 **`assets/models/casual_knit/head_crop.png`**（`1:1` 正方形 `1024×1024`）
3. **统一左右与绿幕标准**：
   - 全部按**观众视角左右**：`L`（画面左）= 暖琥珀金瞳 `#E09F35` + 左胸雪白挑染；`R`（画面右）= 冰晶青蓝瞳 `#3CB0E5` + 右眼外下泪痣 + 右侧雾灰蓝细发带；双猫耳与白尖猫尾均为**纯素面**（无耳夹、无尾铃、无蝴蝶结）。
   - 背景严格纯绿 `#00FF00`，无阴影、无渐变、无文字；优先下载无损 `.png`（`.jpg/.webp` 脚本也可读取，文件名严格按下面命名）。
4. **推荐分批节奏**：先试出 **`03_body.png`**、**`04_head_base.png`** 和 **`12a_hair_front_L.png`** 这 3 张关键图发我快速验一次，确认绿幕干净度和补底质量后再批量生成其余图层。

---

## 二、Part A：全身大件（全部上传 `assets/models/casual_knit/base.png`）

### 1. `01_tail.png` — 素面白尖猫尾（必选）
- **上传图片**：`assets/models/casual_knit/base.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/01_tail.png`
- **复制给 AI 的提示词**：
```text
Using the attached 2:3 full-body anime character illustration as an exact pixel-aligned reference, isolate ONLY the unadorned fluffy misty-blue cat tail with its curled snow-white tip sweeping out to the viewer's left.
- Keep the exact same 2:3 vertical canvas, scale, position, soft velvety-matte fur texture, fine anime lineart, and shading as the reference.
- Keep the tail 100% clean and bare (plain soft fur only, zero ribbons, zero bells, zero accessories).
- Naturally inpaint and extend the hidden upper root of the tail about 10% longer upward behind where the pleated skirt and thigh used to be, tapering cleanly in matching misty-blue fur so it never shows a cut gap when swinging.
- Completely remove the entire character (head, hair, cardigan, top, pleated skirt, legs, socks, shoes) and replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows, gradients, or green tint on the white tip.
```
- **3 秒自检**：纯绿背景；白尖素面猫尾位置弧度与原图一致；尾根向上略微补长；无大腿或裙摆残留。

---

### 2. `02_hair_back.png` — 完整后发（必选）
- **上传图片**：`assets/models/casual_knit/base.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/02_hair_back.png`
- **复制给 AI 的提示词**：
```text
Using the attached 2:3 full-body anime character illustration as an exact pixel-aligned reference, isolate ONLY the long loose back hair flowing behind the character's head, neck, shoulders, cardigan, and arms (all the long silky misty ice-blue straight back hair behind her body).
- Keep the exact same 2:3 vertical canvas, scale, position, delicate fine anime lineart, and luminous misty-blue strand shading as the reference.
- Naturally inpaint the occluded inner area of the back hair behind her head, neck, upper back, and torso so it forms a complete, continuous, smooth curtain of long misty-blue back hair with no blank holes.
- Completely remove the face, front bangs, cheek-framing side locks (including the viewer's-left snow-white front hair lock), the viewer's-right dusty blue-grey side ribbon hairclip, both cat ears, the entire body, knit cardigan, ribbed inner top, pleated skirt, legs, socks, shoes, and cat tail.
- Replace everything outside the back hair with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
- **3 秒自检**：被身体遮住的后发中段自然补全连贯；没有留下猫耳、细发带或左侧白挑染。

---

### 3. `03_body.png` — 完整常服身体与四肢（必选 · 低领补底重点）
- **上传图片**：`assets/models/casual_knit/base.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/03_body.png`
- **复制给 AI 的提示词**：
```text
Using the attached 2:3 full-body anime character illustration as an exact pixel-aligned reference, isolate ONLY the character's body and minimalist knit outfit from the low crewneck collar and shoulders down to the shoes: the relaxed open cream chunky-fine ribbed knit cardigan (with its 3 light-wood round buttons along the viewer's right placket and ribbed cuffs/hem), the misty blue-grey fine-ribbed low-neck inner top, the smoky blue-grey matte wool pleated mini skirt, bare arms and hands, smooth bare thighs and legs, crinkled cream slouchy mid-calf socks, and matte-satin black leather penny loafers.
- Keep the exact same 2:3 vertical canvas, scale, position, knit/wool textures, fine anime lineart, and even lighting as the reference.
- Completely remove the head, the entire bare neck skin above the misty blue-grey low crewneck collar rim (keep the clean inner neckline rim intact so a separate neck layer can sit cleanly behind it), ALL front and back hair (especially the viewer's-left snow-white hair lock draping over the left shoulder/cardigan/top), both cat ears, the side ribbon, and the cat tail peeking behind the legs.
- Cleanly and seamlessly inpaint the cream knit cardigan left lapel/shoulder and the misty blue-grey ribbed inner top where the snow-white lock and long hair strands previously overlapped, so the knitwear looks 100% complete and unobstructed.
- Replace everything outside the body and outfit with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows, floor shadows, or green reflections on the cream cardigan or cream socks.
```
- **3 秒自检**：左胸雪白挑染擦得干干净净，下面的奶油白针织纹理与雾灰蓝坑条补全自然；裸颈已全部擦除成纯绿，只留平整低圆领口；腿后猫尾擦净；鞋底地面阴影已去掉。

---

### 3c. `03c_cardigan_front.png` — 开衫左右前襟前景层（可选进阶 · 呼吸摆动视差）
> 若想追求极致 2.5D 立体感（呼吸与摇摆时开衫敞开的前襟在打底衫和裙子前方轻微摆动），再补这张；不画也完全不影响全量上线。
- **上传图片**：`assets/models/casual_knit/base.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/03c_cardigan_front.png`
- **复制给 AI 的提示词**：
```text
Using the attached 2:3 full-body anime character illustration as an exact pixel-aligned reference, isolate ONLY the left and right hanging front panels (front lapels, front ribbed plackets, and the 3 light-wood round buttons on the viewer's right placket) of the open cream chunky-fine ribbed knit cardigan at the EXACT same pixel coordinates, scale, width, shoulder top, bottom hem, and button sizes/positions as the reference.
- CRITICAL SCALE LOCK: Keep the exact same 2:3 vertical canvas and 100% identical pixel alignment — DO NOT enlarge, zoom, recenter, widen the center gap, or reshape the cardigan into a sleeveless vest. The shoulder line, bottom hem, and all 3 wooden buttons must sit at the exact same pixel coordinates and sizes as the reference.
- Cleanly inpaint the tiny section of the viewer's-left cardigan front panel previously covered by the snow-white front hair lock.
- Completely remove the sleeves (ending cleanly along the armhole seams), head, hair, inner misty blue-grey top, pleated skirt, legs, socks, shoes, and cat tail.
- Replace everything outside the cardigan front panels with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or green tint on the cream knit.
```

---

## 三、Part B：1:1 高清头部与五官（全部上传 `assets/models/casual_knit/head_crop.png`）

### 4. `04_head_base.png` — 裸脸底 + 延伸裸颈（必选 · 低领补底重点）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/04_head_base.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the bare head shape, face skin, and full bare neck (a clean faceless anime head-and-neck base for 2D rigging).
- Keep the exact same 1:1 square canvas, scale, exact skull/cheek/jawline/chin contour, soft delicate pale-brown outline (do NOT thicken or darken the jawline contour), fair matte anime skin shading, smooth airbrushed pink cheek blush (NO diagonal hatch lines and NO white cheek highlight dots), tiny subtle nose dot, and the tiny beauty mark under the viewer's RIGHT eye.
- Completely remove ALL hair (front bangs, side locks, snow-white lock, back hair), BOTH cat ears, the dusty blue-grey side ribbon hairclip, BOTH eyebrows, BOTH eyes and eyelashes, the mouth, and ALL clothing (cardigan and misty blue-grey inner top).
- Cleanly and smoothly inpaint the bare forehead, temples, eye sockets, and mouth area with matching soft fair skin tone so the face is completely smooth and blank (preserving only the tiny nose dot, subtle cheek blush, and viewer's-right beauty mark).
- IMPORTANT FOR LOW CREWNECK: Naturally extend the bare neck and upper collarbone/chest skin downward by about 35–40 pixels below the original neckline with matching smooth skin shading so it tucks cleanly behind the low misty blue-grey crewneck collar when the head nods or tilts without ever showing a gap.
- Replace everything outside the head and extended neck with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
- **3 秒自检**：光滑干净的无眉无眼无嘴无发蛋壳头 + 向下自然延长的裸颈/锁骨底；保留右眼外下小泪痣；脸颊轮廓与原图严丝合缝。

---

### 5. `05_eye_whites.png` — 左右眼白（必选 · 脚本自动拆 L/R）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/05_eye_whites.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the two sclera shapes (the white part of both eyes, including the soft pale cool shadow near the upper rim of the sclera).
- Keep the exact same 1:1 square canvas, exact positions, and exact eye-opening shapes of BOTH the viewer's left and right eyes.
- Completely remove the amber-gold and ice-cyan irises/pupils, all eyelashes and eyelids, eyebrows, face skin, hair, ears, side ribbon, and clothes. Fill the inside of both eye shapes purely with clean anime sclera white (with subtle soft upper shading).
- Replace everything outside the two eye-white shapes with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 6. `06_irises.png` — 左右异色宝石瞳孔（必选 · 脚本自动拆 L/R）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/06_irises.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the two luminous heterochromatic jewel irises/pupils (viewer's LEFT: warm amber-gold jewel iris #E09F35; viewer's RIGHT: crystalline ice-cyan blue jewel iris #3CB0E5), preserving every sparkle highlight, dark outer rim, vertical cat-like pupil accent, and inner jewel gradient.
- Keep the exact same 1:1 square canvas, scale, and exact positions of both irises.
- Slightly complete the very top curved edge of each iris (the tiny sliver covered by the upper eyelash) into a clean complete oval so it will not clip when the character looks downward.
- Completely remove the white sclera, all eyelashes, eyelids, eyebrows, face skin, beauty mark, hair, ears, side ribbon, and clothes.
- Replace everything outside the two irises with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 7. `07_eyelids.png` — 左右睁眼睫毛与眼眶线（必选 · 脚本自动拆 L/R）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/07_eyelids.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the upper eyelashes, delicate upper eyelid fold creases, outer corner lashes, and thin lower lash lines of BOTH eyes.
- Keep the exact same 1:1 square canvas, exact positions, dark brown-slate lash color, and razor-sharp fine anime lineart.
- CRITICAL: The inside of both eyes (where the white sclera and colored irises were) MUST be completely hollow/empty filled with pure bright green (#00FF00) so the sclera and irises layer cleanly behind the eyelashes.
- Completely remove the irises, sclera, eyebrows, face skin, tiny beauty mark, hair, ears, side ribbon, and clothes.
- Replace everything except the eyelashes and eyelid creases with a flat, solid, uniform chroma-key bright green background (#00FF00).
```
- **3 秒自检**：眼眶中间必须是纯绿色镂空；眉毛不要残留进来；右眼下泪痣不要带进来（已留在 `04_head_base`）。

---

### 7b. `07b_eyelids_closed.png` — 左右闭眼睫毛（必选 · 眨眼与单眼 Wink）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/07b_eyelids_closed.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY the serenely closed-eye eyelash lines for BOTH eyes at the exact same eye positions (gentle, soft downward-curved calm anime closed eyelashes matching the exact lash thickness, dark brown-slate color, wispy outer lash ends, and fine anime art style of the reference).
- Keep the exact same 1:1 square canvas and exact left/right eye alignment.
- Completely remove everything else (no skin, no eyebrows, no hair, no open eyes, no beauty mark, no clothes).
- Put ONLY the two gentle closed-eye eyelash curves on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

---

### 7c. `07c_eyelids_happy.png` — 左右开心弯月笑眼睫毛（强推进阶 · `⌒ ⌒`）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/07c_eyelids_happy.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY two cheerful, happy upward-curved smiling closed eyelash arcs (gentle happy anime squinting smile eyes shaped like soft arches ⌒ ⌒) at the exact same left and right eye positions as the reference.
- Keep the exact same 1:1 square canvas, exact eye center alignment, delicate dark brown-slate eyelash thickness, wispy outer lash tips, and soft pastel anime art style as the reference.
- Completely remove everything else (no face skin, no open eye whites, no irises, no eyebrows, no hair, no ears, no side ribbon, no clothes).
- Put ONLY the two isolated happy upward-curved eyelash arcs on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

---

### 8. `08_brows.png` — 左右眉毛（必选 · 脚本自动拆 L/R）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/08_brows.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the two delicate thin misty periwinkle-blue eyebrows (cleanly reconstructing any section lightly overlapped by wispy bangs into two smooth, complete, symmetrical thin eyebrows).
- Keep the exact same 1:1 square canvas, exact positions, calm gentle expression, and soft misty-blue brow color as the reference.
- Completely remove all hair, bangs, eyes, eyelashes, skin, ears, side ribbon, and clothes.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 9. `09_mouth_closed.png` — 默认清冷淡笑闭嘴（必选）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/09_mouth_closed.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the small serene subtle cat-like closed smile mouth line and its tiny soft-pink lip shading right at the mouth.
- Keep the exact same 1:1 square canvas and exact mouth position, curve, and delicate petite size as the reference.
- Completely remove all face skin, nose dot, eyes, eyebrows, hair, ears, side ribbon, and clothes.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 9b. `09b_mouth_smile.png` — 明显温柔微笑闭嘴（强推进阶）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/09b_mouth_smile.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a crisp, thin, single upturned rose-brown closed smiling anime mouth line (clearly happier and slightly wider than her neutral default mouth, petite and dainty) at the exact same mouth anchor position as the reference.
- Keep the exact same 1:1 square canvas, exact mouth anchor position, delicate thin anime line weight, and sharp clean line edges directly on the green screen — strictly NO translucent lower-lip shading, NO pink lip gloss/blush smudge, and NO soft shadow gradient underneath the mouth line.
- Completely remove all face skin, nose, eyes, eyebrows, hair, ears, side ribbon, and clothes.
- Put ONLY the isolated crisp closed smiling mouth line on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

---

### 10. `10_mouth_open_fang.png` — 开心张口小虎牙（必选）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/10_mouth_open_fang.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a petite, dainty cute open smiling anime mouth anchored with its UPPER LIP sitting directly on the exact mouth line and exact horizontal center of the reference's mouth (do NOT shift left toward canvas center and do NOT drop the mouth down toward the chin).
- Size & Placement: Keep the mouth small and refined for this petite anime girl — horizontal width matching her reference closed mouth width, modest vertical opening so the bottom lip stays comfortably high and well clear above her chin, with one small adorable upper anime cat fang (yaeba), clean soft warm-pink inner mouth interior, subtle light-pink tongue, and crisp fine anime lineart.
- Completely remove all face skin, nose, eyes, eyebrows, hair, ears, side ribbon, and clothes.
- Put ONLY the isolated open-mouth-with-small-fang drawing on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

---

### 10b. `10b_mouth_small_o.png` — 说话微张小口型（强推进阶）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/10b_mouth_small_o.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a small, cute, slightly open anime speaking mouth (a dainty soft oval/teardrop half-open "o"/"a" mouth roughly half the size of a big open laugh, with delicate soft-pink inner mouth shading and a tiny subtle hint of upper edge/mini fang) at the exact same mouth anchor position as the reference.
- Keep the exact same 1:1 square canvas, exact mouth anchor position, petite dainty scale matching this cool-cute anime girl, and crisp fine pastel anime lineart.
- Completely remove all face skin, nose, eyes, eyebrows, hair, ears, side ribbon, and clothes.
- Put ONLY the isolated small half-open mouth on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

---

### 11. `11_ears.png` — 一对素面雾蓝猫耳（必选 · 脚本自动拆 L/R）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/11_ears.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the two clean bare fluffy velvety-matte misty-blue cat ears (soft pale-pink inner ear, fluffy white inner ear tufts, clean fur outline, zero ear cuffs or accessories on either ear).
- Keep the exact same 1:1 square canvas, exact ear positions, size, soft fur texture, and fine anime art style as the reference.
- Gently extend the bottom root of both cat ears downward by about 15–20 pixels with matching misty-blue fur so they tuck smoothly into the hair without showing a gap when twitching or flattening into airplane ears.
- Completely remove all hair, head, face, side ribbon, and clothing.
- Replace everything outside the two bare cat ears with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
- **3 秒自检**：两只猫耳都是干净素面（没有任何旧版银星耳夹或蝴蝶结），耳根向下自然补全约 15–20 px。

---

### 12a. `12a_hair_front_L.png` — 左侧贴脸鬓发 + 完整雪白挑染（必选 · 新转向方案三片前发）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/12a_hair_front_L.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the viewer's-LEFT cheek-framing misty-blue side hair lock together with the entire distinct viewer's-LEFT snow-white chin-to-chest hair lock draping over her collar and cardigan.
- Keep the exact same 1:1 square canvas, exact pixel position, cohesive soft strand tips (keep the lower snow-white lock as one clean plush S-curved strand tapering to a single soft curled tip—avoid splitting into ultra-thin stray floating filaments or trapping narrow green slivers between hair wisps, and taper/feather the upper-right root softly at the crown part instead of ending in a flat squared-off cut edge), luminous misty-blue top roots blending smoothly into the curled snow-white lock, and crisp fine anime shading as the reference.
- Completely remove the center forehead bangs, the viewer's-RIGHT side hair, the dusty blue-grey side ribbon, all long back hair flowing behind the shoulders/arms, both cat ears, the entire face, eyes, eyebrows, neck, and all clothing.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or green tint on the snow-white hair lock.
```
- **3 秒自检**：包含左侧贴脸雾蓝鬓发 + 整缕垂到胸前的雪白挑染发尖；不要把中间额头刘海和背后大片后发带进来；白发边缘干净无绿染。

---

### 12b. `12b_hair_front_C.png` — 中间轻薄空气刘海与头顶发旋（必选 · 新转向方案三片前发）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/12b_hair_front_C.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the top scalp hair crown, the light airy wispy center forehead bangs, AND the full curved left and right outer temple/forehead-framing hair wings curving smoothly down both sides of the forehead to outer-eye level.
- CRITICAL COVERAGE (NO BALD TEMPLE GAPS): Keep the exact same 1:1 square canvas and pixel position, and DO NOT chop the sides into a narrow boxy rectangle — let the outer left and right temple hair wings extend generously (~25–35 px wider than the outer eyebrow corners on BOTH sides) so they curve naturally around the temples and overlap seamlessly underneath the separate left and right cheek side locks with zero exposed forehead or temple skin even during head turns.
- Keep clean cohesive wispy bang tips (avoid ultra-thin isolated single-pixel hair filaments trapping narrow green slivers) and delicate misty-blue anime hair shading matching the reference.
- Completely remove the long lower cheek-to-chest side locks (including the viewer's-LEFT snow-white lock), the dusty blue-grey side ribbon, all long back hair behind her neck and shoulders, both cat ears, the face, eyebrows, eyes, neck, and clothing.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
- **3 秒自检**：保留头顶发旋盖住头壳顶部 + 额前中间空气刘海；左右两缕垂过脸颊的长鬓发已经干净剥离（由 `12a` 和 `12c` 独立负责）。

---

### 12c. `12c_hair_front_R.png` — 右侧贴脸鬓发（必选 · 不含细发带 · 新转向方案三片前发）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/12c_hair_front_R.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the COMPLETE viewer's-RIGHT misty-blue cheek-framing side hair lock at its EXACT pixel position and FULL layered thickness from the right temple/crown edge all the way down past her right cheek to the jawline/chin-level wispy tips.
- CRITICAL THICKNESS & INPAINTING: Do NOT shave or thin this into a narrow outer crescent — preserve the entire full width of the inner and outer right cheek hair strands from the outer eye corner to the outer hair edge, and cleanly inpaint continuous layered misty-blue hair strands where the dusty blue-grey side ribbon hairclip previously crossed over it. Taper the upper-left root smoothly at the crown part and avoid ultra-thin isolated filaments trapping narrow green slivers.
- Completely remove the center forehead bangs, the viewer's-LEFT side hair and snow-white lock, the dusty blue-grey side ribbon hairclip and its trailing ribbon, all long back hair behind the shoulders/arms, both cat ears, the entire face, eyes, beauty mark, neck, and clothing.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
- **3 秒自检**：只有画面右侧贴脸垂落的雾蓝鬓发；原本被细发带压住的小段发丝已补全连贯；细发带本身彻底擦除。

---

### 13. `13_hair_bow.png` — 右侧雾灰蓝细交叉发带（必选 · 独立物理/可开关发饰）
- **上传图片**：`assets/models/casual_knit/head_crop.png`
- **保存路径**：`assets/models/casual_knit/raw_layers/13_hair_bow.png`
- **复制给 AI 的提示词**：
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, isolate ONLY the small dusty blue-grey matte slim criss-cross side ribbon hairclip and its narrow trailing ribbon on the viewer's RIGHT temple.
- Keep the exact same 1:1 square canvas, exact pixel position, crisp matte fabric texture, subtle shading, and fine anime lineart as the reference.
- Completely remove all hair, cat ears, face, eyes, beauty mark, neck, and clothing.
- Replace everything outside the slim criss-cross ribbon hairclip and its trailing ribbon with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

---

## 四、完成后文件清单核对与一键处理命令

全部生成后，`assets/models/casual_knit/raw_layers/` 目录应包含以下文件（16 必选 + 4 可选）：

```text
assets/models/casual_knit/raw_layers/
├── 01_tail.png                  # 必选 (base.png)
├── 02_hair_back.png             # 必选 (base.png)
├── 03_body.png                  # 必选 (base.png)
├── 03c_cardigan_front.png       # 可选进阶 (base.png)
├── 04_head_base.png             # 必选 (head_crop.png)
├── 05_eye_whites.png            # 必选 (head_crop.png)
├── 06_irises.png                # 必选 (head_crop.png)
├── 07_eyelids.png               # 必选 (head_crop.png)
├── 07b_eyelids_closed.png       # 必选 (head_crop.png)
├── 07c_eyelids_happy.png        # 强推进阶 (head_crop.png)
├── 08_brows.png                 # 必选 (head_crop.png)
├── 09_mouth_closed.png          # 必选 (head_crop.png)
├── 09b_mouth_smile.png          # 强推进阶 (head_crop.png)
├── 10_mouth_open_fang.png       # 必选 (head_crop.png)
├── 10b_mouth_small_o.png        # 强推进阶 (head_crop.png)
├── 11_ears.png                  # 必选 (head_crop.png)
├── 12a_hair_front_L.png         # 必选 (head_crop.png)
├── 12b_hair_front_C.png         # 必选 (head_crop.png)
├── 12c_hair_front_R.png         # 必选 (head_crop.png)
└── 13_hair_bow.png              # 必选 (head_crop.png)
```

文件凑齐后，使用本地 Python 环境运行（注意加上低圆领参数 `--no-collar-split`，保留独立裸颈 `04a_neck.png` 切分、跳过高领后壁切分）：

```powershell
python tools/process_layers.py `
  --base assets/models/casual_knit/base.png `
  --head-meta assets/models/casual_knit/head_crop_meta.json `
  --input assets/models/casual_knit/raw_layers `
  --output assets/models/casual_knit/layers `
  --no-collar-split
```

---

## 五、进阶说话嘴型过渡补强包（解决说话断层，再补 3 必选 + 1 可选）

> **全部上传 `assets/models/casual_knit/head_crop.png`（`1:1`），每张新开对话，存至 `assets/models/casual_knit/raw_layers/`。**<br>
> 画风严格保持柔和日系水彩风：细暖棕红描边（不要粗黑边）、柔和淡粉口腔、**嘴下严禁画半透明下唇阴影或肉色块**，直接落纯绿 `#00FF00`。

### 1. `09c_mouth_tiny_u.png` — 极小微张圆口 `u`（必选 · 说话起手过渡）
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a very tiny, delicate, slightly parted round anime speaking mouth (a petite miniature "u" / barely parted small bud mouth, roughly 1/3 the width of her closed smile and only slightly open vertically) anchored directly on the exact horizontal center and exact mouth line of the reference's mouth.
- Style & Scale: Delicate thin warm rose-brown anime outline (NOT thick black ink), tiny soft warm-pink inner opening, petite cute scale matching this cool-cute anime girl.
- Strictly NO lower-lip shadow, NO skin/blush smudge, NO teeth, and NO face/nose/eyes/hair/clothes.
- Put ONLY the isolated tiny parted mouth on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

### 2. `10c_mouth_half_e.png` — 微张扁宽说话口 `i / e`（必选 · 日常说话最高频）
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a dainty, softly open horizontal-oval anime speaking mouth for "e" / "i" vowels (wider horizontally than tall, matching the exact width of her reference closed mouth, modest shallow vertical opening showing a clean thin bright white upper-teeth edge and soft warm-pink inner mouth), with its UPPER LIP anchored directly on the exact mouth line and horizontal center of the reference's mouth.
- Style & Scale: Delicate thin warm rose-brown anime outline matching head_crop.png (NOT thick black ink), gentle neutral-pleasant expression (not a huge laugh), bottom lip comfortably clear above the chin.
- Strictly NO lower-lip shadow/blush smudge, NO face skin, NO nose/eyes/hair/clothes.
- Put ONLY the isolated horizontal speaking mouth on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

### 3. `10d_mouth_mid_a.png` — 自然中张说话口 `a`（必选 · 衔接微张与大笑虎牙）
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a natural medium-open anime speaking mouth for the "a" vowel (a clean soft rounded-triangle / gentle almond open shape, clearly larger than a tiny "o" mouth yet noticeably calmer and smaller than a big wide laugh, with a soft warm-pink interior, subtle lighter-pink tongue curve, and a tiny delicate hint of upper teeth—no exaggerated wide grin), with its UPPER LIP anchored directly on the exact mouth line and exact horizontal center of the reference's mouth.
- Style & Scale: Delicate thin warm rose-brown anime outline matching head_crop.png (NOT thick black ink), horizontal width matching her reference closed mouth width, modest vertical height staying well clear above her chin.
- Strictly NO lower-lip shadow/blush smudge, NO face skin, NO nose/eyes/hair/clothes.
- Put ONLY the isolated medium-open "a" mouth on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```

### 4. `09d_mouth_pout.png` — 猫系轻嘟 / 微撇闭嘴（可选加分 · 配合 `mouthSmile < 0` 与飞机耳）
```text
Using the attached 1:1 anime head close-up (head_crop.png) as an exact pixel-aligned reference, draw ONLY a crisp, thin, dainty slightly pouting closed anime mouth line (a petite gentle downward-curved or subtle cat-like pouty "^" closed lip line, slightly narrower than her neutral smile) anchored directly on the exact mouth line and horizontal center of the reference's mouth.
- Style & Scale: Single crisp thin warm rose-brown anime line matching head_crop.png (NOT thick black ink), strictly NO translucent lower-lip shadow, NO pink blush/gloss smudge underneath the line.
- Completely remove all face skin, nose, eyes, eyebrows, hair, ears, side ribbon, and clothes.
- Put ONLY the isolated crisp pouting mouth line on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
