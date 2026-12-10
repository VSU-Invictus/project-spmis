import { useEffect, useState } from 'react';
import { AppShell } from '../../components/navigation/AppShell';
import {
  TableContainer,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableRowSkeleton,
  useMinimumLoadingDuration,
  EmptyState,
  Badge,
  type BadgeVariant,
  Button,
  Input,
  getAllowedPageSizes,
  TablePaginationFooter,
} from '../../components/ui';
import { useAuditLogPage } from '../../hooks/useAuditLogs';
import { useFacultyProfilesByIds } from '../../hooks/useFacultyList';

const entityBadges = new Map<string, BadgeVariant>([
  ['application', 'rose'],
  ['department', 'purple'],
  ['faculty', 'info'],
  ['faculty_profile', 'info'],
  ['program', 'cyan'],
  ['review', 'success'],
  ['student', 'amber'],
]);

const AUDIT_SEARCH_DEBOUNCE_MS = 250;

export function AdminAuditLogPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, AUDIT_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { data, isPending, isFetching, isPlaceholderData, isError, error, refetch } =
    useAuditLogPage(pageSize, (page - 1) * pageSize, debouncedSearch);
  const auditLogs = data?.entries;
  const isLoading = useMinimumLoadingDuration(isPending && data === undefined);
  const actorIds = [...new Set(auditLogs?.flatMap(log =>
    log.actor_role !== 'system' && log.actor_id ? [log.actor_id] : [],
  ))];
  const actorProfiles = useFacultyProfilesByIds(actorIds);
  const profileById = new Map(actorProfiles.data?.map(profile => [profile.id, profile.full_name.trim()]));
  const actorLabels = new Map(actorIds.map(id => {
    const fullName = actorProfiles.isSuccess ? profileById.get(id) : undefined;
    return [id, fullName || (actorProfiles.isPending ? 'Loading actor…' : 'Actor unavailable')];
  }));

  function refreshAuditLogs() {
    void refetch();
    if (actorIds.length > 0) {
      void actorProfiles.refetch({ cancelRefetch: false });
    }
  }

  useEffect(() => {
    if (!data || isPlaceholderData) return;
    const allowedPageSizes = getAllowedPageSizes(data.total);
    const maxPageSize = allowedPageSizes[allowedPageSizes.length - 1];
    if (pageSize > maxPageSize) {
      setPageSize(maxPageSize);
      setPage(1);
    }
  }, [data, isPlaceholderData, pageSize]);

  return (
    <AppShell
      role="admin"
      activeNavKey="audit-log"
      breadcrumb="Admin Portal / System Audit Logs"
    >
      <div className="admin-page-intro-layout" style={{ paddingBottom: '8px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ flex: '1 1 260px', maxWidth: '400px', minWidth: 0 }}>
            <h1 className="ui-page-title" style={{ margin: '0 0 12px 0' }}>
              Audit Log
            </h1>
            <div className="controls-container">
              <div className="search-wrapper">
                <svg className="search-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                <Input
                  className="search-input"
                  type="search"
                  aria-label="Search by action or entity type"
                  placeholder="Search by action or entity type..."
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </div>
          <Button variant="secondary" disabled={isLoading || isFetching} onClick={refreshAuditLogs}>
            Refresh Audit Logs
          </Button>
        </div>

        {isError && (
          <div
            role="alert"
            style={{
              padding: '12px 16px',
              backgroundColor: 'var(--destructive-subtle, #fee2e2)',
              border: '1px solid var(--destructive, #ef4444)',
              borderRadius: 'var(--radius-md, 8px)',
              color: 'var(--destructive, #b91c1c)',
              fontSize: '14px',
            }}
          >
            <strong>Prism Mock Error:</strong> {error?.message}
          </div>
        )}

        <TableContainer className="admin-audit-table">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead style={{ width: '180px' }}>Timestamp (UTC)</TableHead>
                <TableHead style={{ width: '120px' }}>Performed By</TableHead>
                <TableHead style={{ width: '180px' }}>Action</TableHead>
                <TableHead style={{ width: '140px' }}>Entity Type</TableHead>
                <TableHead className="ui-table-heading-center">Event Metadata</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody aria-busy={isLoading || undefined} style={{ fontWeight: 'var(--font-weight-medium)' }}>
              {isLoading && (
                <>
                  <TableRowSkeleton columns={5} />
                  <TableRowSkeleton columns={5} />
                  <TableRowSkeleton columns={5} />
                  <TableRowSkeleton columns={5} />
                  <TableRowSkeleton columns={5} />
                </>
              )}

              {!isLoading && !isError && auditLogs?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} style={{ padding: '36px 0', textAlign: 'center' }}>
                    <EmptyState
                      title={debouncedSearch.trim() ? 'No matching audit entries' : 'No audit entries found'}
                      description={debouncedSearch.trim()
                        ? 'Try a different action or entity type.'
                        : 'System activity and moderation events will be recorded here.'}
                    />
                  </TableCell>
                </TableRow>
              )}

              {!isLoading &&
                auditLogs?.map((log) => (
                  <TableRow key={log.id} className="table-fade-in">
                    <TableCell>
                      {new Date(log.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell style={{ overflowWrap: 'anywhere' }}>
                      {log.actor_role === 'system' ? 'System' : (
                        <>
                          {(log.actor_id && actorLabels.get(log.actor_id)) || 'Actor unavailable'}
                          <small style={{ display: 'block', color: 'var(--muted-foreground)' }}>
                            {log.actor_role}
                          </small>
                        </>
                      )}
                    </TableCell>
                    <TableCell>
                      {log.action}
                    </TableCell>
                    <TableCell>
                      <Badge variant={entityBadges.get(log.entity_type) ?? 'neutral'}>
                        {log.entity_type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {log.metadata ? JSON.stringify(log.metadata) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePaginationFooter
          currentPage={page}
          totalPages={Math.max(1, Math.ceil((data?.total ?? 0) / pageSize))}
          totalEntries={data?.total ?? 0}
          pageSize={pageSize}
          onPageSizeChange={size => { setPageSize(size); setPage(1); }}
          onPageChange={setPage}
          isLoading={isLoading || isPlaceholderData}
          entityName="audit entries"
          singularEntityName="audit entry"
        />
      </div>
    </AppShell>
  );
}

