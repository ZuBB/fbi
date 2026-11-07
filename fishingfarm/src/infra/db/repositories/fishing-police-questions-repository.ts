// oxlint-disable max-lines -- question lifecycle operations share one repository
import { and, desc, eq, lte } from 'drizzle-orm';

const ANSWER_VALUE = 'answer';
const COMPUTED_AT_VALUE = 'computedAt';
const STATUS_VALUE = 'status';
const PENDING_VALUE = 'pending';
const SENT_VALUE = 'sent';
const REJECTED_VALUE = 'rejected';
const QUEUED_VALUE = 'queued';
const UNDELIVERED_VALUE = 'undelivered';
const ANSWERED_VALUE = 'answered';
const FAILED_VALUE = 'failed';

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
      ANSWER_VALUE in answer &&
      COMPUTED_AT_VALUE in answer &&
      STATUS_VALUE in answer &&
      typeof answer.answer === 'string' &&
      typeof answer.computedAt === 'string' &&
      typeof answer.status === 'string'
    );
  });
};

export class FishingPoliceQuestionsRepository {
  constructor(private readonly db: AppDatabase) {}

  async createQuestion(row: NewFishingPoliceQuestionRow): Promise<{
    id: number;
    message_id: string;
    addressee: string | null;
    question: string;
    status: 'pending' | 'answered' | 'failed';
    puzzle_type: string | null;
    answers: string;
    asked_at: string;
    deadline_at: string;
    closed_at: string | null;
  }> {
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
      throw new Error(
        `Fishing police question was not created: ${row.message_id}`,
      );
    }

    return created;
  }

  async findQuestionById(id: number): Promise<{
    id: number;
    message_id: string;
    addressee: string | null;
    question: string;
    status: 'pending' | 'answered' | 'failed';
    puzzle_type: string | null;
    answers: string;
    asked_at: string;
    deadline_at: string;
    closed_at: string | null;
  }> {
    const [row] = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(eq(fishingPoliceQuestions.id, id))
      .limit(1);

    return row ?? null;
  }

  async findQuestionByMessageId(messageId: string): Promise<{
    id: number;
    message_id: string;
    addressee: string | null;
    question: string;
    status: 'pending' | 'answered' | 'failed';
    puzzle_type: string | null;
    answers: string;
    asked_at: string;
    deadline_at: string;
    closed_at: string | null;
  }> {
    const [row] = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(eq(fishingPoliceQuestions.message_id, messageId))
      .limit(1);

    return row ?? null;
  }

  async findLatestPendingQuestionForAddressee(addressee: string): Promise<{
    id: number;
    message_id: string;
    addressee: string | null;
    question: string;
    status: 'pending' | 'answered' | 'failed';
    puzzle_type: string | null;
    answers: string;
    asked_at: string;
    deadline_at: string;
    closed_at: string | null;
  }> {
    const [row] = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(
        and(
          eq(fishingPoliceQuestions.status, 'pending'),
          eq(fishingPoliceQuestions.addressee, addressee),
        ),
      )
      .orderBy(
        desc(fishingPoliceQuestions.asked_at),
        desc(fishingPoliceQuestions.id),
      )
      .limit(1);

    return row ?? null;
  }

  async appendAnswerAttempt(
    questionId: number,
    attempt: FishingPoliceQuestionAnswer,
  ): Promise<FishingPoliceQuestionAnswer> {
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

  async markSentAttemptRejected(
    questionId: number,
    sentAt: string,
  ): Promise<boolean> {
    const question = await this.findQuestionById(questionId);

    if (!question || question.status !== PENDING_VALUE) {
      return false;
    }

    const answers = parseAnswers(question.answers);
    const index = answers.findLastIndex((answer): boolean => {
      return answer.status === SENT_VALUE && answer.sentAt === sentAt;
    });

    if (index === -1) {
      return false;
    }

    answers[index] = {
      ...answers[index],
      status: REJECTED_VALUE,
    };

    await this.db
      .update(fishingPoliceQuestions)
      .set({ answers: JSON.stringify(answers) })
      .where(eq(fishingPoliceQuestions.id, questionId));

    return true;
  }

  async markLatestSentAttemptRejected(questionId: number): Promise<boolean> {
    const question = await this.findQuestionById(questionId);

    if (!question || question.status !== PENDING_VALUE) {
      return false;
    }

    const answers = parseAnswers(question.answers);
    const index = answers.findLastIndex(
      (answer): boolean => answer.status === SENT_VALUE,
    );

    if (index === -1) {
      return false;
    }

    answers[index] = {
      ...answers[index],
      status: REJECTED_VALUE,
    };

    await this.db
      .update(fishingPoliceQuestions)
      .set({ answers: JSON.stringify(answers) })
      .where(eq(fishingPoliceQuestions.id, questionId));

    return true;
  }

  async markQueuedAttemptUndelivered(
    questionId: number,
    outgoingMessageId: string,
  ): Promise<boolean> {
    const question = await this.findQuestionById(questionId);

    if (!question || question.status !== PENDING_VALUE) {
      return false;
    }

    const answers = parseAnswers(question.answers);
    const index = answers.findIndex((answer): boolean => {
      return (
        answer.status === QUEUED_VALUE &&
        answer.outgoingMessageId === outgoingMessageId
      );
    });

    if (index === -1) {
      return false;
    }

    answers[index] = { ...answers[index], status: UNDELIVERED_VALUE };

    await this.db
      .update(fishingPoliceQuestions)
      .set({ answers: JSON.stringify(answers) })
      .where(eq(fishingPoliceQuestions.id, questionId));

    return true;
  }

  async markQueuedAttemptSent(
    outgoingMessageId: string,
    sentAt: string,
  ): Promise<{
    question: {
      id: number;
      message_id: string;
      addressee: string | null;
      question: string;
      status: 'pending' | 'answered' | 'failed';
      puzzle_type: string | null;
      answers: string;
      asked_at: string;
      deadline_at: string;
      closed_at: string | null;
    };
    answer: FishingPoliceQuestionAnswer;
  } | null> {
    const rows = await this.db
      .select()
      .from(fishingPoliceQuestions)
      .where(eq(fishingPoliceQuestions.status, 'pending'));

    for (const question of rows) {
      const answers = parseAnswers(question.answers);
      const index = answers.findIndex((answer): boolean => {
        return (
          answer.status === QUEUED_VALUE &&
          answer.outgoingMessageId === outgoingMessageId
        );
      });
      if (index === -1) continue;
      answers[index] = { ...answers[index], status: SENT_VALUE, sentAt };
      await this.db
        .update(fishingPoliceQuestions)
        .set({ answers: JSON.stringify(answers) })
        .where(eq(fishingPoliceQuestions.id, question.id));
      return { question, answer: answers[index] };
    }

    return null;
  }

  async markLatestPendingQuestionAnsweredForAddressee(
    addressee: string,
    closedAt: string,
  ): Promise<{
    id: number;
    message_id: string;
    addressee: string | null;
    question: string;
    status: 'pending' | 'answered' | 'failed';
    puzzle_type: string | null;
    answers: string;
    asked_at: string;
    deadline_at: string;
    closed_at: string | null;
  } | null> {
    const question =
      await this.findLatestPendingQuestionForAddressee(addressee);

    if (!question) {
      return null;
    }

    await this.db
      .update(fishingPoliceQuestions)
      .set({
        status: ANSWERED_VALUE,
        closed_at: closedAt,
      })
      .where(
        and(
          eq(fishingPoliceQuestions.id, question.id),
          eq(fishingPoliceQuestions.status, PENDING_VALUE),
        ),
      );

    return this.findQuestionById(question.id);
  }

  async markLatestPendingQuestionFailedForAddressee(
    addressee: string,
    closedAt: string,
  ): Promise<FishingPoliceQuestionRow | null> {
    const question =
      await this.findLatestPendingQuestionForAddressee(addressee);
    if (!question) return null;
    await this.markFailed(question.id, closedAt);
    return this.findQuestionById(question.id);
  }

  async markFailed(questionId: number, closedAt: string): Promise<void> {
    await this.db
      .update(fishingPoliceQuestions)
      .set({
        status: FAILED_VALUE,
        closed_at: closedAt,
      })
      .where(
        and(
          eq(fishingPoliceQuestions.id, questionId),
          eq(fishingPoliceQuestions.status, PENDING_VALUE),
        ),
      );
  }

  async markExpiredPendingQuestionsFailed(now: string): Promise<number> {
    return this.db
      .update(fishingPoliceQuestions)
      .set({
        status: FAILED_VALUE,
        closed_at: now,
      })
      .where(
        and(
          eq(fishingPoliceQuestions.status, PENDING_VALUE),
          lte(fishingPoliceQuestions.deadline_at, now),
        ),
      )
      .run().changes;
  }

  parseAnswers(row: FishingPoliceQuestionRow): FishingPoliceQuestionAnswer[] {
    return parseAnswers(row.answers);
  }
}
