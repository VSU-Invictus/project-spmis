import { describe, expect, it } from 'vitest';
import { ApiRequestError, formatDuplicateStudentIdError } from './errors';

describe('formatDuplicateStudentIdError', () => {
  it('formats student_profiles duplicate key errors into a friendly message', () => {
    const raw = new ApiRequestError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "student_profiles_student_id_number_normalized_uidx"',
      details: 'Key (lower(btrim(student_id_number)))=(24-1-00101) already exists.',
      hint: null,
      status: 409,
    });

    const formatted = formatDuplicateStudentIdError(raw, 'Unable to save student.');
    expect(formatted).toBeInstanceOf(ApiRequestError);
    expect(formatted.message).toBe('A student with this Student ID already exists.');
    expect((formatted as ApiRequestError).hint).toBe('Enter a unique Student ID number.');
  });

  it('formats pending registration duplicate key errors distinctly', () => {
    const raw = new ApiRequestError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "approval_queue_items_pending_student_id_uidx"',
      details: null,
      hint: null,
      status: 409,
    });

    const formatted = formatDuplicateStudentIdError(raw, 'Unable to submit.');
    expect(formatted).toBeInstanceOf(ApiRequestError);
    expect(formatted.message).toBe('A pending registration application for this Student ID already exists.');
    expect((formatted as ApiRequestError).hint).toContain('Wait for the existing application');
  });

  it('passes non-23505 errors through unchanged', () => {
    const raw = new ApiRequestError({
      code: '42501',
      message: 'Permission denied.',
      details: null,
      hint: null,
      status: 403,
    });

    expect(formatDuplicateStudentIdError(raw, 'Fallback')).toBe(raw);
  });
});
