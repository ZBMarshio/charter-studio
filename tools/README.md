# 绿幕图层处理工具

在 Windows 上使用 Python 3.13。从项目根目录运行以下命令。只有安装依赖时需要访问包源，处理和自测均可离线完成。

```powershell
python -m pip install -r tools/requirements.txt
python tools/test_process_layers.py
```

自测使用仓库中的官方底图、头图、裁剪元数据和 Schema。它会在系统临时目录生成测试输入、运行真实 CLI、检查图层和报告，结束时清理测试文件。

## 处理图层

将绿幕原图放到 `assets/models/winter_coat/raw_layers/`，可以先只放 `01_tail.png` 和 `04_head_base.png`。保持原画布留白，避免把素材裁剪到前景边界。脚本会将非标准尺寸的输入用 Lanczos4 缩放到对应的完整画布。

```powershell
python tools/process_layers.py
python tools/process_layers.py --layer 01_tail
python tools/process_layers.py --no-align --output "$env:TEMP\charter-no-align"
```

| 参数 | 默认值 | 用途 |
| --- | --- | --- |
| `--base` | `assets/models/winter_coat/base.png` | 2048×3072 全身参考图 |
| `--head-meta` | `assets/models/winter_coat/head_crop_meta.json` | 头图位置和尺寸。配套参考图为 `assets/models/winter_coat/head_crop.png` |
| `--input` | `assets/models/winter_coat/raw_layers` | 原始图层目录 |
| `--output` | `assets/models/winter_coat/layers` | 图层、Rig、质检图与报告的输出目录 |
| `--layer` | 全部 | 指定一个原始文件名，省略扩展名。只重算该文件负责的图层 |
| `--no-align` | 关闭 | 所有偏移归零，头图仍贴回元数据给定的坐标 |
| `--spill-strength` | `1.0` | 0 关闭去绿边，0 到 1 调节强度，大于 1 进一步压制残留绿色。软 Alpha 始终生效 |
| `--overrides` | 输出目录下的 `pivot_overrides.json` | 可选的手动支点文件 |

全量运行会按本次输入重建配置和报告。缺失或透明的图层不写入配置，旧 PNG 不主动删除。即使输入目录为空也会生成空配置。增量运行会读取同一输出目录的旧配置，保留其他仍有 PNG 的图层，更新质检图和报告。更换底图、裁剪坐标或原始文件组合后，建议先全量运行一次。

## 输入与输出对照

支持 PNG、WebP、JPG 和 JPEG，按文件名前缀匹配。完整名称优先，同名时按上述格式顺序选择。前三行使用全身坐标，其他行使用头部坐标。下表省略扩展名，所有输出图层均为 2048×3072 的 RGBA PNG。

| 原始图层 | 输出文件 |
| --- | --- |
| `01_tail` | `01_tail` |
| `02_hair_back` | `02_hair_back` |
| `03_body` | `03_body` |
| `04_head_base` | `04_head_base` |
| `05_eye_whites` | `05_eye_white_L`、`06_eye_white_R` |
| `06_irises` | `07_iris_L`、`08_iris_R` |
| `07_eyelids` | `09_eyelid_L`、`10_eyelid_R` |
| `07b_eyelids_closed` | `09b_eyelid_closed_L`、`10b_eyelid_closed_R` |
| `08_brows` | `11_brow_L`、`12_brow_R` |
| `09_mouth_closed` | `13_mouth_closed` |
| `10_mouth_open_fang` | `14_mouth_open_fang` |
| `11_ears` | `15_ear_L`、`16_ear_R` |
| `12_hair_front` | `17_hair_front` |
| `13_hair_bow` | `18_hair_bow` |

左右按观众视角命名。连通域的质心在头图中线左边时分给 `_L`，其余分给 `_R`。跨过中线的睫毛会保留完整。若左右本身连在一起，可以单独提供手动拆分的图层，仍使用完整头部画布。支持 `06_iris_L.png`、`11_ear_R.png`、原始合图名加侧别以及表中的单侧输出名。手动图优先，另一侧可从合图提取。

## 验收与调试

- `rig_config.json` 遵循 `shared/rig_config.schema.json`。图层按 `zIndex` 升序排列，`bbox` 和 `pivot` 使用全身画布像素坐标。
- `_qa_composite.png` 从左到右依次为原图、白底合成、像素差异热力图。合成时隐藏闭眼和张口层，存在相应眼白时用它裁剪虹膜。热力图越亮差异越大，缺图时大片高亮属于预期现象。
- `_qa_report.json` 的 `processed` 是本次处理的图层 ID，`missing` 是当前配置中缺失的 ID。`layers` 记录源尺寸、输出尺寸、对齐、非透明像素数、包围盒及告警。终端也会列出结果和警告。

抠图从四角估计屏幕色，用绿色主导度、色相和饱和度得到软 Alpha。半透明边缘会参考邻近的实色前景还原颜色。小于 16 像素的孤立连通域会被清理，眉毛和嘴部阈值为 6 像素。

对齐在尺寸归一化后进行。脚本收缩前景核心 2 像素，用带掩码的归一化互相关估计整数平移，`scale` 固定为 1.0。每轴最多修正 48 像素。置信度低于 0.60、纹理不足、匹配歧义或偏移越界时会警告并回退到零偏移。闭眼继承同侧睁眼眼睑的偏移，张口继承闭口的偏移，缺少对应层时使用零偏移。

## 手动支点

在 `assets/models/winter_coat/layers/pivot_overrides.json` 中按图层 ID 保存主画布坐标。只需列出要调整的层。脚本读取并保留这个文件。

```json
{
  "tail": { "x": 1230.5, "y": 1850 },
  "ear_L": { "x": 810, "y": 430 }
}
```

重跑 `python tools/process_layers.py --layer 01_tail` 后，可在 `rig_config.json` 的 `tail.pivot` 核对结果。
