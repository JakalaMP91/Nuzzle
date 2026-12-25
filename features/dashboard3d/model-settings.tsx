"use client";
import { useState } from 'react';
import { Box, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModelChangedError } from '@/lib/dashboard-model-storage';
import { readSceneInfo } from '@/lib/dashboard-scene';
import { chooseDashboardModel, removeDashboardModel, shareDashboardModel, syncDashboardModel } from '@/lib/dashboard-sync';
import { ModelBusyError } from '@/lib/dashboard-model-lock';
import { useDashboardModel } from './use-dashboard-model';
import { useDashboardSync } from './use-dashboard-sync';

const shareFailed = 'Das Modell liegt bisher nur auf diesem Gerät. Die Übertragung hat nicht geklappt.';

export function ModelSettings() {
  const {snapshot, error: storageError, loading} = useDashboardModel();
  const sync = useDashboardSync();
  const file = snapshot?.file ?? null;
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const busy = loading || working;
  async function save(chosen: File) {
    setWorking(true);
    setError('');
    try { const { validateModel } = await import('./validate-model'); await validateModel(chosen); }
    catch { setError('Das Modell ist ungültig oder wird nicht unterstützt. Das bisherige Modell bleibt erhalten.'); setWorking(false); return; }
    try { if (!snapshot) throw new Error('Storage unavailable'); await chooseDashboardModel(chosen, snapshot.version, readSceneInfo(await chosen.arrayBuffer())?.lamps ?? []); }
    catch (cause) { setError(cause instanceof ModelBusyError ? 'Modelländerung gesperrt: Ein Befehl wird vorbereitet oder Web Locks sind nicht verfügbar.' : cause instanceof ModelChangedError ? 'Das Modell wurde in einem anderen Tab geändert. Bitte erneut prüfen.' : 'Das Modell wurde nicht gespeichert. Bitte Browserspeicher und freien Speicherplatz prüfen.'); setWorking(false); return; }
    await share();
  }
  async function share() {
    setWorking(true); setError('');
    try { await shareDashboardModel(); } catch { setError(shareFailed); }
    finally { setWorking(false); }
  }
  async function loadShared() { setWorking(true); setError(''); await syncDashboardModel(true); setWorking(false); }
  async function remove() {
    setWorking(true); setError('');
    try { if (!snapshot) throw new Error('Storage unavailable'); await removeDashboardModel(snapshot.version); setError(''); }
    catch (cause) { setError(cause instanceof ModelBusyError ? 'Modelländerung gesperrt: Ein Befehl wird vorbereitet oder Web Locks sind nicht verfügbar.' : cause instanceof ModelChangedError ? 'Das Modell wurde in einem anderen Tab geändert. Bitte erneut prüfen.' : 'Das Modell konnte nicht gelöscht werden.'); }
    finally { setWorking(false); }
  }
  return <div className="settings-card model-settings">
    <h2><Box aria-hidden="true" /> 3D Zuhause</h2>
    <p>Modell und Lampenzuordnung liegen in eurer privaten Nuzzle-Datenbank und erscheinen auf allen angemeldeten Geräten. Eine Kopie bleibt auf dem Gerät.</p>
    {busy ? <p role="status">{sync.progress === null ? 'Modell wird geprüft …' : `Modell wird übertragen, ${Math.round(sync.progress * 100)} %`}</p> : file ? <p>{file.name}<br /><small>{sync.status === 'shared' ? 'Auf allen Geräten verfügbar' : sync.status === 'checking' ? 'Abgleich läuft …' : sync.status === 'offline' ? 'Abgleich gerade nicht möglich' : sync.status === 'differs' ? 'Nur auf diesem Gerät. Für alle Geräte ist ein anderes Modell gespeichert.' : 'Nur auf diesem Gerät'}</small></p> : snapshot ? <p>Kein Modell gespeichert</p> : null}
    {(error || storageError) && <p role="alert">{error || 'Der Modellspeicher ist nicht verfügbar.'}</p>}
    <div className="model-settings-actions">
      <label className="model-file-button"><Upload aria-hidden="true" /> {file ? 'Modell ersetzen' : 'Modell auswählen'}
        <input aria-label="3D-Modell auswählen" type="file" accept=".glb,model/gltf-binary" disabled={busy} onChange={event => {
          const chosen = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (chosen) void save(chosen);
        }} />
      </label>
      {file && (sync.status === 'local' || sync.status === 'differs') && <Button type="button" disabled={busy} onClick={() => void share()}>Für alle Geräte übernehmen</Button>}
      {sync.status === 'differs' && <Button variant="outline" type="button" disabled={busy} onClick={() => void loadShared()}>Gemeinsames Modell laden</Button>}
      {file && <Button variant="outline" type="button" disabled={busy} onClick={() => void remove()}>Modell löschen</Button>}
    </div>
  </div>;
}
