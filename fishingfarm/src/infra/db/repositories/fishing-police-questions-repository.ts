import { and, desc, eq, lte } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import { fishingPoliceQuestions } from '../schema.js';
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
  constructor(private readonly db: AppDatabase) {}

  async createQuestion(row: NewFishingPoliceQuestionRow) {
    await this.db
      .insert(fishingPoliceQuestions)
      .values({
        message_id: row.message_id,
        addressee: row.addressee,
        question: row.question,
        puzzle_type: row.puzzle_type ?? null,
        asked_at: row.asked_at,
        deadline_at: row.deadline_at,
      })
      .onConflictDoNothing({ target: fishingPoliceQuestions.message_id });

    const created = await this.findQuestionByMessageId(row.message_id);

    if (!created) {
      throw new Error(`Fishing police question was not created: ${row.message_id}`);
    }

    return created;
  }

  async findQuestionById(id: number) {
    const [row] = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(eq(fishingPoliceQuestions.id, id))
      .limit(1);

    return row ?? null;
  }

  async findQuestionByMessageId(messageId: string) {
    const [row] = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(eq(fishingPoliceQuestions.message_id, messageId))
      .limit(1);

    return row ?? null;
  }

  async findLatestPendingQuestionForAddressee(addressee: string) {
    const [row] = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(
        and(
          eq(fishingPoliceQuestions.status, 'pending'),
          eq(fishingPoliceQuestions.addressee, addressee),
        ),
      )
      .orderBy(desc(fishingPoliceQuestions.asked_at), desc(fishingPoliceQuestions.id))
      .limit(1);

    return row ?? null;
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

    await this.db
      .update(fishingPoliceQuestions)
      .set({ answers: JSON.stringify(answers) })
      .where(eq(fishingPoliceQuestions.id, questionId));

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

    await this.db
      .update(fishingPoliceQuestions)
      .set({ answers: JSON.stringify(answers) })
      .where(eq(fishingPoliceQuestions.id, questionId));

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

    await this.db
      .update(fishingPoliceQuestions)
      .set({ answers: JSON.stringify(answers) })
      .where(eq(fishingPoliceQuestions.id, questionId));

    return true;
  }

  async markQueuedAttemptSent(outgoingMessageId: string, sentAt: string) {
    const rows = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(eq(fishingPoliceQuestions.status, 'pending'));

    for (const question of rows) {
      const answers = parseAnswers(question.answers);
      const index = answers.findIndex((answer) => {
        return answer.status === 'queued' && answer.outgoingMessageId === outgoingMessageId;
      });
      if (index === -1) continue;
      answers[index] = { ...answers[index]!, status: 'sent', sentAt };
      await this.db
        .update(fishingPoliceQuestions)
        .set({ answers: JSON.stringify(answers) })
        .where(eq(fishingPoliceQuestions.id, question.id));
      return { question, answer: answers[index]! };
    }

    return null;
  }

  async markLatestPendingQuestionAnsweredForAddressee(
    addressee: string,
    closedAt: string,
  ) {
    const question = await this.findLatestPendingQuestionForAddressee(addressee);

    if (!question) {
      return null;
    }

    await this.db
      .update(fishingPoliceQuestions)
      .set({
        status: 'answered',
        closed_at: closedAt,
      })
      .where(
        and(
          eq(fishingPoliceQuestions.id, question.id),
          eq(fishingPoliceQuestions.status, 'pending'),
        ),
      );

    return this.findQuestionById(question.id);
  }

  async markFailed(questionId: number, closedAt: string) {
    await this.db
      .update(fishingPoliceQuestions)
      .set({
        status: 'failed',
        closed_at: closedAt,
      })
      .where(
        and(
          eq(fishingPoliceQuestions.id, questionId),
          eq(fishingPoliceQuestions.status, 'pending'),
        ),
      );
  }

  async markExpiredPendingQuestionsFailed(now: string) {
    return this.db
      .update(fishingPoliceQuestions)
      .set({
        status: 'failed',
        closed_at: now,
      })
      .where(
        and(
          eq(fishingPoliceQuestions.status, 'pending'),
          lte(fishingPoliceQuestions.deadline_at, now),
        ),
      )
      .run().changes;
  }

  parseAnswers(row: FishingPoliceQuestionRow) {
    return parseAnswers(row.answers);
  }
}
