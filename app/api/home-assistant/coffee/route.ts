import { env } from 'cloudflare:workers';
import { householdIdentity } from '@/lib/household-auth';
import { handleCoffeeControl } from '@/lib/home-assistant-coffee';

export const dynamic = 'force-dynamic';
export function POST(request: Request) { return handleCoffeeControl(request, env, householdIdentity); }
