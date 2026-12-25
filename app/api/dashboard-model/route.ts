import { env } from 'cloudflare:workers';
import { createDashboardSyncService } from '@/lib/dashboard-sync-service';
import { householdIdentity } from '@/lib/household-auth';

export const dynamic = 'force-dynamic';
const service = () => createDashboardSyncService({ db: env.DB, identify: householdIdentity });
export function GET(request: Request) { return service().GET(request); }
export function PUT(request: Request) { return service().PUT(request); }
export function POST(request: Request) { return service().POST(request); }
