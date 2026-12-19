// The endpoint stays secret; the digest only links one device and one attempt.
export async function pushAttemptId(endpoint: string, key: string, attemptedAt: number): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([endpoint, key, attemptedAt]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
