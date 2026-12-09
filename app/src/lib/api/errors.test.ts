import { describe, expect, it } from 'vitest';
import { ApiRequestError, formatDuplicateStudentIdError, formatReferencedEntityDeleteError } from './errors';

describe('formatReferencedEntityDeleteError', () => {
  it('shows a friendly message for foreign-key conflicts', () => {
    const error = new ApiRequestError({
      code: '23503',
      message: 'update or delete violates a foreign key constraint',
      details: 'Key is still referenced.',
      hint: null,
      status: 409,
    });

    const formatted = formatReferencedEntityDeleteError(error, 'Faculty');

    expect(formatted).toMatchObject({
      code: '23503',
      message: 'Cannot remove this faculty because it is still referenced by other records.',
      details: null,
      hint: 'Remove or reassign related records before removing this faculty.',
      status: 409,
    });
  });

  it('preserves the faculty self-delete error and its specific hint', () => {
    const error = new ApiRequestError({
      code: '23503',
      message: 'Administrators cannot delete their own active profile.',
      details: null,
      hint: 'FACULTY_SELF_DELETE_FORBIDDEN',
      status: 409,
    });

    expect(formatReferencedEntityDeleteError(error, 'Faculty')).toBe(error);
  });
});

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
    expect((formatted as ApiRequestError).hint).toContain('existing application');
  });

  it('formats roster conflict with pending registration trigger errors distinctly', () => {
    const raw = new ApiRequestError({
      code: '23505',
      message: 'A pending registration application for this Student ID already exists.',
      details: null,
      hint: null,
      status: 409,
    });

    const formatted = formatDuplicateStudentIdError(raw, 'Unable to save student.');
    expect(formatted).toBeInstanceOf(ApiRequestError);
    expect(formatted.message).toBe('A pending registration application for this Student ID already exists.');
    expect((formatted as ApiRequestError).hint).toContain('existing application');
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
