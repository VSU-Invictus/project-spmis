// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useMinimumLoadingDuration } from './Skeleton';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('renders immediately when mounted with cached data', () => {
  const { result } = renderHook(() => useMinimumLoadingDuration(false, 420));
  expect(result.current).toBe(false);
});

it.each([true, false])('holds a real load for the minimum duration (loading on mount: %s)', startsLoading => {
  vi.useFakeTimers();
  const { result, rerender } = renderHook(
    ({ loading }) => useMinimumLoadingDuration(loading, 420),
    { initialProps: { loading: startsLoading } },
  );
  if (!startsLoading) {
    act(() => vi.advanceTimersByTime(1000));
    rerender({ loading: true });
  }
  expect(result.current).toBe(true);

  act(() => vi.advanceTimersByTime(100));
  rerender({ loading: false });
  act(() => vi.advanceTimersByTime(319));
  expect(result.current).toBe(true);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toBe(false);
});
