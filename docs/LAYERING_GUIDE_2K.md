# Gemini Pro 绿幕拆层与遮挡补全操作手册

> **本阶段目标**：用你的 **Gemini Pro 网页端**，把已定稿的 2K 角色图拆分成 **13 组绿幕部件图**（再加 1 张可选闭眼睫毛），全部保存到 `assets/models/winter_coat/raw_layers/` 文件夹中。后续由 Python 工具自动去绿幕、去绿边、对齐并拆分左右对称部件。

---

## 一、出图前必读的 4 条黄金铁律（防糊、防偏、防穿帮）

1. **绝不要在一个对话里连续改 13 次！**
   每次拆新图层时，请**新建对话**（或重新上传原始参考图），只放「对应参考图 + 当层提示词」。这样每张零件都以原图为唯一标尺，不会越画越歪。
2. **用哪张图做底图？（分两组，清晰度直接翻倍）**
   - **全身大件（3 张：`01_tail`、`02_hair_back`、`03_body`）** → 上传 [assets/models/winter_coat/base.png](../assets/models/winter_coat/base.png)（2:3 竖版）
   - **头部与五官（10 张：`04`~`13`）** → 上传我刚帮你无损裁好的高清特写 [assets/models/winter_coat/head_crop.png](../assets/models/winter_coat/head_crop.png)（1:1 正方形）
     > 这样做的好处：眼睛、睫毛、眉毛、小虎牙和蝴蝶结在 1:1 头部特写里像素面积翻倍，Gemini 拆出来无比锐利，而且我们的脚本会自动按 `assets/models/winter_coat/head_crop_meta.json` 精确拼回 2K 全身原位！
3. **左右对称部件合并出图，帮你省一半时间**
   眼白、瞳孔、眼眶睫毛、眉毛、猫耳这 5 组左右对称零件，**每组只需生成 1 张图**（同时包含左右两边），我们的 Python 脚本会自动按中轴线把它们精准拆成 `_L`（画面左）和 `_R`（画面右）两张独立素材。
4. **先试水 2 张再批量出！**
   建议先只做 **`01_tail.png`** 和 **`04_head_base.png`** 这 2 张，放进 `assets/models/winter_coat/raw_layers/` 后让我看一眼确认效果没问题，再一口气把剩下 11 张生成完。

> **命名与左右约定（全项目统一）**
> - 全部保存为 `.png`（如果 Gemini 下载下来是 `.webp` 或 `.jpg`，直接改放进文件夹也没关系，但建议优先选 PNG 原图下载，文件名严格按下面表格命名）。
> - `L` = **画面左侧**（暖金瞳 / 星星耳夹耳 / 白挑染侧），`R` = **画面右侧**（冰蓝瞳 / 泪痣 / 珍珠蝴蝶结侧）。

---

## 二、Part A：全身大件（上传 `assets/models/winter_coat/base.png`）

### 1. `01_tail.png` — 独立铃铛猫尾
* **上传图片**：`assets/models/winter_coat/base.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/01_tail.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached anime character illustration as an exact pixel-aligned reference, isolate ONLY the fluffy misty-blue cat tail with its white curled tip and the dark-navy cord + tiny silver cat bell wrapped near the lower curve.
- Keep the exact same 2:3 vertical canvas, scale, position, art style, soft velvety-matte fur texture, and shading as the reference.
- Remove the entire character (head, hair, coat, skirt, legs, socks, shoes) completely and replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows, gradients, or reflections on the green background.
- Naturally inpaint and extend the hidden upper root of the tail (about 8% longer upward behind where the skirt/thigh used to be) in the same smooth misty-blue fur so it will not show a cut gap when swinging.
- Keep the dark-navy wrap and silver bell neat and clean (remove the two tiny loose bow-ear loops on top of the bell cord if present, keeping a simple clean tie).
```
* **3 秒自检**：背景是纯绿 `#00FF00`；尾巴位置/弧度和原图基本一致；尾根向上略微补全自然；没有残留腿部或裙边。

---

### 2. `02_hair_back.png` — 完整后发
* **上传图片**：`assets/models/winter_coat/base.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/02_hair_back.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached anime character illustration as an exact pixel-aligned reference, isolate ONLY the long back hair behind the character's head, neck, shoulders, and arms (all the long misty periwinkle-blue loose straight hair flowing behind her body).
- Keep the exact same 2:3 vertical canvas, scale, position, art style, and delicate watercolor-anime strand shading as the reference.
- Completely remove the face, front bangs, cheek locks (including the front white-dyed lock), cat ears, navy pearl hair bow, entire body, coat, sweater, skirt, legs, shoes, and cat tail.
- Naturally inpaint the occluded inner area of the back hair behind the head, neck, and upper back so it forms a complete, continuous curtain of long misty-blue back hair with no blank holes.
- Replace everything outside the back hair with a flat, solid, uniform chroma-key bright green background (#00FF00), with no shadows or gradients.
```
* **3 秒自检**：中间原本被身体挡住的地方已经自然补全成连贯后发；没有把头顶猫耳、蝴蝶结或前面那缕白挑染留下来。

---

### 3. `03_body.png` — 完整身体与服装（无头无发无尾）
* **上传图片**：`assets/models/winter_coat/base.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/03_body.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached anime character illustration as an exact pixel-aligned reference, isolate ONLY the character's body and outfit from the turtleneck collar down to the shoes (cream diamond-knit turtleneck sweater, silver star necklace, slate-blue-grey wool coat with white fur collar and cuffs, asymmetrical duffle toggles, astrolabe pocket-watch brooch, deep-navy pleated skirt with belt and silver star waist chain, white lace hem, arms and hands, thighs with right-thigh navy lace leg strap, misty-blue gradient socks, and dark-navy platform Mary Jane shoes).
- Keep the exact same 2:3 vertical canvas, scale, position, exact outfit details, and lighting as the reference.
- Completely remove the head, neck skin above the sweater turtleneck, all front and back hair (including the white-dyed hair lock hanging over the left chest/fur collar), cat ears, hair bow, and the cat tail behind the legs.
- Cleanly inpaint the white fur collar, cream knit sweater, and coat areas where the front hair strands used to overlap, so the collar and sweater look 100% complete and unobstructed.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or green reflections on the white fur or white lace.
```
* **3 秒自检**：胸前左边的白色挑染头发彻底抹干净且下面的毛领/毛衣补全完美；双腿后面露出的蓝尾巴也已经擦干净；牛角扣、星盘怀表、银星腰链、腿环细节和原图一致。

---

## 三、Part B：高清头部特写部件（全部上传 `assets/models/winter_coat/head_crop.png`）

> 下面 10 组**全部上传 1:1 正方形特写图 [assets/models/winter_coat/head_crop.png](../assets/models/winter_coat/head_crop.png)**，不要传全身图！

### 4. `04_head_base.png` — 纯净无五官脸底 + 脖子
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/04_head_base.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the bare head shape, face skin, and neck (a clean faceless anime head base for Live2D rigging).
- Keep the exact same 1:1 square canvas, scale, head contour, chin shape, soft fair anime skin shading, subtle pink cheek blush, tiny nose dot, and the tiny beauty mark under the viewer's right eye.
- Completely remove ALL hair (bangs, side locks, back hair), BOTH cat ears, the hair bow, BOTH eyebrows, BOTH eyes and eyelashes, the mouth, and ALL clothing/sweater/coat below the neck.
- Cleanly and smoothly inpaint the bare forehead, temples, eye sockets, and mouth area with matching soft anime skin tone so the face is completely blank and smooth (except keeping the tiny nose dot, subtle cheek blush, and tiny beauty mark).
- Gently extend the bottom of the neck downward by about 20 pixels so it tucks cleanly behind the turtleneck collar when the head tilts.
- Replace everything outside the head and neck with a flat, solid, uniform chroma-key bright green background (#00FF00).
```
* **3 秒自检**：是一颗光滑可爱的无眼无眉无嘴无发蛋壳头+脖子，轮廓和原图脸型完全贴合，右眼下泪痣保留得很好。

---

### 5. `05_eye_whites.png` — 左右眼白（脚本自动拆左右）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/05_eye_whites.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the two sclera shapes (the white part of both eyes, including the soft pale cool shadow near the top of the sclera).
- Keep the exact same 1:1 square canvas, exact positions, and exact eye-opening shapes of BOTH the left and right eyes.
- Completely remove the amber-gold and ice-blue irises/pupils, all eyelashes and eyelids, eyebrows, face skin, hair, ears, bow, and clothes. Fill the inside of both eye shapes purely with clean anime sclera white (with subtle top shading).
- Replace everything outside the two eye-white shapes with a flat, solid, uniform chroma-key bright green background (#00FF00).
```
* **3 秒自检**：纯绿背景上只剩左右两片干干净净的眼白形状，位置精准，没有睫毛和彩瞳残留。

---

### 6. `06_irises.png` — 左右异色宝石瞳孔（脚本自动拆左右）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/06_irises.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the two jewel-like heterochromatic irises/pupils (viewer's left: warm amber-gold jewel iris; viewer's right: crystalline ice-cyan blue jewel iris), preserving every highlight sparkle, dark rim, and inner jewel gradient.
- Keep the exact same 1:1 square canvas, scale, and exact positions of both irises.
- Slightly complete the very top curved edge of each iris (the tiny sliver hidden by the upper lash) into a clean complete oval/circle so it will not clip when the character looks downward.
- Completely remove the white sclera, all eyelashes, eyelids, face skin, hair, ears, bow, and clothes.
- Replace everything outside the two irises with a flat, solid, uniform chroma-key bright green background (#00FF00).
```
* **3 秒自检**：纯绿背景上只飘着一左一右两颗晶莹剔透的暖金 × 冰蓝宝石瞳，里面高光清晰，没有白眼白粘边。

---

### 7. `07_eyelids.png` — 左右眼眶与睫毛（睁眼状态，脚本自动拆左右）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/07_eyelids.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the upper eyelashes, upper eyelid fold creases, outer corner lashes, and delicate lower lash lines of BOTH eyes.
- Keep the exact same 1:1 square canvas, exact positions, dark brown-slate lash color, and fine anime line art.
- IMPORTANT: The inside of both eyes (where the white sclera and colored irises were) MUST be completely hollow/empty filled with pure bright green (#00FF00) so the sclera and irises can layer behind the eyelashes.
- Completely remove the irises, sclera, eyebrows, face skin, beauty mark, hair, ears, bow, and clothes.
- Replace everything except the eyelashes and eyelid lines with a flat, solid, uniform chroma-key bright green background (#00FF00).
```
* **3 秒自检**：像两副漂浮在绿幕上的精致假睫毛和双眼皮细线，眼眶中间必须是纯绿色镂空的！

---

### 7b. `07b_eyelids_closed.png` *(可选，强烈推荐！眨眼和单眼 Wink 颜值翻倍)*
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/07b_eyelids_closed.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, draw ONLY the closed-eye eyelash lines for BOTH eyes at the exact same eye positions (gentle, soft downward-curved serene anime closed eyelashes matching the exact lash thickness, dark brown-slate color, and delicate anime art style of the reference).
- Keep the exact same 1:1 square canvas and exact left/right eye alignment.
- Completely remove everything else (no skin, no eyebrows, no hair, no open eyes, no clothes).
- Put ONLY the two gentle closed-eye eyelash curves on a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 8. `08_brows.png` — 左右眉毛（脚本自动拆左右）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/08_brows.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the two delicate misty periwinkle-blue eyebrows (reconstructing any tiny section slightly overlapped by thin bangs into clean, smooth, complete thin eyebrows).
- Keep the exact same 1:1 square canvas, exact positions, gentle expression, and soft misty-blue color as the reference.
- Completely remove all hair, bangs, eyes, eyelashes, skin, ears, bow, and clothes.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 9. `09_mouth_closed.png` — 平静闭嘴
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/09_mouth_closed.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the small calm closed mouth line and its tiny subtle soft-pink lip shading right at the mouth.
- Keep the exact same 1:1 square canvas and exact mouth position/size as the reference.
- Completely remove all face skin, nose, eyes, hair, ears, bow, and clothes.
- Replace everything else with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 10. `10_mouth_open_fang.png` — 张嘴露可爱小虎牙口腔
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/10_mouth_open_fang.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, create ONLY a cute open smiling anime mouth at the exact same mouth position as the reference, featuring a small delicate cute anime fang (yaeba) peeking on the upper row, clean soft warm-pink inner mouth interior, subtle light-pink tongue, and crisp delicate anime line art matching the exact soft pastel anime style of the reference.
- Keep the exact same 1:1 square canvas and exact mouth anchor position; size the open mouth naturally and daintily for this petite cool-cute anime girl (not overly huge).
- Completely remove all face skin, nose, eyes, hair, ears, bow, and clothes.
- Put ONLY the isolated open-mouth-with-small-fang drawing on a flat, solid, uniform chroma-key bright green background (#00FF00).
```
* **3 秒自检**：位置和原闭嘴对齐、大小小巧精致不违和、能清楚看到一颗可爱小虎牙！

---

### 11. `11_ears.png` — 左右独立猫耳（脚本自动拆左右）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/11_ears.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the two fluffy velvety-matte misty-blue cat ears (including the soft pink inner ear, fluffy white inner ear tufts, and the silver ring + hanging tiny star ear-cuff on the viewer's left ear).
- Keep the exact same 1:1 square canvas, exact ear positions, size, soft fur texture, and art style as the reference.
- On the viewer's right ear, cleanly inpaint the small lower inner corner where the dark-navy hair bow slightly overlaps so the right ear looks complete.
- Gently extend the bottom base of both cat ears downward by about 15–20 pixels with matching misty-blue fur so they tuck smoothly into the hair without showing a gap when twitching or flattening.
- Completely remove the hair, head, face, hair bow, and clothes.
- Replace everything outside the two cat ears (and the left ear's silver star charm) with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

### 12. `12_hair_front.png` — 前刘海 + 两侧贴脸长发（含雪白漂染缕）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/12_hair_front.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the front hair layer: the top scalp crown, the airy straight bangs across the forehead, the face-framing side cheek locks on both sides, AND the entire single front-left hair lock dyed snow-white from chin level down to its curled chest-height tip.
- Keep the exact same 1:1 square canvas, exact strand positions, luminous periwinkle-tinted misty-blue hair highlights, and exact snow-white dyed tip as the reference.
- Completely remove the face, eyes, eyebrows, mouth, neck, both cat ears, the deep-navy pearl hair bow, the long back hair flowing behind the shoulders/arms, and the entire sweater/coat/collar/brooch.
- Where the deep-navy hair bow overlapped the right temple hair, cleanly inpaint the misty-blue front hair strands behind it so there is no blank notch when the bow bounces.
- Replace everything outside the front bangs and front face-framing locks with a flat, solid, uniform chroma-key bright green background (#00FF00), keeping thin wispy bang tips crisp with no green tint.
```
* **3 秒自检**：前刘海 + 左侧完整白色漂染缕都在；背景、脸部、双耳、蝴蝶结和衣服全都干净地变成了纯绿；蝴蝶结原来压住的右额发丝已补齐。

---

### 13. `13_hair_bow.png` — 右侧深蓝丝绒蝴蝶结 + 虹彩珍珠球
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/13_hair_bow.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, isolate ONLY the hair accessory on the viewer's right side: the 3/4 outward-angled deep-navy velvet bow, its hanging ribbon tails, the ornate silver filigree frame, and the large glowing iridescent rainbow mother-of-pearl orb at its center.
- Keep the exact same 1:1 square canvas, exact position, angle, velvet shading, silver filigree, and rainbow pearl luster as the reference.
- Completely remove the cat ear, all hair, face, head, and clothes.
- Replace everything outside the bow and pearl orb with a flat, solid, uniform chroma-key bright green background (#00FF00).
```

---

## 四、完成后的清单核对（放进 `assets/models/winter_coat/raw_layers/`）

```text
assets/models/winter_coat/raw_layers/
├── 01_tail.png
├── 02_hair_back.png
├── 03_body.png
├── 04_head_base.png
├── 05_eye_whites.png
├── 06_irises.png
├── 07_eyelids.png
├── 07b_eyelids_closed.png   (可选，强推)
├── 08_brows.png
├── 09_mouth_closed.png
├── 10_mouth_open_fang.png
├── 11_ears.png
├── 12_hair_front.png
└── 13_hair_bow.png
```

> 搞定前 2 张试水图后随时告诉我，我先帮你验图，同时 Codex 那边做好工具后我们就可以一键批量处理成透明素材包！

---

## 五、表情进阶补强包（强烈推荐！补这 3 张表情直接活过来！）

> **为什么要补这 3 张？**
> 基础版只有「冷萌一字闭嘴」直接跳「大张口虎牙」，眼睛只有「睁眼」和「下弯睡觉闭眼」，中间缺少过渡表情。下面 3 张全部继续上传 **1:1 高清头部特写 [assets/models/winter_coat/head_crop.png](../assets/models/winter_coat/head_crop.png)**，各自新建一个 Gemini Pro 对话生成，保存到 `assets/models/winter_coat/raw_layers/` 即可！

### 14. `07c_eyelids_happy.png` — 开心弯弯笑眼睫毛（`⌒ ⌒`，用于虎牙轻笑 & 俏皮 Wink！）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/07c_eyelids_happy.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, draw ONLY two cheerful, happy upward-curved smiling closed eyelash arcs (gentle happy anime squinting smile eyes shaped like soft arches ⌒ ⌒) at the exact same left and right eye positions as the reference.
- Keep the exact same 1:1 square canvas, exact eye center alignment, delicate dark brown-slate eyelash thickness, wispy outer lash tips, and soft pastel anime art style as the reference.
- Completely remove everything else (no face skin, no open eye whites, no irises, no eyebrows, no hair, no ears, no bow, no clothes).
- Put ONLY the two isolated happy upward-curved eyelash arcs on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
* **3 秒自检**：纯绿背景上只剩左右两道温柔上弯的笑眼睫毛（`⌒ ⌒`），不是下弯睡觉眼，位置和原眼眶齐平！

---

### 15. `09b_mouth_smile.png` — 温柔浅笑闭嘴（衔接冷萌一字嘴与大笑虎牙！）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/09b_mouth_smile.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, draw ONLY a dainty, gentle closed smiling anime mouth (soft slightly upturned cute cat-like serene smile line with tiny subtle warm-pink lower lip shading) at the exact same mouth position as the reference.
- Keep the exact same 1:1 square canvas, exact mouth anchor position, delicate thin anime line weight, and small petite mouth width matching this cool-cute anime girl (do not draw it overly wide).
- Completely remove all face skin, nose, eyes, eyebrows, hair, ears, bow, and clothes.
- Put ONLY the isolated gentle closed smiling mouth on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
* **3 秒自检**：小巧温柔的浅笑嘴角（不是咧嘴大笑），大小与原嘴型和谐，背景纯绿无杂色。

---

### 16. `10b_mouth_small_o.png` — 说话微张小口型（让张嘴说话过渡丝滑、可微露半颗小虎牙！）
* **上传图片**：`assets/models/winter_coat/head_crop.png`
* **保存路径**：`assets/models/winter_coat/raw_layers/10b_mouth_small_o.png`
* **复制给 Gemini Pro 的提示词**：
```text
Using the attached 1:1 anime head close-up as an exact pixel-aligned reference, draw ONLY a small, cute, slightly open anime speaking mouth (a dainty soft oval/teardrop "o" or "a" half-open mouth, roughly half the size of a big laugh, with delicate soft-pink inner mouth shading and a tiny hint of upper teeth / miniature cute fang) at the exact same mouth position as the reference.
- Keep the exact same 1:1 square canvas, exact mouth anchor position, petite dainty scale matching this cool-cute anime girl, and soft pastel anime line art.
- Completely remove all face skin, nose, eyes, eyebrows, hair, ears, bow, and clothes.
- Put ONLY the isolated small half-open mouth on a flat, solid, uniform chroma-key bright green background (#00FF00), with zero shadows or gradients.
```
* **3 秒自检**：比之前的 `10_mouth_open_fang` 小巧一半左右，柔和精致的半张小嘴，正好衔接闭嘴与开心大笑之间！

