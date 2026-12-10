import { assertEquals } from 'https://deno.land/std@0.224.0/assert/assert_equals.ts';
import {
  buildChatPrompt,
  buildReviewContext,
  extractMentionedStudentIds,
  mergeReviewContextItems,
} from './chat-context.ts';
import { reidentifyText } from './deidentify.ts';

const STUDENT_A = '40000000-0000-4000-8000-000000000001';
const STUDENT_B = '40000000-0000-4000-8000-000000000002';

Deno.test('extractMentionedStudentIds returns unique lowercase UUIDs and skips REDACTED', () => {
  const ids = extractMentionedStudentIds([
    `Who is {{STUDENT:${STUDENT_A.toUpperCase()}}}?`,
    `Compare {{STUDENT:${STUDENT_A}}} with {{STUDENT:REDACTED}} and {{STUDENT:${STUDENT_B}}}.`,
  ]);
  assertEquals(ids, [STUDENT_A, STUDENT_B]);
});

Deno.test('mergeReviewContextItems deduplicates by review_id and respects limit', () => {
  const merged = mergeReviewContextItems(
    [{ review_id: 'r1', student_id: STUDENT_A, deidentified_text: 'Direct match' }],
    [
      { review_id: 'r1', student_id: STUDENT_A, deidentified_text: 'Duplicate match' },
      { review_id: 'r2', student_id: STUDENT_B, deidentified_text: 'Second match' },
      { review_id: 'r3', student_id: STUDENT_B, deidentified_text: 'Third match' },
    ],
    2,
  );
  assertEquals(merged.map((item) => item.review_id), ['r1', 'r2']);
  assertEquals(merged[0].deidentified_text, 'Direct match');
});

Deno.test('buildReviewContext attaches anonymized student token header even for pronoun-only reviews', () => {
  const context = buildReviewContext([
    {
      review_id: 'r1',
      student_id: STUDENT_A,
      deidentified_text: 'He is very smart and top of the class.',
    },
    {
      review_id: 'r2',
      student_id: null,
      deidentified_text: 'Strong collaborator in lab projects.',
    },
  ]);

  assertEquals(
    context,
    `[Review 1]\nStudent: {{STUDENT:${STUDENT_A}}}\nHe is very smart and top of the class.\n\n[Review 2]\nStrong collaborator in lab projects.`,
  );
});

Deno.test('buildChatPrompt instructs model to cite student tokens and round-trips through reidentifyText', () => {
  const context = buildReviewContext([
    {
      review_id: 'r1',
      student_id: STUDENT_A,
      deidentified_text: 'He is very smart and top of the class.',
    },
  ]);
  const prompt = buildChatPrompt(context, [], 'Who is the smartest student?');
  assertEquals(
    prompt.includes('Always refer to students using their {{STUDENT:<uuid>}} token from the review header instead of "[Review N]".'),
    true,
  );
  assertEquals(prompt.includes(`Student: {{STUDENT:${STUDENT_A}}}`), true);

  const restored = reidentifyText(
    `Based on the reviews, {{STUDENT:${STUDENT_A}}} is described as smart and top of the class.`,
    [{
      id: STUDENT_A,
      first_name: 'Maria',
      middle_name: null,
      last_name: 'Santos',
      student_id_number: 'TEST-001',
      program_name: 'BS Computer Science',
    }],
  );
  assertEquals(
    restored,
    'Based on the reviews, Maria Santos (TEST-001, BS Computer Science) is described as smart and top of the class.',
  );
});
