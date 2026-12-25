import { startCleaning, vacuumReadings, type VacuumConfig, type VacuumReadings } from './home-assistant-vacuum.ts';

// The robot itself knows only one job at a time. Further ones wait here and are sent by the
// minute schedule of the worker, so they also run while no device has the app open.
export type RobotJob = { action: 'start' | 'rooms'; rooms?: number[]; mode?: string; repeat?: number };
export type QueuedJob = { id: string; label: string; job: RobotJob };
/** current: job sent by the app or the queue that has not been seen running (seen = false) or not finished yet */
export type RobotQueue = { jobs: QueuedJob[]; hold: string | null; current: { label: string; sentAt: number; seen: boolean } | null; since: number };
export type QueueDb = Pick<D1Database, 'prepare'>;
export const queueLimit = 10;
const startLimit = 6 * 60_000, settle = 60_000;
// The robot stands in its station but is not ready for a new job.
const occupied = new Set(['washing_the_mop', 'going_to_wash_the_mop', 'emptying_the_bin', 'attaching_the_mop', 'detaching_the_mop', 'air_drying_stopping', 'updating', 'starting', 'docking']);

/** null where the table is missing: the queue is then simply not offered. */
export async function readQueue(db: QueueDb | undefined): Promise<{ queue: RobotQueue; revision: number } | null> {
  if (!db) return null;
  try {
    const row = await db.prepare('SELECT revision, content FROM robot_queue WHERE id=1').first<{ revision: number; content: string }>();
    return row ? { revision: row.revision, queue: JSON.parse(row.content) as RobotQueue } : null;
  } catch (error) { if (error instanceof Error && /no such table/i.test(error.message)) return null; throw error; }
}
async function write(db: QueueDb, revision: number, queue: RobotQueue, now: number): Promise<boolean> {
  return !!await db.prepare('UPDATE robot_queue SET content=?, revision=revision+1, updated_at=? WHERE id=1 AND revision=? RETURNING revision').bind(JSON.stringify(queue), now, revision).first();
}
/** change returns the new queue or null for "leave it"; it is repeated when someone else was faster. */
export async function changeQueue(db: QueueDb | undefined, change: (queue: RobotQueue) => RobotQueue | null, now = Date.now()): Promise<RobotQueue | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await readQueue(db); if (!row) return null;
    const next = change(row.queue); if (!next) return row.queue;
    if (await write(db!, row.revision, next, now)) return next;
  }
  throw new Error('Queue is busy');
}

/** What the schedule does next, given fresh readings. */
export function nextStep(queue: RobotQueue, robot: VacuumReadings, now: number): 'wait' | 'send' | RobotQueue {
  if (queue.hold || (!queue.jobs.length && !queue.current)) return 'wait';
  const { state, status, running } = robot;
  if (state === 'error') return queue.jobs.length ? { ...queue, current: null, hold: 'Angehalten, der Saugroboter meldet eine Störung.' } : { ...queue, current: null };
  // Washing the mop and recharging in between keep "running" on, so they never count as finished.
  if (running === true || state === 'cleaning') return queue.current && !queue.current.seen ? { ...queue, current: { ...queue.current, seen: true } } : 'wait';
  if (running === null || (state !== 'docked' && state !== 'idle') || occupied.has(status ?? '')) return 'wait';
  if (queue.current && !queue.current.seen) return now - queue.current.sentAt < startLimit ? 'wait' : { ...queue, current: null, hold: `„${queue.current.label}“ ist nicht gestartet.` };
  // Readings lag up to half a minute behind; a job queued just now may follow one that is only starting.
  if (now - queue.since < settle) return 'wait';
  return queue.jobs.length ? 'send' : { ...queue, current: null };
}

export async function runRobotQueue({ db, config, now = Date.now() }: { db?: QueueDb; config: VacuumConfig; now?: number }): Promise<void> {
  const row = await readQueue(db);
  if (!row || row.queue.hold || (!row.queue.jobs.length && !row.queue.current)) return;
  const robot = await vacuumReadings(config); if (!robot) return;
  const step = nextStep(row.queue, robot, now);
  if (step === 'wait') return;
  if (step !== 'send') { await write(db!, row.revision, step, now); return; }
  const [first, ...jobs] = row.queue.jobs;
  // Taken off before sending: a job is never sent twice, even when two runs overlap.
  if (!await write(db!, row.revision, { ...row.queue, jobs, current: { label: first.label, sentAt: now, seen: false } }, now)) return;
  const problem = await startCleaning(config, first.job);
  if (problem) await changeQueue(db, queue => ({ ...queue, current: null, jobs: problem.untouched ? [first, ...queue.jobs] : queue.jobs, hold: `„${first.label}“: ${problem.error}` }), now);
}
