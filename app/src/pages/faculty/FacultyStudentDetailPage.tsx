import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { AppShell } from '../../components/navigation/AppShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardSkeleton,
  useMinimumLoadingDuration,
  EmptyState,
  Modal,
  TagCluster,
  Toast,
} from '../../components/ui';
import {
  ReviewDocumentView,
  ReviewFormModal,
  formatShortProgramName,
  getTagBadgeVariant,
} from '../../components/reviews';
import { useSession } from '../../context/SessionContext';
import {
  usePrograms,
  useReviewRevisions,
  useSetReviewStatus,
  useStudentById,
  useStudentReviews,
  type Review,
} from '../../hooks';
import { ApiRequestError } from '../../lib/api';
import './FacultyStudentDetailPage.css';

const studentIdSchema = z.uuid();
const slowLoadingDelay = 8000;
const RAW_POSTGRES_UUID_SYNTAX_PATTERN = /invalid input syntax for type uuid/i;

function isStudentNotFoundOrInvalidUuidError(error: Error | null): boolean {
  if (!error) return false;
  if (error instanceof ApiRequestError) {
    if (error.code === '22P02' || error.code === 'PGRST116' || error.code === 'NOT_FOUND') {
      return true;
    }
    if (error.status === 404) {
      return true;
    }
    if (error.details && RAW_POSTGRES_UUID_SYNTAX_PATTERN.test(error.details)) {
      return true;
    }
  }
  return RAW_POSTGRES_UUID_SYNTAX_PATTERN.test(error.message);
}

function shouldRetryRead(failureCount: number, error: Error) {
  const status = error instanceof ApiRequestError ? error.status : undefined;
  const isTransient = status === undefined || status === 408 || status === 429 || status >= 500;
  return isTransient && failureCount < 1;
}

function useSlowLoading(studentId: string | undefined, isLoading: boolean) {
  const [slowStudentId, setSlowStudentId] = useState<string>();

  useEffect(() => {
    setSlowStudentId(undefined);
    if (!studentId || !isLoading) return;
    const timer = window.setTimeout(() => setSlowStudentId(studentId), slowLoadingDelay);
    return () => window.clearTimeout(timer);
  }, [studentId, isLoading]);

  return isLoading && studentId !== undefined && slowStudentId === studentId;
}

function formatIsoDate(value?: string | null): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildAiReviewSummary(
  fullName: string,
  activeReviews: Review[],
  activeTags: string[]
): string {
  if (activeReviews.length === 0) {
    return `No active faculty reviews are currently available to synthesize for ${fullName}.`;
  }

  const tagSummary =
    activeTags.length > 0
      ? `highlighting ${activeTags.join(', ')}`
      : 'covering recent academic coursework and collaboration';
  const departments = [
    ...new Set(
      activeReviews
        .map((review) => review.author_department_name?.trim())
        .filter((dept): dept is string => Boolean(dept))
    ),
  ];
  const deptPhrase =
    departments.length > 0
      ? `Contributors from ${departments.join(' and ')}`
      : 'Contributing faculty members';

  return `${fullName} demonstrates consistent strengths across ${activeReviews.length} attributed active ${activeReviews.length === 1 ? 'review' : 'reviews'}, ${tagSummary}. ${deptPhrase} note dependable progress, thoughtful execution, and constructive engagement across these areas.`;
}

function ReviewRevisionsSection({ reviewId }: { reviewId: string }) {
  const { data: revisions, isPending, isError } = useReviewRevisions({
    review_id: `eq.${reviewId}`,
    order: 'edited_at.desc,id.asc',
  });

  const revisionCount = revisions?.length ?? 0;

  return (
    <details style={{ marginTop: '6px' }}>
      <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 500, color: 'var(--muted-foreground)' }}>
        Edit history ({isPending ? '…' : revisionCount})
      </summary>
      <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '12px', paddingLeft: '12px', borderLeft: '2px solid var(--border)' }}>
        {isPending && <small className="muted">Loading edit history…</small>}
        {isError && (
          <small style={{ color: 'var(--destructive)' }}>
            Unable to load edit history. Please try again later.
          </small>
        )}
        {!isPending && !isError && revisionCount === 0 && (
          <p className="muted" style={{ margin: 0, fontSize: '13px' }}>
            This review has not been edited.
          </p>
        )}
        {!isPending &&
          revisions?.map((rev) => (
            <div key={rev.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <small className="muted">
                Previous version · {formatIsoDate(rev.edited_at)}
              </small>
              <ReviewDocumentView
                document={rev.body_document_snapshot}
                fallbackText={rev.body_text_snapshot}
              />
              {rev.tags_snapshot && (
                <small className="muted">
                  Tags: {rev.tags_snapshot.length > 0 ? rev.tags_snapshot.join(', ') : 'None'}
                </small>
              )}
            </div>
          ))}
      </div>
    </details>
  );
}

export function FacultyStudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { profile } = useSession();

  const isNewReviewRoute = location.pathname.endsWith('/new-review');
  const isActiveFaculty = profile?.role === 'faculty' && profile?.status === 'active';
  const studentId = studentIdSchema.safeParse(id).data;
  const studentsPath = profile?.role === 'admin' ? '/admin/students' : '/faculty/students';
  const [editingReview, setEditingReview] = useState<Review | null>(null);
  const [deletingReview, setDeletingReview] = useState<Review | null>(null);
  const [openKebabId, setOpenKebabId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{
    code?: string;
    message: string;
    details?: string | null;
    hint?: string | null;
  } | null>(null);

  const handleCloseReviewModal = useCallback(() => {
    setEditingReview(null);
    if (isNewReviewRoute && id) {
      navigate(`/faculty/students/${id}`, { replace: true });
    }
  }, [isNewReviewRoute, id, navigate]);

  const handleCloseDeleteModal = useCallback(() => {
    setDeletingReview(null);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const handleDocumentClick = () => setOpenKebabId(null);
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);

  const canLoadStudent = Boolean(studentId) && (!isNewReviewRoute || isActiveFaculty);
  const studentQuery = useStudentById(studentId, {
    enabled: canLoadStudent,
    retry: shouldRetryRead,
  });
  const { data: student } = studentQuery;
  const isStudentLoading = useMinimumLoadingDuration(studentQuery.isLoading);
  const isStudentSlow = useSlowLoading(studentId, studentQuery.isLoading);

  const { data: programs, isPending: isProgramsPending } = usePrograms(undefined, {
    enabled: canLoadStudent,
  });

  const reviewsQuery = useStudentReviews(
    studentId
      ? {
          student_id: `eq.${studentId}`,
          order: 'created_at.desc,id.asc',
        }
      : undefined,
    {
      enabled: Boolean(studentId) && !isNewReviewRoute,
      retry: shouldRetryRead,
    }
  );
  const { data: reviews } = reviewsQuery;
  const isReviewsLoading = useMinimumLoadingDuration(reviewsQuery.isLoading);
  const isReviewsSlow = useSlowLoading(studentId, reviewsQuery.isLoading);

  const setReviewStatusMutation = useSetReviewStatus({
    onSuccess: (result) => {
      setActionError(null);
      setDeletingReview(null);
      if (result.status === 'hidden') {
        setToastMessage('Review hidden from public roster.');
      } else if (result.status === 'active') {
        setToastMessage('Review restored to active view.');
      } else if (result.status === 'deleted') {
        setToastMessage('Review deleted successfully!');
      }
    },
    onError: (err) => {
      if (isStudentNotFoundOrInvalidUuidError(err)) {
        setActionError({
          message: 'Unable to update this review because the record reference is invalid or no longer available.',
          hint: 'Refresh the page and try again.',
        });
      } else if (err instanceof ApiRequestError) {
        setActionError({
          code: err.code,
          message: err.message,
          details: err.details,
          hint: err.hint,
        });
      } else {
        setActionError({ message: err.message });
      }
    },
  });

  const visibleReviews = useMemo(() => {
    if (!reviews) return [];
    return reviews.filter(
      (review) =>
        review.status === 'active' ||
        (review.status === 'hidden' && isActiveFaculty && review.owner_id === profile?.id)
    );
  }, [reviews, isActiveFaculty, profile?.id]);

  const activeReviews = useMemo(
    () => visibleReviews.filter((review) => review.status === 'active'),
    [visibleReviews]
  );

  const activeTags = useMemo(() => {
    const cleaned = activeReviews
      .flatMap((review) => review.tags ?? [])
      .map((tag) => tag.trim())
      .filter((tag) => Boolean(tag) && tag.toLowerCase() !== 'string');
    return [...new Set(cleaned)];
  }, [activeReviews]);

  const fullName = useMemo(() => {
    if (!student) return 'Student';
    return [student.first_name, student.middle_name, student.last_name]
      .filter(Boolean)
      .join(' ');
  }, [student]);

  const programName = useMemo(() => {
    if (!student) return 'N/A';
    if (isProgramsPending) return 'Loading…';
    const matched = programs?.find((prog) => prog.id === student.program_id);
    return matched?.name ? formatShortProgramName(matched.name) : 'Unknown program';
  }, [student, programs, isProgramsPending]);

  let studentFeedback = null;
  if (!studentId) {
    studentFeedback = (
      <EmptyState
        title="Invalid student link"
        description="Go back to the student directory and open the profile from there."
      />
    );
  } else if (studentQuery.isError && isStudentNotFoundOrInvalidUuidError(studentQuery.error)) {
    studentFeedback = (
      <EmptyState
        title="Student not found"
        description="This student record could not be found or the link is invalid. Return to the student directory to select a valid student."
      />
    );
  } else if (studentQuery.isError) {
    studentFeedback = (
      <EmptyState
        role="alert"
        title="Unable to load student profile"
        description="Try loading the profile again or return to the student directory."
        action={<Button onClick={() => void studentQuery.refetch()}>Retry profile</Button>}
      />
    );
  } else if (studentQuery.isPending && studentQuery.isPaused) {
    studentFeedback = (
      <Alert title="Waiting for a connection" description="The student profile will load when your connection returns." />
    );
  } else if (isStudentSlow) {
    studentFeedback = (
      <Alert title="Student profile is taking longer than expected" description="You can keep waiting or return to the student directory." />
    );
  } else if (isStudentLoading) {
    studentFeedback = (
      <div role="status" aria-label="Loading student profile">
        <CardSkeleton />
      </div>
    );
  } else if (studentQuery.isSuccess && !student) {
    studentFeedback = (
      <EmptyState title="Student unavailable" description="This student record is missing or unavailable to your account." />
    );
  }

  if (isNewReviewRoute) {
    if (!isActiveFaculty) {
      return <Navigate to={studentId ? `/faculty/students/${studentId}` : studentsPath} replace />;
    }

    return (
      <AppShell
        role={profile?.role === 'admin' ? 'admin' : 'faculty'}
        activeNavKey="students"
        breadcrumb="Faculty Portal / New Review"
      >
        <div style={{ padding: '8px 0', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Link
            to={student ? `/faculty/students/${student.id}` : studentsPath}
            data-student-link
            className="ui-link-neutral back-link"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', width: 'fit-content', fontSize: '13px' }}
          >
            <span className="arrow-left">&larr;</span> {student ? 'Back to student' : 'Back to students'}
          </Link>

          <div className="header">
            <div>
              <h1 id="review-page-title" className="ui-heading-1">
                Write a review
              </h1>
              <p id="review-page-subtitle" style={{ margin: '4px 0 0 0', color: 'var(--muted-foreground)', fontSize: '14px' }}>
                Share an assessment grounded in your work with this student.
              </p>
            </div>
          </div>

          {studentFeedback}

          {student && !isStudentLoading && (
            <ReviewFormModal
              isOpen
              asPage
              onClose={handleCloseReviewModal}
              mode="create"
              studentId={student.id}
              studentName={fullName}
              studentIdNumber={student.student_id_number}
              studentProgram={programName}
              contributorName={profile?.full_name || profile?.email || 'Faculty Member'}
              onSuccess={(msg) => setToastMessage(msg)}
            />
          )}
        </div>

        <Toast id="student-detail-toast" message={toastMessage} />
      </AppShell>
    );
  }

  return (
    <AppShell
      role={profile?.role === 'admin' ? 'admin' : 'faculty'}
      activeNavKey="students"
      breadcrumb="Faculty Portal / Student Detail"
    >
      <div style={{ padding: '8px 0', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <Link
          to={studentsPath}
          className="ui-link-neutral back-link"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', width: 'fit-content', fontSize: '13px' }}
        >
          <span className="arrow-left">&larr;</span> Back to students
        </Link>

        <div
          className="header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 700, margin: '0 0 4px 0' }}>
              Student Information &amp; Reviews
            </h1>
            <p style={{ margin: 0, color: 'var(--muted-foreground)', fontSize: '14px' }}>
              Student information and attributed faculty reviews.
            </p>
          </div>
          {isActiveFaculty && student && (
            <Button
              id="new-review-link"
              variant="primary"
              onClick={() => {
                setActionError(null);
                navigate(`/faculty/students/${student.id}/new-review`);
              }}
            >
              Write review
            </Button>
          )}
        </div>

        {actionError && (
          <div
            role="alert"
            style={{
              padding: '12px 16px',
              backgroundColor: 'var(--color-status-danger-subtle, rgba(239, 68, 68, 0.12))',
              border: '1px solid var(--color-status-danger, #ef4444)',
              borderRadius: 'var(--radius-md, 8px)',
              color: 'var(--color-status-danger, #ef4444)',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {actionError.code && <Badge variant="destructive">{actionError.code}</Badge>}
              <strong>{actionError.message}</strong>
            </div>
            {actionError.details && <div style={{ marginTop: '4px' }}>{actionError.details}</div>}
            {actionError.hint && <div style={{ marginTop: '4px', fontWeight: 600 }}>Hint: {actionError.hint}</div>}
          </div>
        )}

        {studentFeedback}

        {student && !isStudentLoading && (
          <>
            {/* Basic Information Card */}
            <section className="ui-card basic-info-card" aria-label="Basic Information">
              <div className="basic-info-header">
                <span className="basic-info-title">BASIC INFORMATION</span>
              </div>
              <dl className="basic-info-grid">
                <div className="basic-info-col">
                  <dt className="basic-info-label">FULL NAME</dt>
                  <dd className="basic-info-value" data-student-name>
                    {fullName}
                  </dd>
                </div>
                <div className="basic-info-col">
                  <dt className="basic-info-label">STUDENT ID</dt>
                  <dd className="basic-info-value" data-student-id>
                    {student.student_id_number}
                  </dd>
                </div>
                <div className="basic-info-col">
                  <dt className="basic-info-label">PROGRAM</dt>
                  <dd className="basic-info-value" data-student-program>
                    {programName}
                  </dd>
                </div>
                <div className="basic-info-col">
                  <dt className="basic-info-label">STATUS</dt>
                  <dd className="basic-info-value" data-student-status>
                    <Badge variant="success">Active</Badge>
                  </dd>
                </div>
                <div className="basic-info-col">
                  <dt className="basic-info-label">REVIEW TAGS</dt>
                  <dd className="basic-info-value" data-student-tags>
                    {reviewsQuery.isSuccess && activeTags.length > 0 && (
                      <TagCluster
                        maxVisible={2}
                        tags={activeTags.map((tag) => ({
                          label: tag,
                          variant: getTagBadgeVariant(tag),
                        }))}
                      />
                    )}
                    {reviewsQuery.isSuccess && activeTags.length === 0 && (
                      <Badge variant="neutral">
                        {activeReviews.length > 0 ? 'No review tags' : 'No active reviews'}
                      </Badge>
                    )}
                    {!reviewsQuery.isSuccess && (
                      <span className="muted">See visible reviews below.</span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>

            {reviewsQuery.isSuccess && (
              <section className="ui-card ai-summary-card" aria-labelledby="ai-summary-title">
                <div className="ai-summary-header">
                  <div className="ai-summary-heading">
                    <span className="ai-summary-icon" aria-hidden="true">
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                        <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
                      </svg>
                    </span>
                    <h2 className="ai-summary-title" id="ai-summary-title">
                      AI Review Summary
                    </h2>
                  </div>
                  <Badge variant="purple" className="ai-summary-badge">
                    AI-generated
                  </Badge>
                </div>
                <p className="ai-summary-text">
                  {buildAiReviewSummary(fullName, activeReviews, activeTags)}
                </p>
                <p className="ai-summary-meta">
                  Generated from <span data-ai-review-count data-testid="ai-review-count">{activeReviews.length}</span> active {activeReviews.length === 1 ? 'review' : 'reviews'}. Hidden and deleted reviews are excluded.
                </p>
              </section>
            )}

            {/* Visible Reviews Section */}
            <div
              className="between"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '8px' }}
            >
              <h2 style={{ margin: 0, fontSize: '18px' }}>Visible reviews</h2>
              <small>Active reviews + your own hidden reviews</small>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              Reviews reflect their contributors’ assessments. Only the author can edit, hide, unhide, or delete a review.
            </p>

            <section id="reviews" aria-label="Student reviews">
              {reviewsQuery.isError && (
                <EmptyState
                  role="alert"
                  title="Unable to load reviews"
                  description="Try loading the reviews again."
                  action={<Button onClick={() => void reviewsQuery.refetch()}>Retry reviews</Button>}
                />
              )}

              {reviewsQuery.isPending && reviewsQuery.isPaused && (
                <Alert title="Reviews are waiting for a connection" description="Reviews will load when your connection returns." />
              )}

              {isReviewsSlow && (
                <Alert title="Reviews are taking longer than expected" description="You can keep viewing the student profile while they load." />
              )}

              {!reviewsQuery.isError && !reviewsQuery.isPaused && !isReviewsSlow && isReviewsLoading && (
                <div role="status" aria-label="Loading reviews">
                  <CardSkeleton />
                  <CardSkeleton />
                </div>
              )}

              {reviewsQuery.isSuccess && !isReviewsLoading && visibleReviews.length === 0 && (
                <Card className="empty" style={{ padding: '24px', textAlign: 'center' }}>
                  No visible reviews yet. Be the first to write one.
                </Card>
              )}

              {!isReviewsLoading &&
                visibleReviews.map((review) => {
                  const isOwner = isActiveFaculty && review.owner_id === profile?.id;
                  const isHidden = review.status === 'hidden';
                  const isKebabOpen = openKebabId === review.id;

                  return (
                    <article
                      key={review.id}
                      className={`ui-card review ${isHidden ? 'hidden-review' : ''}`.trim()}
                      data-testid={`review-card-${review.id}`}
                    >
                      <div
                        className="between"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}
                      >
                        <div>
                          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>
                            {review.author_name || 'Faculty Member'}
                            {isOwner ? ' · You' : ''}
                          </h3>
                          <small>
                            {review.author_department_name || 'Department'} ·{' '}
                            {formatIsoDate(review.created_at)}
                          </small>
                        </div>

                        <div className="review-header-right">
                          {isHidden && isOwner ? (
                            <Badge variant="neutral">Hidden · Only you</Badge>
                          ) : (
                            <Badge variant="success">Active</Badge>
                          )}

                          {isOwner && (
                            <div className="ui-dropdown-menu-container">
                              <button
                                type="button"
                                className="ui-btn-kebab"
                                aria-label="Review options"
                                aria-haspopup="true"
                                aria-expanded={isKebabOpen}
                                title="Review options"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenKebabId((prev) => (prev === review.id ? null : review.id));
                                }}
                              >
                                <svg
                                  width="16"
                                  height="16"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <circle cx="12" cy="12" r="1.5" />
                                  <circle cx="19" cy="12" r="1.5" />
                                  <circle cx="5" cy="12" r="1.5" />
                                </svg>
                              </button>
                              <div
                                className="ui-kebab-menu"
                                role="menu"
                                hidden={!isKebabOpen}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="ui-kebab-item ui-kebab-item--primary"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenKebabId(null);
                                    setActionError(null);
                                    setEditingReview(review);
                                  }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M12 20h9" />
                                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                  </svg>
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="ui-kebab-item"
                                  role="menuitem"
                                  disabled={setReviewStatusMutation.isPending}
                                  onClick={() => {
                                    setOpenKebabId(null);
                                    setActionError(null);
                                    setReviewStatusMutation.mutate({
                                      id: review.id,
                                      body: {
                                        action: isHidden ? 'unhide' : 'hide',
                                      },
                                    });
                                  }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    {isHidden ? (
                                      <>
                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                        <circle cx="12" cy="12" r="3" />
                                      </>
                                    ) : (
                                      <>
                                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                        <line x1="1" y1="1" x2="23" y2="23" />
                                      </>
                                    )}
                                  </svg>
                                  <span>{isHidden ? 'Unhide' : 'Hide'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="ui-kebab-item ui-kebab-item--danger"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenKebabId(null);
                                    setActionError(null);
                                    setDeletingReview(review);
                                  }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <polyline points="3 6 5 6 21 6" />
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  </svg>
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <ReviewDocumentView
                        document={review.body_document}
                        fallbackText={review.body_text}
                      />

                      {review.tags && review.tags.length > 0 && (
                        <div className="review-tags">
                          {review.tags.map((tag) => (
                            <Badge key={tag} variant={getTagBadgeVariant(tag)}>
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}

                      {review.attachments && review.attachments.length > 0 && (
                        <div
                          className="review-attachments"
                          aria-label="Attachment metadata"
                          style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}
                        >
                          {review.attachments.map((att) => (
                            <Badge key={att.id} variant="neutral">
                              📎 {att.mime_type} · {(att.size_bytes / 1024).toFixed(1)} KB
                            </Badge>
                          ))}
                        </div>
                      )}

                      <ReviewRevisionsSection reviewId={review.id} />
                    </article>
                  );
                })}
            </section>
          </>
        )}
      </div>

      {/* Edit Review Modal */}
      {student && editingReview && (
        <ReviewFormModal
          isOpen={Boolean(editingReview)}
          onClose={handleCloseReviewModal}
          mode="edit"
          studentId={student.id}
          studentName={fullName}
          studentIdNumber={student.student_id_number}
          studentProgram={programName}
          contributorName={profile?.full_name || profile?.email || 'Faculty Member'}
          initialReview={editingReview}
          onSuccess={(msg) => setToastMessage(msg)}
        />
      )}

      {/* Design System Delete Review Confirmation Modal */}
      <Modal
        isOpen={Boolean(deletingReview)}
        onClose={handleCloseDeleteModal}
        size="sm"
        className="delete-review-modal"
        title="Delete Review"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Alert
            variant="warning"
            title="Confirm Delete Decision"
            description="This action cannot be undone. The review will disappear from the portal, including your own view. Use Hide if you want to restore visibility later."
          />
          <div className="modal-actions-confirm">
            <Button
              type="button"
              variant="primary"
              className="modal-submit"
              disabled={setReviewStatusMutation.isPending}
              onClick={() => {
                if (!deletingReview) return;
                setReviewStatusMutation.mutate({
                  id: deletingReview.id,
                  body: { action: 'delete' },
                });
              }}
            >
              {setReviewStatusMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Design System Toast Notification */}
      <Toast id="student-detail-toast" message={toastMessage} />
    </AppShell>
  );
}
