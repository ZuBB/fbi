import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { runtimeConfig } from '../../../shared/config/runtime.js';
import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';

const toLogFilename = (occuredAt: string): string => `${occuredAt.replace(/[:/\\]/g, '-')}.log`;

export async function writeWorkerLog(
  workerName: string,
  event: MessageEventEnvelope,
): Promise<void> {
  const workerLogDir = path.join(runtimeConfig.logs.dir, workerName);
  const fileName = toLogFilename(event.occuredAt);
  const filePath = path.join(workerLogDir, fileName);
  const { originalEvent: _originalEvent, ...slimEvent } = event;
  const content = `${JSON.stringify(slimEvent, null, 2)}\n`;

  await mkdir(workerLogDir, { recursive: true });
  await writeFile(filePath, content, 'utf8');
}
