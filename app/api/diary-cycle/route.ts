import { env } from "cloudflare:workers";
import { householdIdentity } from "@/lib/household-auth";
import { diaryPersonForEmail } from "@/lib/diary-service";
import { createDiaryCycleService } from "@/lib/diary-cycle-service";

export const dynamic = "force-dynamic";
function service() {
  return createDiaryCycleService({
    db: env.DB,
    identify: async request => diaryPersonForEmail(await householdIdentity(request), env.NEST_COMMENT_AUTHORS),
  });
}
export function GET(request: Request) { return service().GET(request); }
export function POST(request: Request) { return service().POST(request); }
