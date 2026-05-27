#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const base = path.join(process.cwd(), 'public/files/rules/macp-rules');
const backupDir = path.join(process.cwd(), '.tmp', 'macp-pdf-backups');
const tmpBase = path.join(process.cwd(), '.tmp', 'macp-ocr');

if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
if (!fs.existsSync(tmpBase)) fs.mkdirSync(tmpBase, { recursive: true });

function run(cmd, args, opts = {}) {
  try {
    console.log(`  $ ${cmd} ${args.join(' ')}`);
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  } catch (err) {
    if (opts.silent) return '';
    console.error(`  Error: ${err.message}`);
    return '';
  }
}

const files = fs.readdirSync(base).filter(f => f.toLowerCase().endsWith('.pdf')).sort();
console.log(`\n📄 Processing ${files.length} PDFs with ocrmypdf + tesseract (hin+eng)...\n`);

for (const file of files) {
  const pdfPath = path.join(base, file);
  const backupPath = path.join(backupDir, file);
  const sidecarPath = `${pdfPath}.txt`;
  
  console.log(`\n🔄 ${file}`);
  
  // Backup original if not already backed up
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(pdfPath, backupPath);
    console.log(`  ✓ Backed up to ${backupDir}`);
  }
  
  // Run ocrmypdf with Hindi+English language support and force OCR
  const ocrCmd = [
    pdfPath,
    pdfPath, // overwrites in place
    '--language', 'hin+eng',
    '--force-ocr',
    '--deskew',
  ];
  
  console.log('  Running ocrmypdf with hin+eng support...');
  const ocrResult = run('ocrmypdf', ocrCmd, { silent: false });
  
  // Extract text from first 4 pages using pdftotext (now improved by ocrmypdf)
  console.log('  Extracting text from pages 1-4...');
  const extractedText = run('pdftotext', ['-f', '1', '-l', '4', '-layout', pdfPath, '-'], { silent: true });
  
  if (extractedText && extractedText.trim().length > 50) {
    fs.writeFileSync(sidecarPath, extractedText, 'utf8');
    console.log(`  ✓ Sidecar written: ${extractedText.length} chars`);
  } else {
    console.log('  ⚠ No text extracted, keeping old sidecar');
  }
}

console.log('\n✅ All PDFs processed with improved OCR. Sidecar .txt files updated.\n');
