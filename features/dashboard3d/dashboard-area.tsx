"use client";
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { readDashboardStates, type DashboardState } from '@/lib/dashboard-states';
import { useDashboardModel } from './use-dashboard-model';
import { Button } from '@/components/ui/button';
import './dashboard.css';
const ModelViewer = lazy(() => import('./model-viewer'));

export function DashboardArea({ onSettings }: { onSettings: () => void }) {
  const { snapshot, error: storageError, loading: loadingModel } = useDashboardModel();
  const file = snapshot?.file ?? null;
  const [expanded, setExpanded] = useState(false);
  const [states, setStates] = useState<DashboardState[] | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const readGeneration = useRef(0);
  const activeRead = useRef<AbortController | null>(null);
  const [brightness, setBrightness] = useState('128');
  async function control(item: DashboardState, action: 'on' | 'off', level?: number) {
    if (lock.current) return;
    readGeneration.current += 1;
    activeRead.current?.abort();
    lock.current = true; setPending(true); setError('');
    try {
      const response = await fetch('/api/home-assistant/control', { method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'}, body:JSON.stringify({entity_id:item.entity_id,action,...(level === undefined ? {} : {brightness:level})}), signal:AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error();
      const result: unknown = await response.json();
      if (!result || typeof result !== 'object' || !('entity_id' in result) || result.entity_id !== item.entity_id || !('state' in result) || result.state !== action || (level !== undefined && (!('brightness' in result) || result.brightness !== level))) throw new Error();
      const confirmed = action;
      const confirmedBrightness = 'brightness' in result && typeof result.brightness === 'number' && Number.isInteger(result.brightness) && result.brightness >= 1 && result.brightness <= 255 ? result.brightness : undefined;
      setStates(previous => previous?.map(entry => entry.entity_id === item.entity_id ? {...entry,state:confirmed,brightness:confirmedBrightness} : entry) ?? null);
    } catch { setStates(null); setError('Steuerung nicht bestätigt; möglicherweise ausgeführt. Bitte Zustände aktualisieren.'); }
    finally { lock.current = false; setPending(false); }
  }
  useEffect(() => {
    if (!expanded || lock.current) return;
    const controller = new AbortController();
    activeRead.current = controller;
    const generation = ++readGeneration.current;

    readDashboardStates(fetch, controller.signal).then(result => {
      if (!controller.signal.aborted && generation === readGeneration.current) { setStates(result); setError(''); }
    }).catch(() => {
      if (!controller.signal.aborted && generation === readGeneration.current) { setStates(null); setError('Home Assistant ist nicht verfügbar. Anmeldung und Einrichtung prüfen.'); }
    });
    return () => { controller.abort(); if (activeRead.current === controller) activeRead.current = null; };
  }, [refresh, expanded]);
  return <section className="dashboard3d">
    <div className="dashboard3d-layout"><div>
      {storageError && <p role="alert">Der Modellspeicher ist nicht verfügbar.</p>}
      {loadingModel ? <p role="status">Modell wird geladen …</p> : !file ? <div className="settings-card"><h1>3D Zuhause</h1>{!storageError && <p>Noch kein Modell gespeichert.</p>}<Button type="button" onClick={onSettings}>Zu den Einstellungen</Button></div> : <><Suspense fallback={<p role="status">3D-Ansicht wird geladen …</p>}><ModelViewer file={file} /></Suspense><Button variant="outline" type="button" onClick={onSettings}>3D-Modell verwalten</Button></>}
    </div><details onToggle={event => setExpanded(event.currentTarget.open)}><summary>Home Assistant</summary>{expanded && <aside><button type="button" disabled={pending} onClick={() => { readGeneration.current += 1; activeRead.current?.abort(); setError(''); setRefresh(value => value + 1); }}>Aktualisieren</button>
      {error ? <p role="alert">{error}</p> : states === null ? <p role="status">Zustände werden geladen …</p> : states.length ? <ul>{states.map(item => <li key={item.entity_id}><div><strong>{item.entity_id}</strong><span> {item.state}</span>{item.brightness !== undefined && <span> · Helligkeit: {item.brightness}/255</span>}{item.controllable && (item.state === 'on' || item.state === 'off') && <div><button type="button" disabled={pending} aria-label={`${item.entity_id} einschalten`} onClick={() => control(item, 'on')}>Einschalten</button><button type="button" disabled={pending} aria-label={`${item.entity_id} ausschalten`} onClick={() => control(item, 'off')}>Ausschalten</button><label> Helligkeit (1–255) <input aria-label={`${item.entity_id} Helligkeit`} type="number" min="1" max="255" value={brightness} onChange={event => setBrightness(event.target.value)} disabled={pending} /></label><button type="button" disabled={pending || !/^\d+$/.test(brightness) || Number(brightness) < 1 || Number(brightness) > 255} onClick={() => control(item, 'on', Number(brightness))}>Helligkeit setzen</button></div>}</div></li>)}</ul> : <p>Keine Zustände freigegeben.</p>}
    </aside>}</details></div>
  </section>;
}
