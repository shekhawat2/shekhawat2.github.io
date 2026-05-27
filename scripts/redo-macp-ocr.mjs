#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const base = path.join(process.cwd(), 'public/files/rules/macp-rules');
const tmpBase = path.join(process.cwd(), '.tmp', 'macp-ocr');
if (!fs.existsSync(tmpBase)) fs.mkdirSync(tmpBase, { recursive: true });

function run(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], ...opts });
  } catch (err) {
    return '';
  }
}

const files = fs.readdirSync(base).filter(f => f.toLowerCase().endsWith('.pdf'));
console.log(`Found ${files.length} PDFs in ${base}`);

for (const file of files) {
  const pdfPath = path.join(base, file);
  const sidecar = `${pdfPath}.txt`;

  console.log(`\nProcessing: ${file}`);

  // try pdftotext for first 2 pages
  const text = run('pdftotext', ['-f', '1', '-l', '2', '-layout', pdfPath, '-']);
  if (text && text.trim().length > 40) {
    fs.writeFileSync(sidecar, text, 'utf8');
    console.log(`  pdftotext -> wrote sidecar (${sidecar})`);
    continue;
  }

  // fallback: render first page and run tesseract
  const prefix = path.join(tmpBase, file.replace(/[^a-z0-9.-]/gi, '_'));
  // remove previous outputs
  try { fs.rmSync(prefix + '-1.png'); } catch {}

  const ppmOut = run('pdftoppm', ['-r', '300', '-f', '1', '-l', '1', '-png', pdfPath, prefix]);
  const imgPath = prefix + '-1.png';
  if (!fs.existsSync(imgPath)) {
    console.log('  pdftoppm failed to produce image, skipping');
    continue;
  }

  const ocrText = run('tesseract', [imgPath, 'stdout', '--psm', '6']);
  if (ocrText && ocrText.trim().length > 20) {
    fs.writeFileSync(sidecar, ocrText, 'utf8');
    console.log(`  tesseract -> wrote sidecar (${sidecar})`);
  } else {
    console.log('  OCR produced no usable text');
  }

  // cleanup image
  try { fs.unlinkSync(imgPath); } catch {}
}

console.log('\nDone. Sidecar files are stored next to PDFs as .txt');
