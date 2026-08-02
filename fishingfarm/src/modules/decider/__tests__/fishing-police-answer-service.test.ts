import { describe, expect, test } from 'bun:test';

import { FishingPoliceAnswerService } from '../police-question/fishing-police-answer-service.js';

describe('FishingPoliceAnswerService', () => {
  test('returns a bang-prefixed numeric answer from Ollama JSON', async () => {
    const service = new FishingPoliceAnswerService({
      client: {
        async chat() {
          return {
            message: {
              role: 'assistant',
              content: '{"answer":49}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(
      service.answer('Скільки буде 7 помножити на 7?'),
    ).resolves.toBe('!49');
  });

  test('returns a bang-prefixed word answer from Ollama JSON', async () => {
    const service = new FishingPoliceAnswerService({
      client: {
        async chat() {
          return {
            message: {
              role: 'assistant',
              content: '{"answer":"щука"}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(service.answer('Розбери слово «акщу»')).resolves.toBe('!щука');
  });

  test('strips an accidental answer prefix', async () => {
    const service = new FishingPoliceAnswerService({
      client: {
        async chat() {
          return {
            message: {
              role: 'assistant',
              content: '{"answer":"!27"}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(service.answer('Скільки буде 9 додати 18?')).resolves.toBe(
      '!27',
    );
  });

  test('falls back to extracting a plain text answer', async () => {
    const service = new FishingPoliceAnswerService({
      client: {
        async chat() {
          return {
            message: {
              role: 'assistant',
              content: 'Відповідь: щука',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(service.answer('Розбери слово «акщу»')).resolves.toBe('!щука');
  });

  test('instructs Ollama to return option numbers for numbered choices', async () => {
    let prompt = '';
    const service = new FishingPoliceAnswerService({
      client: {
        async chat(request: { messages?: Array<{ content?: string }> }) {
          prompt = request.messages?.[0]?.content ?? '';

          return {
            message: {
              role: 'assistant',
              content: '{"answer":5}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(
      service.answer('яка буква пропущена: «Щ_КА»? 1)е 2)і 3)о 4)у 5)а'),
    ).resolves.toBe('!5');
    expect(prompt).toContain('{"answer":"VALUE"}');
    expect(prompt).toContain('return its option number');
  });

  test('rejects numeric answers for word-only puzzles', async () => {
    let prompt = '';
    const service = new FishingPoliceAnswerService({
      client: {
        async chat(request: { messages?: Array<{ content?: string }> }) {
          prompt = request.messages?.[0]?.content ?? '';

          return {
            message: {
              role: 'assistant',
              content: '{"answer":2}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(
      service.answer(
        'перевірка кмітливості! Розбери слово «аиркб» — які букви переплутані? Відповідь: !<слово>',
      ),
    ).rejects.toThrow('Ollama returned numeric answer for word puzzle');
    expect(prompt).toContain('return a word, never a number or option number');
  });

  test('appends previous attempts on retries', async () => {
    let prompt = '';
    const service = new FishingPoliceAnswerService({
      client: {
        async chat(request: { messages?: Array<{ content?: string }> }) {
          prompt = request.messages?.[1]?.content ?? '';

          return {
            message: {
              role: 'assistant',
              content: '{"answer":24}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(
      service.answer('Скільки буде 6 додати 3, і помножити на 3?', ['!27']),
    ).resolves.toBe('!24');
    expect(prompt).toContain('Previous attempts:');
    expect(prompt).toContain('- 27');
    expect(prompt).toContain('Do not return any answer from this list');
    expect(prompt).not.toContain('- !27');
  });

  test('does not append previous attempts without rejected answers', async () => {
    let prompt = '';
    const service = new FishingPoliceAnswerService({
      client: {
        async chat(request: { messages?: Array<{ content?: string }> }) {
          prompt = request.messages?.[1]?.content ?? '';

          return {
            message: {
              role: 'assistant',
              content: '{"answer":"24"}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(
      service.answer('Скільки буде 6 додати 3, і помножити на 3?'),
    ).resolves.toBe('!24');
    expect(prompt).not.toContain('Previous attempts:');
  });

  test('rejects empty output', async () => {
    const service = new FishingPoliceAnswerService({
      client: {
        async chat() {
          return {
            message: {
              role: 'assistant',
              content: '{"answer":""}',
            },
          };
        },
      } as never,
      model: 'qwen3:8b',
    });

    await expect(service.answer('Скільки буде 1 додати 1?')).rejects.toThrow(
      'Ollama did not return an answer',
    );
  });
});
