import fs from 'node:fs';
import path from 'node:path';
import { kv } from '@vercel/kv';

function loadDotenv(file = path.join(process.cwd(), '.env')) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = process.env[key] ?? value;
    }
  } catch (e) {
    // ignore
  }
}

async function main() {
  loadDotenv();

  console.log('KV_REST_API_URL=', process.env.KV_REST_API_URL ? '[set]' : '[missing]');
  console.log('KV_REST_API_TOKEN=', process.env.KV_REST_API_TOKEN ? '[set]' : '[missing]');

  const keysToCheck = [
    'accepted-edits-live',
    'published-accepted-edit-requests',
    'published-accepted-edits',
    'accepted-rsacs-snapshot',
    'published-rsacs-snapshot'
  ];

  const allEntries = [];

  for (const key of keysToCheck) {
    try {
      const val = await kv.get(key);
      if (Array.isArray(val)) {
        console.log(`${key}: array (${val.length})`);
        for (const item of val) {
          if (!item || typeof item !== 'object') continue;
          const acceptedAt = item.acceptedAt ?? item.createdAt ?? item.accepted_at ?? null;
          allEntries.push({ key, item, acceptedAt });
        }
      } else if (val && typeof val === 'object') {
        console.log(`${key}: object`);
      } else {
        console.log(`${key}: ${String(val)}`);
      }
    } catch (e) {
      console.error(`Error fetching ${key}:`, e.message || e);
    }
  }

  if (allEntries.length === 0) {
    console.log('No accepted-edit entries found in KV arrays.');
    return;
  }

  // Normalize and find latest by acceptedAt/createdAt
  const parsed = allEntries
    .map(({ key, item, acceptedAt }) => {
      const ts = acceptedAt ? new Date(acceptedAt).getTime() : NaN;
      return { key, item, acceptedAt: acceptedAt ?? null, ts };
    })
    .filter((e) => !Number.isNaN(e.ts));

  if (parsed.length === 0) {
    console.log('Found entries but none had parseable timestamps.');
    return;
  }

  parsed.sort((a, b) => b.ts - a.ts);
  const latest = parsed[0];

  console.log('\nLatest accepted change:');
  console.log('sourceKey:', latest.key);
  console.log('acceptedAt:', latest.acceptedAt);
  console.log('id:', latest.item.id ?? latest.item.feedbackId ?? '(no id)');
  console.log('brief:', (latest.item.rowLabel ?? latest.item.reason ?? JSON.stringify(latest.item).slice(0, 120)).toString());
}

main().catch((e)=>{console.error(e); process.exit(1);});
