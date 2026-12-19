import { useEffect, useState } from "react";
import type { CommentAuthor } from "@/lib/household-identity";

export function useHouseholdIdentity(ready: boolean, taskDialog: boolean) {
  const [commentAuthor, setCommentAuthor] = useState<CommentAuthor | null>(null);
  const [identityChecking, setIdentityChecking] = useState(true);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    fetch("/api/household-identity", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => (response.ok ? ((await response.json()) as { author?: unknown }) : null))
      .then((result: { author?: unknown } | null) =>
        setCommentAuthor(result?.author === "PersonB" || result?.author === "PersonA" ? result.author : null),
      )
      .catch(() => {
        if (!controller.signal.aborted) setCommentAuthor(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIdentityChecking(false);
      });
    return () => controller.abort();
  }, [ready, taskDialog]);

  return { commentAuthor, identityChecking, setIdentityChecking };
}
