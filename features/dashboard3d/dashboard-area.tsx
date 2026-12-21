"use client";
import { lazy, Suspense, useEffect, useState } from 'react';
import { readDashboardStates, type DashboardState } from '@/lib/dashboard-states';
import './dashboard.css';
const ModelViewer = lazy(() => import('./model-viewer'));

export function DashboardArea() {
  const [file, setFile] = useState<File | null>(null);
  const [fileVersion, setFileVersion] = useState(0);
  const [states, setStates] = useState<DashboardState[] | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();

    readDashboardStates(fetch, controller.signal).then(setStates).catch(() => {
      if (!controller.signal.aborted) setError('Home Assistant ist nicht verfügbar. Anmeldung und Einrichtung prüfen.');
    });
    return () => controller.abort();
  }, [refresh]);
  return <section className="dashboard3d">
    <h1>3D Zuhause</h1><p>Nur Ansicht – Geräte werden nicht gesteuert.</p>
    <div className="dashboard3d-layout"><div>
      <label className="dashboard3d-file">Modell auswählen<input aria-label="Modell auswählen" type="file" accept=".glb,model/gltf-binary" onChange={event => { setFile(event.target.files?.[0] ?? null); setFileVersion(value => value + 1); }} /></label>
      {!file ? <p>Wähle eine lokale GLB-Datei. Sie bleibt in diesem Browser und muss nach Verlassen der Ansicht erneut gewählt werden.</p> : <Suspense fallback={<p role="status">3D-Ansicht wird geladen …</p>}><ModelViewer key={fileVersion} file={file} /></Suspense>}
    </div><aside><h2>Home Assistant</h2><button type="button" onClick={() => { setStates(null); setError(''); setRefresh(value => value + 1); }}>Aktualisieren</button>
      {error ? <p role="alert">{error}</p> : states === null ? <p role="status">Zustände werden geladen …</p> : states.length ? <ul>{states.map(item => <li key={item.entity_id}><strong>{item.entity_id}</strong><span>{item.state}</span></li>)}</ul> : <p>Keine Zustände freigegeben.</p>}
    </aside></div>
  </section>;
}
