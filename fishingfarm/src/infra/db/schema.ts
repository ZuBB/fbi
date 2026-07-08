export interface ChatMessagesTable {
  id: number;
  message_id: string | null;
  occured_at: string;
  message_type: string | null;
  author: string | null;
  addressee: string | null;
  message: string;
}

export type ChatMessageRow = ChatMessagesTable;
export type NewChatMessageRow = Omit<ChatMessagesTable, 'id' | 'message_id'> & {
  message_id: string;
};

export interface AuthCredentialsTable {
  id: number;
  provider: string;
  purpose: string;
  username: string;
  user_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: string;
  scopes: string;
  created_at: string;
  updated_at: string;
}

export type AuthCredentialRow = AuthCredentialsTable;
export type UpsertAuthCredentialRow = Omit<
  AuthCredentialsTable,
  'id' | 'created_at' | 'updated_at'
>;

export type OutgoingMessageStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped';

export interface OutgoingMessagesTable {
  id: number;
  channel: string;
  message: string;
  skip_command_sending: number;
  status: OutgoingMessageStatus;
  attempt_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
}

export type OutgoingMessageRow = OutgoingMessagesTable;
export type NewOutgoingMessageRow = Pick<OutgoingMessagesTable, 'channel' | 'message'> & {
  skipCommandSending?: boolean;
};

export type FishingPoliceQuestionStatus = 'pending' | 'answered' | 'failed';
export type FishingPoliceQuestionAnswerStatus = 'computed' | 'sent' | 'rejected';

export type FishingPoliceQuestionAnswer = {
  answer: string;
  computedAt: string;
  sentAt?: string;
  status: FishingPoliceQuestionAnswerStatus;
};

export interface FishingPoliceQuestionsTable {
  id: number;
  message_id: string;
  addressee: string | null;
  question: string;
  status: FishingPoliceQuestionStatus;
  puzzle_type: string | null;
  answers: string;
  asked_at: string;
  deadline_at: string;
  closed_at: string | null;
}

export type FishingPoliceQuestionRow = FishingPoliceQuestionsTable;
export type NewFishingPoliceQuestionRow = Pick<
  FishingPoliceQuestionsTable,
  'message_id' | 'addressee' | 'question' | 'asked_at' | 'deadline_at'
> & {
  puzzle_type?: string | null;
};

export interface StatesTable {
  changed_at: string;
  valid_till: string | null;
  object_type: string;
  player: string | null;
  state: string;
}

export type NewStateRow = {
  changedAt: string;
  validTill?: string | null;
  objectType: string;
  player?: string | null;
  state: string;
};
