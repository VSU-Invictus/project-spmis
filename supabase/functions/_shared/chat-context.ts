export interface ChatReviewContextItem {
  review_id: string;
  student_id?: string | null;
  deidentified_text: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const STUDENT_TOKEN_UUID_RE =
  /\{\{STUDENT:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\}\}/gi;

export function extractMentionedStudentIds(texts: string[]): string[] {
  const seen = new Set<string>();
  for (const text of texts) {
    STUDENT_TOKEN_UUID_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = STUDENT_TOKEN_UUID_RE.exec(text)) !== null) {
      seen.add(match[1].toLowerCase());
    }
  }
  return [...seen];
}

export function mergeReviewContextItems(
  primary: ChatReviewContextItem[],
  secondary: ChatReviewContextItem[],
  limit = 8,
): ChatReviewContextItem[] {
  const seen = new Set<string>();
  const merged: ChatReviewContextItem[] = [];
  for (const item of [...primary, ...secondary]) {
    if (seen.has(item.review_id)) continue;
    seen.add(item.review_id);
    merged.push(item);
    if (merged.length >= limit) break;
  }
  return merged;
}

export function buildReviewContext(items: ChatReviewContextItem[]): string {
  return items.map((item, index) => {
    const header = item.student_id
      ? `[Review ${index + 1}]\nStudent: {{STUDENT:${item.student_id}}}`
      : `[Review ${index + 1}]`;
    return `${header}\n${item.deidentified_text}`;
  }).join('\n\n');
}

export function buildChatPrompt(
  context: string,
  safeHistory: ChatTurn[],
  safeMessage: string,
): string {
  return [
    'You are the SPMIS AI Chat Assistant. Answer only from the de-identified review context below.',
    'Do not invent facts. Always refer to students using their {{STUDENT:<uuid>}} token from the review header instead of "[Review N]".',
    `Review context:\n${context || '(No matching active reviews were found.)'}`,
    'Conversation:',
    ...safeHistory.map((turn) => `${turn.role}: ${turn.content}`),
    `user: ${safeMessage}`,
  ].join('\n');
}
