import { env } from "cloudflare:workers";
import { householdIdentity, sameOrigin } from "@/lib/household-auth";
import { createDiaryService, diaryPersonForEmail } from "@/lib/diary-service";
import { handleDiaryAssist } from "@/lib/diary-assist-service";
import { readAiModels } from "@/lib/ai-models";
import { transcribeGerman } from "@/lib/ai-speech";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleDiaryAssist(request, {
    sameOrigin,
    identify: async req => diaryPersonForEmail(await householdIdentity(req),env.NEST_COMMENT_AUTHORS),
    snapshot: (req,person) => createDiaryService({db:env.DB, identify:async () => person}).GET(req),
    key: process.env.GEMINI_API_KEY,
    savantKey: process.env.SUBQ_API_KEY,
    models: person => readAiModels(env.DB, person),
    transcribe: env.AI && (audio => transcribeGerman(env.AI!, audio)),
    send: fetch,
  });
}
