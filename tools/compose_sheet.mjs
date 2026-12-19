#!/usr/bin/env node
/**
 * Charter Studio — Reusable 4K Porcelain & Twilight Ink Atelier Sheet Compositor CLI
 *
 * Usage:
 *   node tools/compose_sheet.mjs assets/models/casual_knit/sheets/sheet.config.json
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const configArg = process.argv[2];
if (!configArg) {
  console.error('Usage: node tools/compose_sheet.mjs <path-to-sheet.config.json>');
  process.exit(1);
}

const configPath = path.resolve(process.cwd(), configArg);
if (!fs.existsSync(configPath)) {
  console.error(`[compose_sheet] Config not found: ${configPath}`);
  process.exit(1);
}

const electronExe = path.join(
  ROOT_DIR,
  'desktop',
  'node_modules',
  'electron',
  'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron'
);
if (!fs.existsSync(electronExe)) {
  console.error(`[compose_sheet] Electron binary not found at: ${electronExe}`);
  console.error('Please run start_avatar.bat or `npm --prefix desktop install` first.');
  process.exit(1);
}

const runnerScript = path.join(__dirname, 'compose_sheet_electron.cjs');
const res = spawnSync(electronExe, [runnerScript, configPath], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
  windowsHide: true,
});

process.exit(res.status ?? 1);
