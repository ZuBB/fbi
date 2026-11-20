import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { SeaBossRow } from '../../infra/db/index.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../shared/constants/time.js';
import type { ScreenshotDetails } from '../../shared/protocol/control.js';
import {
  findSeaBossKindBySlug,
  toSeaBossLabel,
} from '../../shared/protocol/sea-boss.js';

export type DecodedImage = { bytes: Uint8Array; extension: string };

// 12 MiB; a 1080p JPEG is about 0.3 MiB.
const MAX_IMAGE_BYTES = 12_582_912;
const DATA_URL_PATTERN =
  /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/u;
const BASE64_ENCODING = 'base64';
const EXTENSIONS: Record<string, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
};
const UNSAFE_FILE_CHARACTERS = /[:.]/gu;
const FILE_CHARACTER_REPLACEMENT = '-';
const UNKNOWN_SLUG = 'sea-boss';
const UNKNOWN_VALUE = '?';

export const saveFrameFile = async (
  filePath: string,
  bytes: Uint8Array,
): Promise<void> => {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes);
};

// Null for anything but a base64 JPEG, PNG or WebP data URL of sane size.
export const decodeImage = (image: string | undefined): DecodedImage | null => {
  const match = image?.match(DATA_URL_PATTERN);
  const format = match?.[1];
  const data = match?.[2];

  if (!format || !data) return null;

  const bytes = Buffer.from(data, BASE64_ENCODING);

  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;

  return { bytes, extension: EXTENSIONS[format] ?? format };
};

export const readDetailIso = (
  details: ScreenshotDetails | undefined,
  key: string,
): string | null => {
  const value = details?.[key];

  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
};

export const secondsSince = (from: string, at: number): number =>
  (at - Date.parse(from)) / MILLISECONDS_PER_SECOND;

// What the overlay shows in its log for the request.
export const toFrameLabel = (boss: SeaBossRow): string => {
  const hp = boss.hp ?? UNKNOWN_VALUE;
  const minutes =
    boss.stated_seconds === null
      ? UNKNOWN_VALUE
      : boss.stated_seconds / SECONDS_PER_MINUTE;

  return `${toSeaBossLabel(boss.kind)} HP ${hp} | ${minutes} min`;
};

// '2026-11-20T10-10-20-415Z-giant-octopus-12.jpg'
export const toFrameFileName = (
  boss: SeaBossRow,
  extension: string,
): string => {
  const slug = findSeaBossKindBySlug(boss.kind)?.slug ?? UNKNOWN_SLUG;
  const time = boss.appeared_at.replace(
    UNSAFE_FILE_CHARACTERS,
    FILE_CHARACTER_REPLACEMENT,
  );

  return `${time}-${slug}-${boss.id}.${extension}`;
};

// The boss's frame already saved in the directory, if any.
export const findFrameFile = (
  directory: string,
  boss: SeaBossRow,
): string | null => {
  for (const extension of new Set(Object.values(EXTENSIONS))) {
    const filePath = path.join(directory, toFrameFileName(boss, extension));

    if (existsSync(filePath)) return filePath;
  }

  return null;
};
