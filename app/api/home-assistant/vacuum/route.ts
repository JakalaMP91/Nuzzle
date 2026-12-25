import { env } from 'cloudflare:workers';
import { householdIdentity } from '@/lib/household-auth';
import { handleVacuumControl, handleVacuumRead } from '@/lib/home-assistant-vacuum';

export const dynamic = 'force-dynamic';
export function GET(request: Request) { return handleVacuumRead(request, env, householdIdentity); }
export function POST(request: Request) { return handleVacuumControl(request, env, householdIdentity); }
