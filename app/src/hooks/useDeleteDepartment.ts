import { useMutation, useQueryClient, type UseMutationOptions } from '@tanstack/react-query';
import { apiClient, request } from '../lib/api';
import { queryKeys } from './queryKeys';

export type DeleteDepartmentInput = string;

async function departmentExists(id: string): Promise<boolean> {
  const rows = await request(
    apiClient.GET('/rest/v1/departments', {
      params: { query: { id: `eq.${id}`, limit: 1 } },
    }),
  );
  return Boolean(rows?.length);
}

export function useDeleteDepartment(
  options?: Omit<UseMutationOptions<void, Error, DeleteDepartmentInput>, 'mutationFn'>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: async (id: DeleteDepartmentInput): Promise<void> => {
      if (!(await departmentExists(id))) {
        throw new Error('The department record was not found. Close this dialog and refresh the list.');
      }

      await request(
        apiClient.DELETE('/rest/v1/departments', {
          params: { query: { id: `eq.${id}` } },
        }),
      );

      if (await departmentExists(id)) {
        throw new Error('The department record could not be removed. Verify your permissions and refresh the list.');
      }
    },
    onSuccess: async (data, variables, onMutateResult, context) => {
      await Promise.all([queryKeys.departments(), queryKeys.searchStudents(), queryKeys.auditLogs(), queryKeys.facultyProfiles(), queryKeys.studentReviews()].map(([operationId]) =>
        queryClient.invalidateQueries({ queryKey: [operationId], refetchType: 'all' }),
      ));
      await options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
