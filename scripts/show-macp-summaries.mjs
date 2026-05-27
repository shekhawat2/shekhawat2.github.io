import fs from 'fs';
import path from 'path';

const base = path.join(process.cwd(), 'public/files/rules/macp-rules');

function normalizeSpace(value) { return value.replace(/\s+/g,' ').trim(); }
function cleanExtractedText(value) {
  return normalizeSpace(
    (value||'')
      .replace(/\f/g, ' ')
      .replace(/^[^A-Za-z0-9\u0900-\u097F]*/, '')
      .replace(/^subject\s*[:.-]?\s*/i, '')
      .replace(/^विषय\s*[:.-]?\s*/i, '')
  );
}
function isReadableText(value) {
  const text = (value||'').trim();
  if (!text || text.length < 12) return false;
  const alpha = (text.match(/[A-Za-z\u0900-\u097F]/g) || []).length;
  return alpha / text.length >= 0.35;
}

const files = fs.readdirSync(base).filter(f => f.toLowerCase().endsWith('.pdf'));
for (const file of files) {
  const sidecar = path.join(base, file + '.txt');
  const fallback = file.replace(/\.pdf$/i,'').replace(/^\d{8}_/,'').replace(/[._-]+/g,' ').trim();
  let text = '';
  if (fs.existsSync(sidecar)) text = fs.readFileSync(sidecar,'utf8');
  else {
    console.log(`${file}: no sidecar`);
    continue;
  }
  const firstTwo = text.split(/\r?\n/).map(l=>cleanExtractedText(l)).filter(Boolean);
  const subjectIndex = firstTwo.findIndex(line => /^(विषय|subject|आदेश)\s*[:.-]?/i.test(line));
  let summaryText = '';
  if (subjectIndex >= 0) summaryText = firstTwo.slice(subjectIndex, subjectIndex+3).join(' ');
  else {
    const candidate = firstTwo.find(line => isReadableText(line) && line.length>30);
    summaryText = candidate || firstTwo.find(line=>line.length>20) || fallback;
  }
  const orderLine = firstTwo.find(line=>/^\s*(No\.|Order\s+No|Notification\s+No|क्रमांक|संख्या|आदेश\s*नं\.?)/i.test(line)) ||
                    text.match(/(No\.?\s*[A-Za-z0-9().\/-]{3,200})/i)?.[1] ||
                    text.match(/(क्रमांक[:\s-]*[^\n]{3,200})/i)?.[1] || '';
  console.log('---');
  console.log(file);
  console.log('ORDER:', cleanExtractedText(orderLine) || '-');
  console.log('SUMMARY:', cleanExtractedText(summaryText).slice(0,320));
}
