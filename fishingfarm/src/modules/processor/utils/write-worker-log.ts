import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { ChatEventEnvelope } from '../../../shared/protocol/chat.js';
import { formatWorkerHtml } from './format-worker-html.js'

const separator = '----------------------------------------------------------------';

type WriteWorkerLogOptions = {
  workerName: string;
  event: ChatEventEnvelope;
  separator?: string;
  blankLineAfterSeparator?: boolean;
};

const toLogFilename = (occuredAt: string) => `${occuredAt.replace(/[:/\\]/g, '-')}.log`;

export async function writeWorkerLog({
  workerName,
  event,
  blankLineAfterSeparator = false,
}: WriteWorkerLogOptions) {
  const workerLogDir = path.resolve(process.cwd(), 'logs', workerName);

  await mkdir(workerLogDir, { recursive: true });

  const { nodeHTML, ...originalEventWithoutNodeHtml } = event.originalEvent;
  const logPayload = {
    ...event,
    originalEvent: originalEventWithoutNodeHtml,
  };
  const filePath = path.join(
    workerLogDir,
    toLogFilename(event.originalEvent.occuredAt),
  );

  await writeFile(
    filePath,
    `${JSON.stringify(logPayload, null, 2)}\n\n${separator}\n${
      blankLineAfterSeparator ? '\n' : ''
    }${formatWorkerHtml(nodeHTML)}\n`,
    'utf8',
  );
}
