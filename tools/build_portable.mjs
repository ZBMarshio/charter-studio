import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT, 'web');
const WEB_DIST_DIR = path.join(WEB_DIR, 'dist');
const DESKTOP_DIR = path.join(ROOT, 'desktop');
const ELECTRON_DIST_DIR = path.join(DESKTOP_DIR, 'node_modules', 'electron', 'dist');
const ASSETS_DIR = path.join(ROOT, 'assets');
const RELEASE_DIR = path.join(ROOT, 'release');

const APP_NAME = 'Charter Studio';
const OUT_FOLDER_NAME = 'Charter-Studio-win-x64';
const OUT_DIR = path.join(RELEASE_DIR, OUT_FOLDER_NAME);
const OUT_ZIP = path.join(RELEASE_DIR, `${OUT_FOLDER_NAME}.zip`);
const KEEP_LOCALES = new Set(['zh-CN.pak', 'zh-TW.pak', 'en-US.pak']);

const SKIP_WEB_BUILD = process.argv.includes('--skip-web-build');
const SKIP_ZIP = process.argv.includes('--skip-zip');

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dirSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

function copyDirFiltered(src, dst, filterFn = () => true) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (!filterFn(srcPath, entry)) continue;
    if (entry.isDirectory()) {
      copyDirFiltered(srcPath, dstPath, filterFn);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function verifyPackagedAssets(packagedAssetsDir) {
  const manifestPath = path.join(packagedAssetsDir, 'avatar_manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Missing packaged avatar_manifest.json');
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const missing = [];

  const checkAssetUrl = (urlPath, label) => {
    if (!urlPath || typeof urlPath !== 'string') return;
    const rel = urlPath.startsWith('/assets/') ? urlPath.slice('/assets/'.length) : urlPath.replace(/^\/+/, '');
    const full = path.join(packagedAssetsDir, ...rel.split('/'));
    if (!fs.existsSync(full)) missing.push(`${label}: ${urlPath}`);
  };

  checkAssetUrl('/assets/charter_studio.png', 'tray icon');
  checkAssetUrl('/assets/charter_studio.ico', 'app icon');

  for (const skin of manifest.skins ?? []) {
    checkAssetUrl(skin.rigUrl, `${skin.id}.rigUrl`);
    if (skin.headPoseUrl) checkAssetUrl(skin.headPoseUrl, `${skin.id}.headPoseUrl`);

    const rigRel = skin.rigUrl.replace(/^\/assets\//, '');
    const rigFull = path.join(packagedAssetsDir, ...rigRel.split('/'));
    if (fs.existsSync(rigFull)) {
      const rig = JSON.parse(fs.readFileSync(rigFull, 'utf8'));
      const baseUrl = String(skin.layerBaseUrl || '').replace(/\/+$/, '');
      for (const layer of rig.layers ?? []) {
        const layerUrl = layer.file.startsWith('/') ? layer.file : `${baseUrl}/${layer.file}`;
        checkAssetUrl(layerUrl, `${skin.id}.layer.${layer.id}`);
      }
    }

    for (const outfit of skin.outfits ?? []) {
      for (const [k, v] of Object.entries(outfit.layerOverrides ?? {})) {
        if (typeof v === 'string') checkAssetUrl(v, `${skin.id}.outfit.${outfit.id}.${k}`);
      }
      for (const extra of outfit.extraLayers ?? []) {
        checkAssetUrl(extra.file, `${skin.id}.outfit.${outfit.id}.extra.${extra.id}`);
      }
    }
    for (const acc of skin.accessories ?? []) {
      for (const extra of acc.extraLayers ?? []) {
        checkAssetUrl(extra.file, `${skin.id}.accessory.${acc.id}.${extra.id}`);
      }
    }
    for (const ov of skin.overlays ?? []) {
      for (const extra of ov.extraLayers ?? []) {
        checkAssetUrl(extra.file, `${skin.id}.overlay.${ov.id}.${extra.id}`);
      }
    }
  }

  if (missing.length > 0) {
    throw new Error(`Packaged assets verification failed:\n${missing.join('\n')}`);
  }
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error('tools/build_portable.mjs is designed for Windows portable builds.');
  }

  const desktopPkg = JSON.parse(fs.readFileSync(path.join(DESKTOP_DIR, 'package.json'), 'utf8'));
  const version = String(desktopPkg.version || '1.0.0');

  if (!SKIP_WEB_BUILD || !fs.existsSync(path.join(WEB_DIST_DIR, 'index.html'))) {
    console.log('[1/7] Building web stage bundle...');
    if (process.platform === 'win32') {
      execFileSync(process.env.comspec || 'cmd.exe', ['/d', '/s', '/c', 'npm', '--prefix', 'web', 'run', 'build'], {
        cwd: ROOT,
        stdio: 'inherit',
      });
    } else {
      execFileSync('npm', ['--prefix', 'web', 'run', 'build'], {
        cwd: ROOT,
        stdio: 'inherit',
      });
    }
  } else {
    console.log('[1/7] Using existing web/dist bundle (--skip-web-build).');
  }

  if (!fs.existsSync(path.join(ELECTRON_DIST_DIR, 'electron.exe'))) {
    throw new Error('Electron runtime not found. Run `npm --prefix desktop install` first.');
  }

  console.log('[2/7] Preparing release folder...');
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  if (!SKIP_ZIP && fs.existsSync(OUT_ZIP)) fs.rmSync(OUT_ZIP, { force: true });

  console.log('[3/7] Copying Electron runtime (pruning unused locales & default_app.asar)...');
  const localesDir = path.join(ELECTRON_DIST_DIR, 'locales');
  const defaultAppAsar = path.join(ELECTRON_DIST_DIR, 'resources', 'default_app.asar');
  copyDirFiltered(ELECTRON_DIST_DIR, OUT_DIR, (srcPath, entry) => {
    if (srcPath === defaultAppAsar) return false;
    if (path.dirname(srcPath) === localesDir && entry.isFile()) {
      return KEEP_LOCALES.has(entry.name);
    }
    return true;
  });

  const oldExe = path.join(OUT_DIR, 'electron.exe');
  const newExe = path.join(OUT_DIR, `${APP_NAME}.exe`);
  fs.renameSync(oldExe, newExe);

  console.log('[4/7] Patching executable icon and Windows metadata...');
  const requireFromDesktop = createRequire(path.join(DESKTOP_DIR, 'package.json'));
  const { rcedit } = requireFromDesktop('rcedit');
  await rcedit(newExe, {
    icon: path.join(ASSETS_DIR, 'charter_studio.ico'),
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: APP_NAME,
      FileDescription: APP_NAME,
      CompanyName: APP_NAME,
      OriginalFilename: `${APP_NAME}.exe`,
      InternalName: APP_NAME,
    },
  });

  console.log('[5/7] Bundling app shell, web-dist, and trimmed runtime assets...');
  const resDir = path.join(OUT_DIR, 'resources');
  const appDir = path.join(resDir, 'app');
  fs.mkdirSync(appDir, { recursive: true });
  fs.copyFileSync(path.join(DESKTOP_DIR, 'main.cjs'), path.join(appDir, 'main.cjs'));
  fs.copyFileSync(path.join(DESKTOP_DIR, 'preload.cjs'), path.join(appDir, 'preload.cjs'));
  fs.writeFileSync(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: 'charter-studio',
        productName: APP_NAME,
        version,
        private: true,
        main: 'main.cjs',
      },
      null,
      2
    ) + '\n',
    'utf8'
  );

  copyDirFiltered(WEB_DIST_DIR, path.join(resDir, 'web-dist'));

  const dstAssets = path.join(resDir, 'assets');
  fs.mkdirSync(dstAssets, { recursive: true });
  for (const rootFile of ['avatar_manifest.json', 'charter_studio.png', 'charter_studio.ico']) {
    const src = path.join(ASSETS_DIR, rootFile);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dstAssets, rootFile));
  }

  const modelsSrc = path.join(ASSETS_DIR, 'models');
  const modelsDst = path.join(dstAssets, 'models');
  for (const modelEntry of fs.readdirSync(modelsSrc, { withFileTypes: true })) {
    if (!modelEntry.isDirectory()) continue;
    const layersSrc = path.join(modelsSrc, modelEntry.name, 'layers');
    if (!fs.existsSync(layersSrc)) continue;
    const layersDst = path.join(modelsDst, modelEntry.name, 'layers');
    copyDirFiltered(layersSrc, layersDst, (_srcPath, entry) => {
      if (entry.name.startsWith('_qa_')) return false;
      return true;
    });
  }

  verifyPackagedAssets(dstAssets);

  // Copy license notices & add a friendly portable quickstart note
  for (const docFile of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    const src = path.join(ROOT, docFile);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT_DIR, docFile));
  }

  const quickstart = [
    'Charter Studio 绿色免安装版 · 使用说明',
    '========================================',
    '',
    '1. 启动方式',
    '   直接双击文件夹内的 "Charter Studio.exe" 即可运行，无需安装 Node.js、Python 或任何依赖。',
    '   （全部面捕模型与贴图已内置，可完全离线使用。）',
    '',
    '2. 常用操作',
    '   - 左键按住角色拖动：自由移动挂件位置',
    '   - 右键点击角色（或右下角系统托盘图标）：',
    '       * 切换驱动模式：摄像头面捕 / 鼠标跟随 / 手动滑块',
    '       * 形态与装扮：切换皮肤、一键开关「圣诞帽」「圣诞红白细丝带」等配饰',
    '       * 展示比例与尺寸：特写 / 半身 / 全身、小 / 中 / 大号',
    '       * 猫尾动态、快捷表情与置顶开关',
    '   - 快捷键：',
    '       * 1–=：切换 12 套快捷表情预设',
    '       * H：展开 / 收起侧边控制台',
    '       * C：摄像头面捕回正基准面（戴眼镜用户推荐先按一次）',
    '       * R：复位姿态',
    '',
    '3. 游戏画面置顶小贴士',
    '   - 请将游戏显示模式设为「无边框窗口 / 窗口化全屏」（独占全屏下 Windows 不允许任何桌面挂件叠加）。',
    '   - 若遇到管理员权限启动的游戏（如带内核反作弊的游戏），可在挂件右键菜单或托盘点',
    '     「以管理员身份重启（适配高权限窗口）」即可正常置顶。',
    '',
  ].join('\r\n');
  fs.writeFileSync(path.join(OUT_DIR, '使用说明.txt'), quickstart, 'utf8');

  const folderBytes = dirSizeBytes(OUT_DIR);
  console.log(`[6/7] Portable folder ready: ${OUT_DIR} (${formatMB(folderBytes)})`);

  if (!SKIP_ZIP) {
    console.log('[7/7] Creating shareable ZIP archive...');
    execFileSync('tar.exe', ['-a', '-cf', OUT_ZIP, '-C', RELEASE_DIR, OUT_FOLDER_NAME], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    const zipBytes = fs.statSync(OUT_ZIP).size;
    console.log(`ZIP ready: ${OUT_ZIP} (${formatMB(zipBytes)})`);
  } else {
    console.log('[7/7] Skipped ZIP creation (--skip-zip).');
  }
}

main().catch((err) => {
  console.error('[build_portable] FAILED:', err);
  process.exit(1);
});
