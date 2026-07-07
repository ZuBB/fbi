import type { Database } from 'bun:sqlite';

import type {
  FishingPoliceQuestionAnswer,
  FishingPoliceQuestionRow,
  NewFishingPoliceQuestionRow,
} from '../schema.js';

const parseAnswers = (answers: string): FishingPoliceQuestionAnswer[] => {
  const parsed = JSON.parse(answers) as unknown;

  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed.filter((answer): answer is FishingPoliceQuestionAnswer => {
    return (
      typeof answer === 'object' &&
      answer !== null &&
      'answer' in answer &&
      'computedAt' in answer &&
      'status' in answer &&
      typeof answer.answer === 'string' &&
      typeof answer.computedAt === 'string' &&
      typeof answer.status === 'string'
    );
  });
};

export class FishingPoliceQuestionsRepository {
  constructor(private readonly db: Database) {}

  async createQuestion(row: NewFishingPoliceQuestionRow) {
    this.db
      .query<
        never,
        [
          string,
          string | null,
          string,
          string | null,
          string,
          string,
        ]
      >(`
        INSERT INTO fishing_police_questions (
          message_id,
          addressee,
          question,
          puzzle_type,
          asked_at,
          deadline_at
        )
        VALUES (
          ?1,
          ?2,
          ?3,
          ?4,
          ?5,
          ?6
        )
        ON CONFLICT (message_id) DO NOTHING
      `)
      .run(
        row.message_id,
        row.addressee,
        row.question,
        row.puzzle_type ?? null,
        row.asked_at,
        row.deadline_at,
      );

    const created = await this.findQuestionByMessageId(row.message_id);

    if (!created) {
      throw new Error(`Fishing police question was not created: ${row.message_id}`);
    }

    return created;
  }

  async findQuestionById(id: number) {
    return this.db
      .query<FishingPoliceQuestionRow, [number]>(`
        SELECT
          id,
          message_id,
          addressee,
          question,
          status,
          puzzle_type,
          answers,
          asked_at,
          deadline_at,
          closed_at
        FROM fishing_police_questions
        WHERE id = ?1
        LIMIT 1
      `)
      .get(id);
  }

  async findQuestionByMessageId(messageId: string) {
    return this.db
      .query<FishingPoliceQuestionRow, [string]>(`
        SELECT
          id,
          message_id,
          addressee,
          question,
          status,
          puzzle_type,
          answers,
          asked_at,
          deadline_at,
          closed_at
        FROM fishing_police_questions
        WHERE message_id = ?1
        LIMIT 1
      `)
      .get(messageId);
  }

  async findLatestPendingQuestionForAddressee(addressee: string) {
    return this.db
      .query<FishingPoliceQuestionRow, [string]>(`
        SELECT
          id,
          message_id,
          addressee,
          question,
          status,
          puzzle_type,
          answers,
          asked_at,
          deadline_at,
          closed_at
        FROM fishing_police_questions
        WHERE status = 'pending'
          AND addressee = ?1
        ORDER BY asked_at DESC, id DESC
        LIMIT 1
      `)
      .get(addressee);
  }

  async appendAnswerAttempt(
    questionId: number,
    attempt: FishingPoliceQuestionAnswer,
  ) {
    const question = await this.findQuestionById(questionId);

    if (!question) {
      throw new Error(`Fishing police question was not found: ${questionId}`);
    }

    const answers = parseAnswers(question.answers);
    answers.push(attempt);

    this.db
      .query<never, [string, number]>(`
        UPDATE fishing_police_questions
        SET answers = ?1
        WHERE id = ?2
      `)
      .run(JSON.stringify(answers), questionId);

    return attempt;
  }

  async markSentAttemptRejected(questionId: number, sentAt: string) {
    const question = await this.findQuestionById(questionId);

    if (!question || question.status !== 'pending') {
      return false;
    }

    const answers = parseAnswers(question.answers);
    const index = answers.findLastIndex((answer) => {
      return answer.status === 'sent' && answer.sentAt === sentAt;
    });

    if (index === -1) {
      return false;
    }

    answers[index] = {
      ...answers[index]!,
      status: 'rejected',
    };

    this.db
      .query<never, [string, number]>(`
        UPDATE fishing_police_questions
        SET answers = ?1
        WHERE id = ?2
      `)
      .run(JSON.stringify(answers), questionId);

    return true;
  }

  async markLatestSentAttemptRejected(questionId: number) {
    const question = await this.findQuestionById(questionId);

    if (!question || question.status !== 'pending') {
      return false;
    }

    const answers = parseAnswers(question.answers);
    const index = answers.findLastIndex((answer) => answer.status === 'sent');

    if (index === -1) {
      return false;
    }

    answers[index] = {
      ...answers[index]!,
      status: 'rejected',
    };

    this.db
      .query<never, [string, number]>(`
        UPDATE fishing_police_questions
        SET answers = ?1
        WHERE id = ?2
      `)
      .run(JSON.stringify(answers), questionId);

    return true;
  }

  async markLatestPendingQuestionAnsweredForAddressee(
    addressee: string,
    closedAt: string,
  ) {
    const question = await this.findLatestPendingQuestionForAddressee(addressee);

    if (!question) {
      return null;
    }

    this.db
      .query<never, [string, number]>(`
        UPDATE fishing_police_questions
        SET
          status = 'answered',
          closed_at = ?1
        WHERE id = ?2
          AND status = 'pending'
      `)
      .run(closedAt, question.id);

    return this.findQuestionById(question.id);
  }

  async markFailed(questionId: number, closedAt: string) {
    this.db
      .query<never, [string, number]>(`
        UPDATE fishing_police_questions
        SET
          status = 'failed',
          closed_at = ?1
        WHERE id = ?2
          AND status = 'pending'
      `)
      .run(closedAt, questionId);
  }

  async markExpiredPendingQuestionsFailed(now: string) {
    return this.db
      .query<never, [string]>(`
        UPDATE fishing_police_questions
        SET
          status = 'failed',
          closed_at = ?1
        WHERE status = 'pending'
          AND deadline_at <= ?1
      `)
      .run(now).changes;
  }

  parseAnswers(row: FishingPoliceQuestionRow) {
    return parseAnswers(row.answers);
  }
}
