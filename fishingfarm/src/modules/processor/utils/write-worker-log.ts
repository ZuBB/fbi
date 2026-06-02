import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import { formatWorkerHtml } from './format-worker-html.js';

const SEPARATOR = '----------------------------------------------------------------';

const toLogFilename = (occuredAt: string) => `${occuredAt.replace(/[:/\\]/g, '-')}.log`;

export async function writeWorkerLog(
  workerName: string,
  event: MessageEventEnvelope,
) {
  const workerLogDir = path.resolve(process.cwd(), 'logs', workerName);
  const fileName = toLogFilename(event.originalEvent.occuredAt);
  const filePath = path.join(workerLogDir, fileName);

  const { nodeHTML, ...originalEventWithoutNodeHtml } = event.originalEvent;
  const logPayload = { ...event, originalEvent: originalEventWithoutNodeHtml };
  const strPayload = JSON.stringify(logPayload, null, 2);
  const strHtml = formatWorkerHtml(nodeHTML);
  const content = `${strPayload}\n\n${SEPARATOR}\n\n${strHtml}\n`;

  await mkdir(workerLogDir, { recursive: true });
  await writeFile( filePath, content, 'utf8');
}
