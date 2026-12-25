"use client";
import { useEffect, useSyncExternalStore } from 'react';
import { subscribeSync, syncDashboardModel, syncState, type SyncState } from '@/lib/dashboard-sync';

const initial: SyncState = { status: 'checking', progress: null };
export function useDashboardSync(): SyncState {
  useEffect(() => {
    const check = () => { if (!document.hidden) void syncDashboardModel(); };
    check(); document.addEventListener('visibilitychange', check); window.addEventListener('online', check);
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('online', check); };
  }, []);
  return useSyncExternalStore(subscribeSync, syncState, () => initial);
}
