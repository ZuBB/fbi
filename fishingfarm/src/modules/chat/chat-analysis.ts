import type { ChatMessageRow } from '../../infra/db/schema.js';

const stripHtml = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const decodeHtmlEntities = (value: string) =>
  value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

export function analyzeChatMessage(row: ChatMessageRow) {
  const authorMatch = row.node_html.match(/aria-label="([^:"]+):\s*([^"]*)"/i);
  const text = decodeHtmlEntities(stripHtml(row.node_html));
  const author = authorMatch?.[1]?.trim() ?? null;
  const spokenText = authorMatch?.[2]?.trim() || text || null;

  return {
    parsedAuthor: author,
    parsedText: spokenText,
    analysisSummary: spokenText ? `message-length:${spokenText.length}` : 'message-empty',
    analysisPayload: JSON.stringify({
      textLength: spokenText?.length ?? 0,
      containsMention: spokenText?.includes('@') ?? false,
      containsEmoji: /\p{Extended_Pictographic}/u.test(spokenText ?? ''),
    }),
  };
}
