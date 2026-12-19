/**
 * Headless Electron 4K Canvas compositor for Charter Studio character reference sheets.
 * Invoked by tools/compose_sheet.mjs <config.json>.
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const configArg = process.argv.slice(1).find((a) => a.endsWith('.json'));

if (!configArg) {
  console.error('[compose_sheet_electron] Missing config.json argument.');
  app.exit(1);
}

const configPath = path.resolve(configArg);
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

function resolveAsset(relOrAbs) {
  if (!relOrAbs) return null;
  return path.isAbsolute(relOrAbs) ? relOrAbs : path.resolve(ROOT_DIR, relOrAbs);
}

function fileToDataUrl(filePath) {
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

const payload = {
  width: config.width || 3840,
  height: config.height || 2560,
  title: config.title || 'CHARTER — CHARACTER DESIGN',
  titleCn: config.titleCn || '',
  subtitle: config.subtitle || 'FRONT / SIDE / BACK  ·  CHARACTER REFERENCE SHEET',
  notes: config.notes || [],
  palette: config.palette || [],
  expressionsLabels: config.expressionsLabels || [],
  detailsLabels: config.detailsLabels || [],
  images: {
    front: fileToDataUrl(resolveAsset(config.inputs.front)),
    side: fileToDataUrl(resolveAsset(config.inputs.side)),
    back: fileToDataUrl(resolveAsset(config.inputs.back)),
    expressions: fileToDataUrl(resolveAsset(config.inputs.expressions)),
    details: fileToDataUrl(resolveAsset(config.inputs.details)),
  },
};

const outputPath = resolveAsset(config.output);

const RENDER_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:#FAFBFD;">
<canvas id="c"></canvas>
<script>
const { ipcRenderer } = require('electron');

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function measureNonWhiteBBox(img, threshold = 246) {
  const oc = document.createElement('canvas');
  oc.width = img.width;
  oc.height = img.height;
  const ctx = oc.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  const w = img.width, h = img.height;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  const step = 2;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      if (data[i + 3] > 20 && (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return { x: 0, y: 0, w, h };
  const pad = 6;
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const x2 = Math.min(w, maxX + pad);
  const y2 = Math.min(h, maxY + pad);
  return { x, y, w: x2 - x, h: y2 - y };
}

function find2x2Split(img) {
  const oc = document.createElement('canvas');
  oc.width = img.width;
  oc.height = img.height;
  const ctx = oc.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  const w = img.width, h = img.height;
  const midX = Math.floor(w / 2), midY = Math.floor(h / 2);

  let x0 = midX, x1 = midX;
  const whiteCols = [];
  for (let x = midX - 60; x <= midX + 60; x++) {
    let dark = 0;
    for (let y = 30; y < h - 30; y += 4) {
      const i = (y * w + x) * 4;
      if (data[i] < 244 || data[i + 1] < 244 || data[i + 2] < 244) dark++;
    }
    if (dark <= 1) whiteCols.push(x);
  }
  if (whiteCols.length > 0) {
    x0 = whiteCols[0];
    x1 = whiteCols[whiteCols.length - 1] + 1;
  }

  let y0 = midY, y1 = midY;
  const whiteRows = [];
  for (let y = midY - 60; y <= midY + 60; y++) {
    let dark = 0;
    for (let x = 30; x < w - 30; x += 4) {
      const i = (y * w + x) * 4;
      if (data[i] < 244 || data[i + 1] < 244 || data[i + 2] < 244) dark++;
    }
    if (dark <= 1) whiteRows.push(y);
  }
  if (whiteRows.length > 0) {
    y0 = whiteRows[0];
    y1 = whiteRows[whiteRows.length - 1] + 1;
  }

  // Slight 4px outer trim to remove any faint border line
  const m = 4;
  return [
    { x: m, y: m, w: x0 - m, h: y0 - m },           // Top-Left
    { x: x1, y: m, w: w - x1 - m, h: y0 - m },      // Top-Right
    { x: m, y: y1, w: x0 - m, h: h - y1 - m },      // Bottom-Left
    { x: x1, y: y1, w: w - x1 - m, h: h - y1 - m }, // Bottom-Right
  ];
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFourPointStar(ctx, cx, cy, outerR, innerR, fillStyle, strokeStyle = null) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawDiamond(ctx, cx, cy, rx, ry, fillStyle, strokeStyle) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

function drawCatSilhouette(ctx, cx, cy, scale, fillStyle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = fillStyle;
  // Seated minimalist cat silhouette
  ctx.beginPath();
  ctx.ellipse(0, 14, 17, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-2, -16, 13, 0, Math.PI * 2);
  ctx.fill();
  // Left & right cat ears
  ctx.beginPath();
  ctx.moveTo(-13, -22); ctx.lineTo(-15, -36); ctx.lineTo(-4, -27); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(9, -22); ctx.lineTo(12, -35); ctx.lineTo(0, -27); ctx.closePath(); ctx.fill();
  // Curled J-curve tail
  ctx.strokeStyle = fillStyle;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, 28);
  ctx.bezierCurveTo(36, 30, 44, 10, 34, -2);
  ctx.bezierCurveTo(28, -9, 21, -4, 24, 3);
  ctx.stroke();
  ctx.restore();
}

async function renderSheet(p) {
  const W = p.width;
  const H = p.height;
  const canvas = document.getElementById('c');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const [imgFront, imgSide, imgBack, imgExpr, imgDet] = await Promise.all([
    loadImage(p.images.front),
    loadImage(p.images.side),
    loadImage(p.images.back),
    loadImage(p.images.expressions),
    loadImage(p.images.details),
  ]);

  const INK = '#1C2541';
  const ACCENT = '#6382D6';
  const MUTED = '#5B6B8C';
  const BORDER = '#D7E0F0';
  const BORDER_SOFT = '#E4EAF6';
  const BG = '#F7F9FD';
  const CARD = '#FFFFFF';
  const FONT_CN = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const FONT_SERIF = 'Georgia, "Palatino Linotype", "Times New Roman", serif';
  const FONT_SANS = '"Segoe UI", "Microsoft YaHei", sans-serif';

  // 1. Porcelain Atelier background + subtle outer frame
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, 36, 36, W - 72, H - 72, 24);
  ctx.stroke();

  // Corner star accents
  drawFourPointStar(ctx, 36, 36, 12, 3.5, ACCENT);
  drawFourPointStar(ctx, W - 36, 36, 12, 3.5, ACCENT);
  drawFourPointStar(ctx, 36, H - 36, 12, 3.5, ACCENT);
  drawFourPointStar(ctx, W - 36, H - 36, 12, 3.5, ACCENT);

  // Layout geometry
  const padX = 72;
  const padY = 66;
  const leftW = 2592;
  const colGap = 40;
  const rightX = padX + leftW + colGap;
  const rightW = W - padX - rightX; // 1064

  // 2. TOP HEADER BANNER (over Left Turnaround column)
  drawFourPointStar(ctx, padX + 20, padY + 34, 18, 5, ACCENT);
  ctx.fillStyle = INK;
  ctx.font = '700 54px ' + FONT_SERIF;
  ctx.textBaseline = 'middle';
  ctx.fillText(p.title, padX + 54, padY + 34);
  const titleMetrics = ctx.measureText(p.title);

  if (p.titleCn) {
    const pillX = padX + 76 + titleMetrics.width;
    ctx.font = '600 26px ' + FONT_CN;
    const cnW = ctx.measureText(p.titleCn).width;
    ctx.fillStyle = '#EEF2FB';
    ctx.strokeStyle = '#CED9F0';
    ctx.lineWidth = 2;
    roundRectPath(ctx, pillX, padY + 12, cnW + 38, 44, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3B518A';
    ctx.fillText(p.titleCn, pillX + 19, padY + 35);
    drawFourPointStar(ctx, pillX + cnW + 66, padY + 34, 10, 3, '#8EA5DF');
  }

  ctx.fillStyle = MUTED;
  ctx.font = '600 22px ' + FONT_SANS;
  ctx.fillText(p.subtitle, padX + 54, padY + 84);

  // Hairline header rule
  ctx.strokeStyle = '#C9D5EC';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + 54, padY + 112);
  ctx.lineTo(padX + leftW - 24, padY + 112);
  ctx.stroke();
  drawFourPointStar(ctx, padX + leftW - 14, padY + 112, 8, 2.5, ACCENT);

  // 3. MAIN TURNAROUND CARD (FRONT / SIDE / BACK)
  const turnY = padY + 134;
  const turnH = 1650;
  ctx.fillStyle = CARD;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, padX, turnY, leftW, turnH, 20);
  ctx.fill();
  ctx.stroke();

  // Left vertical star ornament chain inside turnaround card
  const chainX = padX + 44;
  ctx.strokeStyle = '#CFD9EE';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(chainX, turnY + 60);
  ctx.lineTo(chainX, turnY + 520);
  ctx.stroke();
  drawFourPointStar(ctx, chainX, turnY + 72, 16, 4.5, '#FFFFFF', ACCENT);
  drawFourPointStar(ctx, chainX, turnY + 136, 12, 3.5, '#D8E3F8', ACCENT);
  drawFourPointStar(ctx, chainX, turnY + 190, 9, 2.5, ACCENT);
  drawDiamond(ctx, chainX, turnY + 520, 5, 7, ACCENT, null);

  // Measure actual non-white bboxes & align all 3 figures to exact same height & ground baseline
  const views = [
    { img: imgFront, label: 'FRONT', cn: '正面', cx: padX + 520 },
    { img: imgSide,  label: 'SIDE',  cn: '侧面', cx: padX + 1325 },
    { img: imgBack,  label: 'BACK',  cn: '背面', cx: padX + 2110 },
  ];
  const targetFigH = 1440;
  const baselineY = turnY + 1525;

  for (const v of views) {
    const bb = measureNonWhiteBBox(v.img, 247);
    const scale = targetFigH / bb.h;
    const drawW = bb.w * scale;
    const drawH = targetFigH;
    const drawX = Math.round(v.cx - drawW * 0.5);
    const drawY = Math.round(baselineY - drawH);

    // Subtle soft porcelain floor shadow beneath shoes
    const floorGrad = ctx.createRadialGradient(v.cx, baselineY - 4, 16, v.cx, baselineY - 4, Math.min(220, drawW * 0.48));
    floorGrad.addColorStop(0, 'rgba(28, 37, 65, 0.11)');
    floorGrad.addColorStop(1, 'rgba(28, 37, 65, 0)');
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.ellipse(v.cx, baselineY - 4, Math.min(220, drawW * 0.48), 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(v.img, bb.x, bb.y, bb.w, bb.h, drawX, drawY, drawW, drawH);

    // View label + hairline wings
    const labelY = turnY + 1592;
    ctx.fillStyle = INK;
    ctx.font = '700 28px ' + FONT_SERIF;
    ctx.textAlign = 'center';
    ctx.fillText(v.label, v.cx, labelY);
    const lw = ctx.measureText(v.label).width;
    ctx.strokeStyle = '#C9D5EC';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(v.cx - lw * 0.5 - 88, labelY);
    ctx.lineTo(v.cx - lw * 0.5 - 24, labelY);
    ctx.moveTo(v.cx + lw * 0.5 + 24, labelY);
    ctx.lineTo(v.cx + lw * 0.5 + 88, labelY);
    ctx.stroke();
    drawFourPointStar(ctx, v.cx - lw * 0.5 - 14, labelY, 6, 2, ACCENT);
    drawFourPointStar(ctx, v.cx + lw * 0.5 + 14, labelY, 6, 2, ACCENT);
    ctx.textAlign = 'left';
  }

  // 4. BOTTOM-LEFT: EXPRESSIONS CARD (1x4 full uncropped squares)
  const exprY = turnY + turnH + 34;
  const exprH = H - padY - exprY; // 610
  ctx.fillStyle = CARD;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, padX, exprY, leftW, exprH, 20);
  ctx.fill();
  ctx.stroke();

  drawFourPointStar(ctx, padX + 38, exprY + 46, 11, 3.2, ACCENT);
  ctx.fillStyle = INK;
  ctx.font = '700 32px ' + FONT_CN;
  ctx.fillText('表情参考', padX + 60, exprY + 47);
  ctx.fillStyle = ACCENT;
  ctx.font = '600 23px ' + FONT_SERIF;
  ctx.fillText('EXPRESSIONS', padX + 206, exprY + 48);

  const exprQuads = find2x2Split(imgExpr);
  const exprBoxSize = 454;
  const exprGap = 116;
  const exprRowW = exprBoxSize * 4 + exprGap * 3;
  const exprStartX = padX + Math.round((leftW - exprRowW) * 0.5);
  const exprBoxY = exprY + 80;

  for (let i = 0; i < 4; i++) {
    const q = exprQuads[i];
    const bx = exprStartX + i * (exprBoxSize + exprGap);
    ctx.save();
    roundRectPath(ctx, bx, exprBoxY, exprBoxSize, exprBoxSize, 14);
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx, exprBoxY, exprBoxSize, exprBoxSize);
    ctx.drawImage(imgExpr, q.x, q.y, q.w, q.h, bx, exprBoxY, exprBoxSize, exprBoxSize);
    ctx.restore();

    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, bx, exprBoxY, exprBoxSize, exprBoxSize, 14);
    ctx.stroke();

    const lbl = p.expressionsLabels[i] || { cn: '', en: '' };
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = '600 24px ' + FONT_CN;
    ctx.fillText(lbl.cn, bx + exprBoxSize * 0.5, exprBoxY + exprBoxSize + 32);
    if (lbl.en) {
      ctx.fillStyle = MUTED;
      ctx.font = '500 18px ' + FONT_SANS;
      ctx.fillText(lbl.en, bx + exprBoxSize * 0.5, exprBoxY + exprBoxSize + 58);
    }
    ctx.textAlign = 'left';
  }

  // 5. TOP-RIGHT: DETAILS 2x2 CARD (4 full uncropped 1:1 macro crops)
  const detY = padY;
  const detH = 1296;
  ctx.fillStyle = CARD;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, rightX, detY, rightW, detH, 20);
  ctx.fill();
  ctx.stroke();

  drawFourPointStar(ctx, rightX + 38, detY + 48, 12, 3.5, ACCENT);
  ctx.fillStyle = INK;
  ctx.font = '700 34px ' + FONT_CN;
  ctx.fillText('细节展示', rightX + 62, detY + 49);
  ctx.fillStyle = ACCENT;
  ctx.font = '600 24px ' + FONT_SERIF;
  ctx.fillText('DETAILS', rightX + 216, detY + 50);

  ctx.strokeStyle = BORDER_SOFT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rightX + 32, detY + 84);
  ctx.lineTo(rightX + rightW - 32, detY + 84);
  ctx.stroke();

  const detQuads = find2x2Split(imgDet);
  const detBoxSize = 468;
  const detColGap = 40;
  const detRowGap = 92;
  const detStartX = rightX + Math.round((rightW - (detBoxSize * 2 + detColGap)) * 0.5);
  const detStartY = detY + 116;

  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const q = detQuads[i];
    const bx = detStartX + col * (detBoxSize + detColGap);
    const by = detStartY + row * (detBoxSize + detRowGap);

    ctx.save();
    roundRectPath(ctx, bx, by, detBoxSize, detBoxSize, 14);
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(bx, by, detBoxSize, detBoxSize);
    ctx.drawImage(imgDet, q.x, q.y, q.w, q.h, bx, by, detBoxSize, detBoxSize);
    ctx.restore();

    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, bx, by, detBoxSize, detBoxSize, 14);
    ctx.stroke();

    const lbl = p.detailsLabels[i] || { cn: '', en: '' };
    drawFourPointStar(ctx, bx + 12, by + detBoxSize + 28, 7, 2.2, ACCENT);
    ctx.fillStyle = INK;
    ctx.font = '600 23px ' + FONT_CN;
    ctx.fillText(lbl.cn, bx + 28, by + detBoxSize + 29);
    if (lbl.en) {
      ctx.fillStyle = MUTED;
      ctx.font = '500 17px ' + FONT_SANS;
      ctx.fillText(lbl.en, bx + 28, by + detBoxSize + 56);
    }
  }

  // 6. MID-RIGHT: COLOR PALETTE CARD (8 geometric diamonds in 2 rows x 4 cols)
  const palY = detY + detH + 34;
  const palH = 610;
  ctx.fillStyle = CARD;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, rightX, palY, rightW, palH, 20);
  ctx.fill();
  ctx.stroke();

  drawFourPointStar(ctx, rightX + 38, palY + 48, 12, 3.5, ACCENT);
  ctx.fillStyle = INK;
  ctx.font = '700 32px ' + FONT_CN;
  ctx.fillText('配色方案', rightX + 62, palY + 49);
  ctx.fillStyle = ACCENT;
  ctx.font = '600 23px ' + FONT_SERIF;
  ctx.fillText('COLOR PALETTE', rightX + 210, palY + 50);

  ctx.strokeStyle = BORDER_SOFT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rightX + 32, palY + 84);
  ctx.lineTo(rightX + rightW - 32, palY + 84);
  ctx.stroke();

  const swatches = p.palette.slice(0, 8);
  const cols = 4;
  const cellW = (rightW - 72) / cols;
  const rowY = [palY + 196, palY + 432];

  for (let i = 0; i < swatches.length; i++) {
    const sw = swatches[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = rightX + 36 + cellW * (col + 0.5);
    const cy = rowY[row];

    drawDiamond(ctx, cx, cy, 48, 60, sw.hex, '#B5C2DB');
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = '600 22px ' + FONT_CN;
    ctx.fillText(sw.name, cx, cy + 92);
    ctx.fillStyle = MUTED;
    ctx.font = '600 18px "Consolas", "Segoe UI", monospace';
    ctx.fillText(sw.hex.toUpperCase(), cx, cy + 120);
    ctx.textAlign = 'left';
  }

  // 7. BOTTOM-RIGHT: DESIGN NOTES & STUDIO SIGNATURE CARD
  const sigY = palY + palH + 34;
  const sigH = H - padY - sigY; // 454
  ctx.fillStyle = CARD;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, rightX, sigY, rightW, sigH, 20);
  ctx.fill();
  ctx.stroke();

  drawFourPointStar(ctx, rightX + 38, sigY + 46, 11, 3.2, ACCENT);
  ctx.fillStyle = INK;
  ctx.font = '700 30px ' + FONT_CN;
  ctx.fillText('造型锚点', rightX + 60, sigY + 47);
  ctx.fillStyle = ACCENT;
  ctx.font = '600 21px ' + FONT_SERIF;
  ctx.fillText('DESIGN NOTES', rightX + 198, sigY + 48);

  ctx.fillStyle = '#33415C';
  ctx.font = '500 22px ' + FONT_CN;
  let noteY = sigY + 102;
  for (const line of p.notes.slice(0, 4)) {
    drawFourPointStar(ctx, rightX + 42, noteY - 1, 5.5, 1.8, '#8DA4DE');
    ctx.fillText(line, rightX + 60, noteY);
    noteY += 42;
  }

  // Divider above signature
  const footLineY = sigY + sigH - 134;
  ctx.strokeStyle = BORDER_SOFT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rightX + 32, footLineY);
  ctx.lineTo(rightX + rightW - 32, footLineY);
  ctx.stroke();

  // Signature emblem: stars + Charter Studio + minimalist cat silhouette
  const sigMidY = footLineY + 68;
  drawFourPointStar(ctx, rightX + 122, sigMidY + 8, 16, 4.5, ACCENT);
  drawFourPointStar(ctx, rightX + 158, sigMidY - 16, 10, 3, '#9EB3E6');
  drawFourPointStar(ctx, rightX + 180, sigMidY + 16, 7, 2, '#9EB3E6');

  ctx.fillStyle = INK;
  ctx.font = 'italic 700 58px ' + FONT_SERIF;
  ctx.fillText('Charter Studio', rightX + 216, sigMidY + 4);

  drawCatSilhouette(ctx, rightX + rightW - 148, sigMidY + 2, 1.35, '#2E3B63');

  const dataUrl = canvas.toDataURL('image/png');
  ipcRenderer.send('sheet-done', { ok: true, dataUrl });
}

ipcRenderer.on('render-sheet', (_e, p) => {
  renderSheet(p).catch((err) => {
    ipcRenderer.send('sheet-done', { ok: false, error: String(err && err.stack ? err.stack : err) });
  });
});
</script>
</body>
</html>`;

app.disableHardwareAcceleration();

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  ipcMain.once('sheet-done', (_event, res) => {
    if (!res || !res.ok) {
      console.error('[compose_sheet_electron] Render failed:', res && res.error);
      app.exit(1);
      return;
    }
    const base64 = res.dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(base64, 'base64'));
    console.log(`[Charter Studio] 4K sheet composed: ${outputPath} (${payload.width}x${payload.height})`);
    app.exit(0);
  });

  win.webContents.once('did-finish-load', () => {
    win.webContents.send('render-sheet', payload);
  });

  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(RENDER_HTML));
});
