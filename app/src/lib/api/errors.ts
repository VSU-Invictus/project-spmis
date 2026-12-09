export interface ApiErrorShape {
  code: string;
  message: string;
  details: string | null;
  hint: string | null;
  status?: number;
}

export class ApiRequestError extends Error {
  readonly code: string;
  readonly details: string | null;
  readonly hint: string | null;
  readonly status?: number;

  constructor(error: ApiErrorShape) {
    super(error.message);
    this.name = 'ApiRequestError';
    this.code = error.code;
    this.details = error.details;
    this.hint = error.hint;
    this.status = error.status;
  }
}

export function formatReferencedEntityDeleteError(error: unknown, entityLabel: string): Error {
  if (
    !(error instanceof ApiRequestError)
    || error.code !== '23503'
    || error.hint === 'FACULTY_SELF_DELETE_FORBIDDEN'
  ) {
    return error instanceof Error ? error : new Error(`Unable to remove ${entityLabel.toLowerCase()}.`);
  }

  const entity = entityLabel.toLowerCase();
  return new ApiRequestError({
    code: error.code,
    message: `Cannot remove this ${entity} because it is still referenced by other records.`,
    details: null,
    hint: `Remove or reassign related records before removing this ${entity}.`,
    status: error.status,
  });
}

export function formatDuplicateStudentIdError(error: unknown, fallbackMessage: string): Error {
  if (!(error instanceof ApiRequestError) || error.code !== '23505') {
    return error instanceof Error ? error : new Error(fallbackMessage);
  }

  const raw = `${error.message} ${error.details ?? ''}`.toLowerCase();
  if (
    raw.includes('approval_queue_items_pending_student_id_uidx')
    || raw.includes('pending registration application')
  ) {
    return new ApiRequestError({
      code: error.code,
      message: 'A pending registration application for this Student ID already exists.',
      details: null,
      hint: 'Wait for or decide the existing application in the queue, or enter a different Student ID.',
      status: error.status,
    });
  }

  return new ApiRequestError({
    code: error.code,
    message: 'A student with this Student ID already exists.',
    details: null,
    hint: 'Enter a unique Student ID number.',
    status: error.status,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function normalizeApiError(error: unknown, status?: number): ApiErrorShape {
  const payload = isRecord(error) && isRecord(error.error) ? error.error : error;

  if (isRecord(payload)) {
    return {
      code: nullableString(payload.code) ?? `HTTP_${status ?? 'UNKNOWN'}`,
      message: nullableString(payload.message) ?? 'The API request failed.',
      details: nullableString(payload.details),
      hint: nullableString(payload.hint),
      status,
    };
  }

  if (error instanceof Error) {
    return {
      code: `HTTP_${status ?? 'UNKNOWN'}`,
      message: error.message,
      details: null,
      hint: null,
      status,
    };
  }

  return {
    code: `HTTP_${status ?? 'UNKNOWN'}`,
    message: typeof error === 'string' ? error : 'The API request failed.',
    details: null,
    hint: null,
    status,
  };
}

export function throwApiError(error: unknown, status?: number): never {
  throw new ApiRequestError(normalizeApiError(error, status));
}
