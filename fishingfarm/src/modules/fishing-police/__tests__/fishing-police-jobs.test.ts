import { describe, expect, test } from 'bun:test';

import type { FishingPoliceQuestionRow } from '../../../infra/db/schema.js';
import {
  enqueueFishingPoliceConfirmation,
  enqueueFishingPoliceRetry,
} from '../fishing-police-jobs.js';

const question = {
  id: 7,
  message_id: 'message-1',
  addressee: '@player',
  question: 'Question?',
  status: 'pending',
  puzzle_type: null,
  answers: '[]',
  asked_at: '2026-07-17T10:00:00.000Z',
  deadline_at: '2026-07-17T10:03:00.000Z',
  closed_at: null,
} satisfies FishingPoliceQuestionRow;

describe('fishing police job builders', () => {
  test('builds the stable retry payload and sanitized job id', async () => {
    const calls: unknown[][] = [];
    const queue = {
      add: async (...args: unknown[]): Promise<void> => {
        calls.push(args);
      },
    };
    const result = await enqueueFishingPoliceRetry({
      queue,
      question,
      rejectedAnswerCount: 2,
      jobIdSuffix: 'retry/7:now',
    });
    expect(result).toEqual({
      delayMs: 0,
      jobId: 'ollama-question-retry-7-now',
    });
    expect(calls[0]).toEqual([
      'fishing-police-question',
      expect.objectContaining({ messageId: 'message-1', questionId: 7 }),
      { delay: 0, jobId: 'ollama-question-retry-7-now' },
    ]);
  });

  test('builds confirmation jobs with the configured delay', async () => {
    const calls: unknown[][] = [];
    const queue = {
      add: async (...args: unknown[]): Promise<void> => {
        calls.push(args);
      },
    };
    await enqueueFishingPoliceConfirmation(queue, {
      addressee: '@player',
      deadlineAt: question.deadline_at,
      messageId: question.message_id,
      questionId: question.id,
      sentAt: '2026-07-17T10:00:01.000Z',
    });
    expect(calls[0]?.[0]).toBe('fishing-police-confirmation');
    expect(calls[0]?.[2]).toEqual(expect.objectContaining({ delay: 6_000 }));
  });
});
