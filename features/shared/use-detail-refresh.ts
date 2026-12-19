import { useRef } from "react";
import type { HouseholdData } from "@/lib/household-data";

export function useDetailRefresh(refresh: () => Promise<HouseholdData | null>) {
  const request = useRef(0);

  async function check(apply: (latest: HouseholdData | null) => void) {
    const current = ++request.current;
    const latest = await refresh();
    if (current === request.current) apply(latest);
  }

  function cancel() {
    request.current += 1;
  }

  return { check, cancel };
}

export type DetailRefresh = ReturnType<typeof useDetailRefresh>;
