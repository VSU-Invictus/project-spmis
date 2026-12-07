import { describe, expect, it } from 'vitest';
import { ApiRequestError, formatReferencedEntityDeleteError } from './errors';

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
