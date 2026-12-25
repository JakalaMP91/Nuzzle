import { env } from 'cloudflare:workers';
import { householdIdentity } from '@/lib/household-auth';
import { handleMediaControl, handleMediaCover } from '@/lib/home-assistant-media';

export const dynamic = 'force-dynamic';
export function GET(request: Request) { return handleMediaCover(request, env, householdIdentity); }
export function POST(request: Request) { return handleMediaControl(request, env, householdIdentity); }
