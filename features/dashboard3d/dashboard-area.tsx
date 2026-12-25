"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { readDashboardStates, sendCoffee, sendMedia, type CoffeeCommand, type DashboardState, type MediaCommand } from '@/lib/dashboard-states';
import { commandStatus, subscribeCommands, detachCommand, executeCommand, reconcileCommand, acknowledgeCommand, type CommandStatus } from '@/lib/dashboard-command-coordinator';
import { readDashboardAnchors, subscribeDashboardModel, type DashboardAnchor } from '@/lib/dashboard-model-storage';
import { lampEntity } from '@/lib/dashboard-anchors';
import { readSceneInfo, type SceneInfo } from '@/lib/dashboard-scene';
import { assignLamp, linkLamps, syncDashboardModel } from '@/lib/dashboard-sync';
import { withDashboardModelLock } from '@/lib/dashboard-model-lock';
import { useDashboardModel } from './use-dashboard-model';
import { useDashboardSync } from './use-dashboard-sync';
import { Button } from '@/components/ui/button';
import './dashboard.css';
const ModelViewer = lazy(() => import('./model-viewer'));
const ApartmentStage = lazy(() => import('./apartment-stage'));
const unconfirmed = 'Steuerung nicht bestätigt; möglicherweise ausgeführt. Bitte Zustände aktualisieren.';

export function DashboardArea({ onSettings }: { onSettings: () => void }) {
  const { snapshot, error: storageError, loading } = useDashboardModel();
  const file = snapshot?.file ?? null, version = snapshot?.version ?? null;
  const sync = useDashboardSync();
  // undefined while the file is read, null for a model without prepared rooms.
  const [scene, setScene] = useState<{file:File; info:SceneInfo | null} | null>(null);
  useEffect(() => { let active = true; if (file) file.arrayBuffer().then(buffer => { if (active) setScene({file, info:readSceneInfo(buffer)}); }).catch(() => { if (active) setScene({file, info:null}); }); return () => { active = false; }; }, [file]);
  const info = scene?.file === file ? scene?.info : undefined;
  const [queue, setQueue] = useState<string[]>([]);
  const [states, setStates] = useState<DashboardState[] | null>(null);
  const [status, setStatus] = useState('Zustände werden geladen …');
  const [anchors, setAnchors] = useState<DashboardAnchor[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [selected, setSelected] = useState('');
  const [anchorError, setAnchorError] = useState('');
  const generation = useRef(0);
  const activeRead = useRef<AbortController | null>(null);
  const locked = useRef(false);
  const blocked = useRef(false);
  const [blockedVisible, setBlockedVisible] = useState(false);
  const reconciling = useRef(false);
  const mounted = useRef(false);
  const activeToken = useRef<string | null>(null);
  const [coordinator, setCoordinator] = useState<CommandStatus>('unavailable');
  const [review, setReview] = useState<{token:string | null; entity:string | null; states:DashboardState[]} | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);
  const [pending, setPending] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    function update() {
      const current = commandStatus(); setCoordinator(current);
      if (current !== 'idle' && !activeToken.current) {
        generation.current++; activeRead.current?.abort(); blocked.current = true; setBlockedVisible(true); setStates(null); setReview(null);
        setStatus(current === 'unavailable' ? 'Steuerung nicht verfügbar; Browserspeicher und Web Locks prüfen.' : unconfirmed);
      } else if (current === 'idle' && blocked.current && !reconciling.current) {
        blocked.current = false; setBlockedVisible(false); setStates(null); setReview(null); setStatus('Zustände werden geladen …'); setRefresh(value => value + 1);
      }
    }
    const unsubscribe = subscribeCommands(update); update();
    return () => { unsubscribe(); if (activeToken.current) detachCommand(activeToken.current); };
  }, []);
  useEffect(() => {
    let active = true; let read = 0;
    function refresh() {
      const current = ++read;
      if (!version || !file) { setAnchors([]); return; }
      readDashboardAnchors(version).then(items => { if (active && current === read) { setAnchors(items); setAnchorError(''); } }).catch(() => { if (active && current === read) { setAnchors([]); setAnchorError('Zuordnungen konnten nicht gelesen werden.'); } });
    }
    const unsubscribe = subscribeDashboardModel(refresh); refresh();
    return () => { active = false; unsubscribe(); };
  }, [version, file]);
  useEffect(() => {
    mounted.current = true;
    let active = true; let controller: AbortController | null = null; let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => { generation.current++; controller?.abort(); if (timer) clearTimeout(timer); timer = null; };
    const update = () => {
      stop(); if (!active || document.hidden) { setStates(null); setReview(null); if (blocked.current) { reconciling.current = false; setStatus(unconfirmed); } else setStatus('Zustände pausiert.'); return; }
      if (locked.current || (blocked.current && !reconciling.current)) return;
      const id = ++generation.current; controller = new AbortController(); const signal = controller.signal;
      activeRead.current = controller;
      const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
      const reviewing = reconciling.current;
      const read = reviewing ? reconcileCommand(async () => { const result = await readDashboardStates(fetch, requestSignal); if (requestSignal.aborted || id !== generation.current || document.hidden) throw new Error('Reconciliation superseded'); return result; }) : readDashboardStates(fetch, requestSignal).then(result => ({result,token:null,entity:null}));
      read.then(snapshot => { if (active && !requestSignal.aborted && id === generation.current) { reconciling.current = false; if (reviewing) { setReview({token:snapshot.token,entity:snapshot.entity,states:snapshot.result}); setStatus(unconfirmed); } else { blocked.current = false; setBlockedVisible(false); setStates(snapshot.result); setStatus(''); } } }).catch(() => { if (active && !signal.aborted && id === generation.current) { reconciling.current = false; setReview(null); setStates(null); setStatus(blocked.current ? `${unconfirmed} Home Assistant ist nicht verfügbar.` : 'Home Assistant ist nicht verfügbar.'); } }).finally(() => { if (active && !signal.aborted && !blocked.current && id === generation.current) timer = setTimeout(update, 15000); });
    };
    document.addEventListener('visibilitychange', update); update();
    return () => { active = false; mounted.current = false; stop(); document.removeEventListener('visibilitychange', update); };
  }, [refresh]);
  // A running coffee machine changes within seconds, everything else can wait for the regular reading.
  const pouring = !!states?.some(item => /^sensor\.[a-z0-9_]+_status$/.test(item.entity_id) && ['Brewing', 'Pouring Water', 'Steaming'].includes(item.state));
  useEffect(() => { if (!pouring) return; const timer = setInterval(() => { if (!locked.current && !blocked.current && !document.hidden) setRefresh(value => value + 1); }, 4000); return () => clearInterval(timer); }, [pouring]);
  const lights = (states ?? []).filter(item => item.controllable === true && lampEntity.test(item.entity_id));
  const visible = anchors.map(anchor => { const state = lights.find(item => item.entity_id === anchor.entity_id); return {...anchor, state:state?.state ?? 'unknown', brightness:state?.brightness, can_dim:state?.can_dim}; });
  const pendingLamps = useMemo(() => queue.length ? queue : pending ? [pending] : [], [queue, pending]);
  // A room is switched lamp by lamp. Each command is confirmed on its own, and
  // the first unconfirmed one stops the rest.
  async function switchLamps(entities: string[], on: boolean) {
    if (queue.length) return;
    setQueue(entities);
    try { for (let i = 0; i < entities.length; i++) { setQueue(entities.slice(i)); if (lights.find(item => item.entity_id === entities[i])?.state !== (on ? 'off' : 'on')) continue; if (!await control(entities[i])) break; } }
    finally { if (mounted.current) setQueue([]); }
  }
  async function dimLamps(entities: string[], value: number) {
    if (queue.length) return;
    setQueue(entities);
    try { for (let i = 0; i < entities.length; i++) { setQueue(entities.slice(i)); const item = lights.find(light => light.entity_id === entities[i]); if (item?.state !== 'on' || item.brightness === value) continue; if (!await control(entities[i], value)) break; } }
    finally { if (mounted.current) setQueue([]); }
  }
  async function control(entity: string, requestedBrightness?: number): Promise<boolean> {
    const item = lights.find(light => light.entity_id === entity);
    if (assigning || locked.current || blocked.current || coordinator !== 'idle' || !item || (item.state !== 'on' && item.state !== 'off') || !anchors.some(anchor => anchor.entity_id === entity) || document.hidden) return false;
    if (requestedBrightness !== undefined && (item.state !== 'on' || item.can_dim !== true || item.brightness === undefined || !Number.isInteger(requestedBrightness) || requestedBrightness < 1 || requestedBrightness > 255 || requestedBrightness === item.brightness)) return false;
    const anchor = anchors.find(value => value.entity_id === entity);
    if (!version || !anchor) return false;
    const action = requestedBrightness !== undefined ? 'on' : item.state === 'on' ? 'off' : 'on';
    locked.current = true; const token = crypto.randomUUID(); activeToken.current = token; generation.current++; activeRead.current?.abort(); setPending(entity); setStatus('');
    try {
      await executeCommand(token, async () => {
      const dispatched = await withDashboardModelLock(async () => {
      if (!mounted.current || document.hidden) throw new Error('View changed');
      const currentAnchors = await readDashboardAnchors(version);
      if (!currentAnchors.some(value => value.entity_id === entity && value.position.every((coordinate,index) => coordinate === anchor.position[index]))) throw new Error('Anchor changed');
      const current = (await readDashboardStates(fetch, AbortSignal.timeout(8000))).find(state => state.entity_id === entity);
      if (!mounted.current || document.hidden || !current?.controllable || current.state !== item.state || (requestedBrightness !== undefined && (current.can_dim !== true || current.brightness !== item.brightness))) throw new Error('State changed');
      return {response:fetch('/api/home-assistant/control', {method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'}, body:JSON.stringify({entity_id:entity, action, ...(requestedBrightness !== undefined ? {brightness:requestedBrightness} : {})}), signal:AbortSignal.timeout(12000)})};
      });
      const response = await dispatched.response;
      if (!response.ok) throw new Error('Unconfirmed');
      const result: unknown = await response.json();
      if (!result || typeof result !== 'object' || !('entity_id' in result) || result.entity_id !== entity || !('state' in result) || result.state !== action) throw new Error('Unconfirmed');
      const brightness = 'brightness' in result && typeof result.brightness === 'number' && Number.isInteger(result.brightness) && result.brightness >= 1 && result.brightness <= 255 ? result.brightness : undefined;
      if (requestedBrightness !== undefined && brightness !== requestedBrightness) throw new Error('Unconfirmed');
      if (!mounted.current || document.hidden) throw new Error('View changed while command was pending');
      setStates(previous => previous?.map(state => state.entity_id === entity ? {...state,state:action,brightness} : state) ?? null);
      }, entity);
      return true;
    } catch {
      blocked.current = true;
      if (mounted.current) { setBlockedVisible(true); setStates(previous => previous?.map(state => state.entity_id === entity ? {...state,state:'unknown',brightness:undefined} : state) ?? null); setStatus(unconfirmed); }
      return false;
    } finally {
      if (activeToken.current === token) activeToken.current = null;
      locked.current = false;
      if (mounted.current) { setPending(''); if (!blocked.current) setRefresh(value => value + 1); }
    }
  }
  async function runMedia(command: MediaCommand): Promise<boolean> {
    try {
      const next = await sendMedia(command); if (!mounted.current) return true;
      setStates(previous => previous?.map(state => state.entity_id === next.entity_id ? next : state) ?? null);
      if (!locked.current) setRefresh(value => value + 1);
      return true;
    } catch { return false; }
  }
  async function runCoffee(command: CoffeeCommand): Promise<string | null> {
    const error = await sendCoffee(command);
    if (mounted.current && !locked.current) setRefresh(value => value + 1);
    return error;
  }
  async function place(position: [number, number, number] | null) {
    if (!version || !selected || (position ? !lights.some(item => item.entity_id === selected && (item.state === 'on' || item.state === 'off')) : !anchors.some(item => item.entity_id === selected))) return;
    try { await assignLamp(version, selected, position && {position}); setAnchorError(''); if (position) setSelected(''); }
    catch { setAnchorError('Zuordnung nicht gespeichert. Modell oder Browserspeicher prüfen.'); }
  }
  async function acceptRisk() {
    if (!review || acknowledging || reconciling.current || document.hidden) return;
    setAcknowledging(true); reconciling.current = true;
    try {
      await acknowledgeCommand(review.token);
      if (!mounted.current) return;
      blocked.current = false; setBlockedVisible(false); setReview(null); setStates(null); setStatus('Zustände werden geladen …'); setRefresh(value => value + 1);
    } catch { if (mounted.current) { setReview(null); setStatus(`${unconfirmed} Bitte erneut prüfen.`); } }
    finally { reconciling.current = false; if (mounted.current) setAcknowledging(false); }
  }
  const notice = (status || anchorError) && <div className={`dashboard3d-notice${!file ? ' dashboard3d-notice-inline' : ''}`} role="status">{status && <span>{status}</span>}{anchorError && <span> {anchorError}</span>}{blockedVisible && <button type="button" onClick={() => { setReview(null); reconciling.current = true; setStates(null); setStatus(`${unconfirmed} Zustände werden geladen …`); setRefresh(value => value + 1); }}>Zustände aktualisieren</button>}{review && <div><p>Momentaufnahme – der Befehl kann später noch ausgeführt werden. Der angezeigte Zustand ist keine Abschlussbestätigung.</p>{(review.entity ? [review.entity] : review.states.filter(state => state.controllable && lampEntity.test(state.entity_id)).map(state => state.entity_id)).map(entity => { const item = review.states.find(state => state.entity_id === entity && state.controllable); return <p key={entity}>{entity}: {item?.state === 'on' ? 'Ein' : item?.state === 'off' ? 'Aus' : 'Nicht verfügbar'}</p>; })}{!review.entity && <p>Das betroffene Gerät ist nicht bekannt; bitte den Zustand selbst prüfen.</p>}<button type="button" disabled={acknowledging} onClick={() => void acceptRisk()}>Risiko verstanden – Steuerung freigeben</button></div>}</div>;
  const sharedHint = file && sync.status === 'differs' && <div className="dashboard3d-notice" role="status"><span>Für alle Geräte ist ein anderes Modell gespeichert.</span> <button type="button" disabled={sync.progress !== null} onClick={() => void syncDashboardModel(true)}>{sync.progress === null ? 'Gemeinsames Modell laden' : `Wird geladen, ${Math.round(sync.progress * 100)} %`}</button></div>;
  return <section className="dashboard3d">
    {(!file && blockedVisible) && notice}
    {storageError && <p role="alert">Der Modellspeicher ist nicht verfügbar.</p>}
    {loading || (!file && (sync.status === 'checking' || sync.progress !== null)) || (file && info === undefined) ? <p className="dashboard3d-loading" role="status">{sync.progress === null ? 'Modell wird geladen …' : `Modell wird übertragen, ${Math.round(sync.progress * 100)} %`}</p> : file && info ? <div className="dashboard3d-stage"><Suspense fallback={<p className="dashboard3d-loading" role="status">3D-Ansicht wird geladen …</p>}>
      <ApartmentStage file={file} info={info} anchors={anchors} states={states} pending={pendingLamps} blocked={blockedVisible || coordinator === 'unavailable' || (coordinator !== 'idle' && !pendingLamps.length)} notice={notice || sharedHint} onSettings={onSettings} onMedia={runMedia} onCoffee={runCoffee}
        onSwitch={(entities, on) => void switchLamps(entities, on)} onBrightness={(entities, value) => void dimLamps(entities, value)}
        onLink={async (entity, partner, name) => { if (!version) return false; try { await linkLamps(version, entity, partner, name); return true; } catch { return false; } }}
        onAssign={async (entity, spot, name) => { if (!version) return false; try { await assignLamp(version, entity, spot && {position:spot.position, spot:spot.id, ...(name ? {name} : {})}); return true; } catch { return false; } }} />
    </Suspense></div> : !file ? <div className="settings-card"><h1>3D Zuhause</h1>{!storageError && <p>Noch kein Modell gespeichert.</p>}<Button type="button" onClick={onSettings}>Zu den Einstellungen</Button></div> : <div className="dashboard3d-stage">
      <Suspense fallback={<p role="status">3D-Ansicht wird geladen …</p>}><ModelViewer file={file} anchors={visible} placing={assigning && !!selected && lights.some(item => item.entity_id === selected && (item.state === 'on' || item.state === 'off'))} assigning={assigning} pending={pending} blocked={blockedVisible || coordinator === 'unavailable' || (coordinator !== 'idle' && !pending)} onToggle={entity => void control(entity)} onBrightness={(entity, value) => void control(entity, value)} onPlace={place} /></Suspense>
      <div className="dashboard3d-top">
        <button type="button" onClick={onSettings}>3D-Modell verwalten</button>
        <button type="button" onClick={() => { setAssigning(value => !value); setSelected(''); }}>Lampen zuordnen</button>
      </div>
      {assigning && <div className="dashboard3d-assignment"><p>Lampe wählen und auf ihre Position im Modell tippen. Zuordnungen bleiben nur in diesem Browser.</p><label>Lampe auswählen <select aria-label="Lampe auswählen" value={selected} onChange={event => setSelected(event.target.value)}><option value="">Bitte wählen</option>{Array.from(new Set([...lights.map(item => item.entity_id), ...anchors.map(item => item.entity_id)])).map(id => <option key={id} value={id}>{id}</option>)}</select></label>{selected && <button type="button" onClick={() => void place(null)}>Zuordnung entfernen</button>}</div>}
      {notice || sharedHint}
    </div>}
  </section>;
}