import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { apiClient, request } from '../lib/api';
import type { operations, components } from '../../../contract/generated/schema';
import { queryKeys } from './queryKeys';
import { waitForAuditLogMock } from '../mocks/browser';

export type ListAuditLogsParams = operations['listAuditLogs']['parameters']['query'];
export type AuditLogEntry = components['schemas']['AuditLogEntry'];

function readPreviewTotal(contentRange: string | null, rowCount: number, limit: number): number | null {
  if (rowCount === 0) return contentRange === '*/0' ? 0 : null;
  const range = /^0-(\d+)\/(\d+)$/.exec(contentRange ?? '');
  // Static mock metadata can advertise a range that disagrees with the returned page.
  if (!range || rowCount > limit || Number(range[1]) !== rowCount - 1) return null;
  const total = Number(range[2]);
  return Number.isSafeInteger(total) && total >= rowCount ? total : null;
}

export function useAuditLogs(
  params?: ListAuditLogsParams,
  options?: Omit<UseQueryOptions<AuditLogEntry[], Error>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    queryKey: queryKeys.auditLogs(params as Record<string, unknown>),
    queryFn: async (): Promise<AuditLogEntry[]> => {
      await waitForAuditLogMock();
      const result = await request(
        apiClient.GET('/rest/v1/audit_log_entries', {
          params: {
            query: params,
          },
        })
      );
      return (result ?? []) as AuditLogEntry[];
    },
    ...options,
  });
}

export interface AuditLogPage {
  entries: AuditLogEntry[];
  total: number;
}

export function useAuditLogPage(limit: number, offset: number, search = '') {
  const term = search.trim();
  // Escape the literal regex first, then quote it for PostgREST's OR parser.
  const pattern = term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  const operand = `"${pattern.replace(/[\\"]/g, '\\$&')}"`;
  const filter = term ? `(action.imatch.${operand},entity_type.imatch.${operand})` : undefined;
  const params = { limit, offset, order: 'created_at.desc,id.asc', or: filter } as const;
  return useQuery({
    queryKey: [...queryKeys.auditLogs(params), 'counted-page'] as const,
    queryFn: async (): Promise<AuditLogPage> => {
      await waitForAuditLogMock();
      let contentRange: string | null = null;
      const entries = (await request<AuditLogEntry[]>(apiClient.GET('/rest/v1/audit_log_entries', {
        params: { query: params, header: { Prefer: 'count=exact' } },
      }).then(result => {
        contentRange = result.response.headers.get('Content-Range');
        return result;
      }))) ?? [];
      // Accept count metadata only when it describes this exact page. Some mock
      // servers return a static Content-Range unrelated to the requested slice.
      const range = /^((\d+)-(\d+)|\*)\/(\d+)$/.exec(contentRange ?? '');
      // When a full page has missing or inconsistent metadata, expose at least
      // one additional item so pagination can still advance to older entries.
      const fallbackTotal = entries.length === limit ? offset + limit + 1 : offset + entries.length;
      let total: number;
      if (range?.[1] === '*' && entries.length === 0) {
        const reportedTotal = Number(range[4]);
        total = Number.isSafeInteger(reportedTotal) && reportedTotal <= offset
          ? reportedTotal
          : offset;
      } else if (range?.[2] !== undefined && range[3] !== undefined) {
        const start = Number(range[2]);
        const end = Number(range[3]);
        const reportedTotal = Number(range[4]);
        const consistent = start === offset && end - start + 1 === entries.length &&
          end < reportedTotal && reportedTotal >= offset + entries.length;
        total = consistent ? reportedTotal : fallbackTotal;
      } else {
        // This is a lower-bound total; never walk the full audit table just to
        // manufacture an exact count when the server omits/reports bad metadata.
        total = fallbackTotal;
      }
      return { entries, total };
    },
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1].or === filter ? previousData : undefined,
  });
}

/** Request the exact count on the same first-page request used for the Dashboard preview. */
export function useAuditLogPreview(limit: number) {
  const params = { limit, order: 'created_at.desc,id.asc' } as const;
  return useQuery({
    queryKey: [...queryKeys.auditLogs(params), 'preview-with-count'],
    queryFn: async () => {
      await waitForAuditLogMock();
      let contentRange: string | null = null;
      const entries = (await request<AuditLogEntry[]>(apiClient.GET('/rest/v1/audit_log_entries', {
        params: { query: params, header: { Prefer: 'count=exact' } },
      }).then(result => {
        contentRange = result.response.headers.get('Content-Range');
        return result;
      }))) ?? [];

      return { entries, total: readPreviewTotal(contentRange, entries.length, limit) };
    },
  });
}
