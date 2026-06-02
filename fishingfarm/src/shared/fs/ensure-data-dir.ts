import { mkdir } from 'node:fs/promises';

export async function ensureDirectory(path: string) {
  await mkdir(path, { recursive: true });
}
