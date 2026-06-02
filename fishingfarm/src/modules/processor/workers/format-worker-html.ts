const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const getTagName = (token: string) => {
  const match = token.match(/^<\/?\s*([a-z0-9-]+)/i);
  return match?.[1]?.toLowerCase() ?? '';
};

const isClosingTag = (token: string) => /^<\//.test(token);
const isComment = (token: string) => /^<!--/.test(token);
const isSelfClosingTag = (token: string) => /\/>$/.test(token);
const isOpeningTag = (token: string) =>
  /^<[a-z]/i.test(token) &&
  !isClosingTag(token) &&
  !isComment(token) &&
  !isSelfClosingTag(token) &&
  !VOID_TAGS.has(getTagName(token));

export const formatWorkerHtml = (html: string) => {
  const tokens = html.match(/<[^>]+>|[^<]+/g);

  if (!tokens) {
    return html;
  }

  const lines: string[] = [];
  let indentLevel = 0;

  for (const token of tokens) {
    const value = token.trim();

    if (!value) {
      continue;
    }

    if (isClosingTag(value)) {
      indentLevel = Math.max(0, indentLevel - 1);
    }

    lines.push(`${'  '.repeat(indentLevel)}${value}`);

    if (isOpeningTag(value)) {
      indentLevel += 1;
    }
  }

  return lines.join('\n');
};
