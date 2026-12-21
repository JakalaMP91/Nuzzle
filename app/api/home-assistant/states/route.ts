import { env } from "cloudflare:workers";
import { householdIdentity } from "@/lib/household-auth";
import { handleHomeAssistantStates } from "@/lib/home-assistant";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleHomeAssistantStates(request, env, householdIdentity);
}
