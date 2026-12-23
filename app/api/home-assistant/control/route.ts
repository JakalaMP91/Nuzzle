import { env } from 'cloudflare:workers';
import { householdIdentity } from '@/lib/household-auth';
import { handleLightControl } from '@/lib/home-assistant-control';

export const dynamic = 'force-dynamic';
export function POST(request: Request) { return handleLightControl(request, env, householdIdentity); }
