// Shared by the database scripts: reads DATABASE_URL from the environment or .env.local.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readEnvFile() {
  try {
    const text = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
    const m = text.match(/^DATABASE_URL="?([^"\n]+)"?$/m);
    return m?.[1];
  } catch {
    return undefined;
  }
}

const url = process.env.DATABASE_URL || readEnvFile();
if (!url) throw new Error('DATABASE_URL not found. Run `vercel env pull .env.local` first.');

export const root_dir = root;
export const client = neon(url);
export const query = (text, params = []) => client.query(text, params);
