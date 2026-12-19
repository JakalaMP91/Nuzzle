import { env } from "cloudflare:workers";
import { householdIdentity } from "@/lib/household-auth";
import { readHouseholdActivity } from "@/lib/household-activity";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!await householdIdentity(request)) return Response.json({ error: "Nicht angemeldet oder kein Zugriff." }, { status: 401, headers });
  if (!env.DB) return Response.json({ error: "Datenbank ist nicht eingerichtet." }, { status: 503, headers });
  const before = new URL(request.url).searchParams.get("before") ?? "9999-12-31";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(before)) return Response.json({ error: "Ungültiges Datum." }, { status: 400, headers });
  return Response.json(await readHouseholdActivity(env.DB, before), { headers });
}
