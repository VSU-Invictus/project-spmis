import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { apiClient, request } from '../lib/api';
import type { operations, components } from '../../../contract/generated/schema';
import { queryKeys } from './queryKeys';
import { countedPage } from '../lib/api/countedPage';

export type ListFacultyParams = operations['listFaculty']['parameters']['query'];
export type FacultyListItem = components['schemas']['FacultyProfile'];

function facultyListQuery(params?: ListFacultyParams) {
  return {
    queryKey: queryKeys.facultyProfiles(params as Record<string, unknown>),
    queryFn: async (): Promise<FacultyListItem[]> => {
      const result = await request(
        apiClient.GET('/rest/v1/faculty_profiles', { params: { query: params } }),
      );
      return result ?? [];
    },
  };
}

export function useFacultyList(
  params?: ListFacultyParams,
  options?: Omit<UseQueryOptions<FacultyListItem[], Error>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({ ...facultyListQuery(params), ...options });
}

export function useFacultyProfilesByIds(ids: readonly string[]) {
  const uniqueSorted = [...new Set(ids)].sort();
  const idFilter = uniqueSorted.length > 0 ? `in.(${uniqueSorted.join(',')})` : undefined;
  return useQuery({
    ...facultyListQuery(idFilter ? { id: idFilter } : undefined),
    enabled: uniqueSorted.length > 0,
  });
}

/** Counted roster variant; shares the operation prefix used by mutation invalidation. */
export function useFacultyPage(params: ListFacultyParams) {
  return useQuery({
    queryKey: [...queryKeys.facultyProfiles(params as Record<string, unknown>), 'counted-page'],
    queryFn: async (): Promise<{ faculty: FacultyListItem[]; total: number }> => {
      let contentRange: string | null = null;
      const faculty = await request<FacultyListItem[]>(apiClient.GET('/rest/v1/faculty_profiles', {
        params: { query: params, header: { Prefer: 'count=exact' } },
      }).then(result => {
        contentRange = result.response.headers.get('Content-Range');
        return result;
      }));
      const page = await countedPage(faculty ?? [], contentRange, params?.offset ?? 0, params?.limit ?? 20,
        async (offset, limit) => (await request(apiClient.GET('/rest/v1/faculty_profiles', {
          params: { query: { ...params, offset, limit, order: params?.order ?? 'created_at.desc,id.asc' } },
        }))) ?? []);
      return { faculty: page.records, total: page.total };
    },
  });
}
