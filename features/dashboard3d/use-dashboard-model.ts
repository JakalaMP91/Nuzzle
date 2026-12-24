"use client";
import { useEffect, useState } from 'react';
import { readDashboardModel, subscribeDashboardModel, type ModelSnapshot } from '@/lib/dashboard-model-storage';

export function useDashboardModel() {
  const [snapshot, setSnapshot] = useState<ModelSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let generation = 0;
    function refresh() {
      const current = ++generation;
      readDashboardModel().then(value => {
        if (active && current === generation) {
          setSnapshot(previous => previous?.version === value.version ? previous : value);
          setError(false);
        }
      }).catch(() => { if (active && current === generation) setError(true); })
        .finally(() => { if (active && current === generation) setLoading(false); });
    }
    const unsubscribe = subscribeDashboardModel(refresh);
    refresh();
    return () => { active = false; unsubscribe(); };
  }, []);
  return {snapshot,error,loading};
}
