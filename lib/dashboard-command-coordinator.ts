const key = 'nuzzle-dashboard-command-v1';
const eventName = 'nuzzle-dashboard-command-changed';
const lockName = 'nuzzle-dashboard-command';
type CommandRecord = { token:string; detached:boolean; state:'pending'|'uncertain'; entity?:string };
export type CommandStatus = 'idle' | 'pending' | 'uncertain' | 'unavailable';
export class CommandBusyError extends Error {}

function readRecord(): CommandRecord | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const value:unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || !('token' in value) || typeof value.token !== 'string' || !('detached' in value) || typeof value.detached !== 'boolean' || !('state' in value) || (value.state !== 'pending' && value.state !== 'uncertain') || ('entity' in value && (typeof value.entity !== 'string' || !/^(light|switch)\.[a-z0-9_]+$/.test(value.entity)))) throw new Error('Invalid command state');
  return value as CommandRecord;
}
function writeRecord(record:CommandRecord | null) {
  if (record) localStorage.setItem(key,JSON.stringify(record)); else localStorage.removeItem(key);
  window.dispatchEvent(new Event(eventName));
}
export function commandStatus(): CommandStatus {
  try { if (!navigator.locks) return 'unavailable'; return readRecord()?.state ?? 'idle'; } catch { return 'unavailable'; }
}
export function subscribeCommands(callback:()=>void):()=>void {
  const storage = (event:StorageEvent) => { if (event.key === key || event.key === null) callback(); };
  window.addEventListener(eventName,callback);window.addEventListener('storage',storage);
  return () => {window.removeEventListener(eventName,callback);window.removeEventListener('storage',storage);};
}
export function detachCommand(token:string):void {
  try { const record=readRecord();if(record?.token === token && record.state === 'pending') writeRecord({...record,detached:true}); } catch { /* Leave any surviving record in place. */ }
}
export async function executeCommand<T>(token:string, operation:()=>Promise<T>, entity?:string):Promise<T> {
  if (entity !== undefined && !/^(light|switch)\.[a-z0-9_]+$/.test(entity)) throw new Error('Invalid entity');
  if (!navigator.locks) throw new CommandBusyError('Command lock unavailable');
  return navigator.locks.request(lockName,{ifAvailable:true},async lock => {
    if (!lock || readRecord()) throw new CommandBusyError('A command needs reconciliation');
    writeRecord({token,detached:false,state:'pending',...(entity ? {entity} : {})});
    try {
      const result=await operation();
      const record=readRecord();
      if (record?.token === token) writeRecord(record.detached ? {...record,state:'uncertain'} : null);
      return result;
    } catch (error) {
      const record=readRecord();
      if (record?.token === token) writeRecord({...record,state:'uncertain'});
      throw error;
    }
  });
}
export async function reconcileCommand<T>(operation:()=>Promise<T>):Promise<{result:T; token:string | null; entity:string | null}> {
  if (!navigator.locks) throw new CommandBusyError('Command lock unavailable');
  return navigator.locks.request(lockName,{ifAvailable:true},async lock => {
    if (!lock) throw new CommandBusyError('Command still pending');
    const record=readRecord();
    const result=await operation();
    const current=readRecord();
    if (current?.token !== record?.token) throw new CommandBusyError('Command changed during review');
    return {result, token:record?.token ?? null, entity:record?.entity ?? null};
  });
}
export async function acknowledgeCommand(token:string | null):Promise<void> {
  if (!navigator.locks) throw new CommandBusyError('Command lock unavailable');
  return navigator.locks.request(lockName,{ifAvailable:true},async lock => {
    if (!lock) throw new CommandBusyError('Command still pending');
    const record = readRecord();
    if ((record?.token ?? null) !== token) throw new CommandBusyError('Command changed after review');
    if (record) writeRecord(null);
  });
}
