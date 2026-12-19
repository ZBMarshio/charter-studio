# 角色美术资产

每套独立立绘都放在 [models](models/) 下。

| 形态 | 底图 | 设定集 | 拆层指南 |
| --- | --- | --- | --- |
| 冬日毛领制服（初版） | [正面](models/winter_coat/base.png) | [三视图](models/winter_coat/sheets/turnaround.png) | [冬装](../docs/LAYERING_GUIDE_2K.md) |
| 奶油白针织常服 | [正面](models/casual_knit/base.png) | [三视图](models/casual_knit/sheets/turnaround.png) | [针织](../docs/LAYERING_GUIDE_CASUAL_KNIT.md) |
| Q 版 | [正面](models/chibi/base.png) | 暂无 | [Q 版](../docs/LAYERING_GUIDE_CHIBI.md) |

- 画脸或拆五官时用同目录的 `head_crop.png`，裁切位置保存在 `head_crop_meta.json`。
- `raw_layers/` 放原始分层，Git 会忽略它。迁移电脑时请单独备份。
- `layers/` 放透明图层和 `rig_config.json`。处理脚本无参数时仍指向冬装，处理其他形态请按[工具说明](../tools/README.md)指定输入与输出。
- `sheets/` 按需保存成图、拼版素材、配置及转头参考。制作步骤见[工作流](../docs/OUTFIT_AND_SHEET_WORKFLOW.md)。

## 新增造型

独立底图和骨架放到新的同级目录，在[角色清单](avatar_manifest.json)的 `skins` 数组登记。复用骨架、仅替换部分图层时使用该形态的 `outfits`。设定集在 `character.sheets` 登记。

冬装沿用内部 ID `default` 以兼容已有存档。启动形态由 `defaultSkinId` 指定。修改清单后在项目根目录运行 `python tools/test_assets.py` 检查路径。
