"use client";
import { useState } from 'react';
import { Box, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { deleteDashboardModel, ModelChangedError, saveDashboardModel } from '@/lib/dashboard-model-storage';
import { ModelBusyError } from '@/lib/dashboard-model-lock';
import { useDashboardModel } from './use-dashboard-model';

export function ModelSettings() {
  const {snapshot, error: storageError, loading} = useDashboardModel();
  const file = snapshot?.file ?? null;
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const busy = loading || working;
  async function save(chosen: File) {
    setWorking(true);
    setError('');
    try { const { validateModel } = await import('./validate-model'); await validateModel(chosen); }
    catch { setError('Das Modell ist ungültig oder wird nicht unterstützt. Das bisherige Modell bleibt erhalten.'); setWorking(false); return; }
    try { if (!snapshot) throw new Error('Storage unavailable'); await saveDashboardModel(chosen, snapshot.version); setError(''); }
    catch (cause) { setError(cause instanceof ModelBusyError ? 'Modelländerung gesperrt: Ein Befehl wird vorbereitet oder Web Locks sind nicht verfügbar.' : cause instanceof ModelChangedError ? 'Das Modell wurde in einem anderen Tab geändert. Bitte erneut prüfen.' : 'Das Modell wurde nicht gespeichert. Bitte Browserspeicher und freien Speicherplatz prüfen.'); }
    finally { setWorking(false); }
  }
  async function remove() {
    setWorking(true); setError('');
    try { if (!snapshot) throw new Error('Storage unavailable'); await deleteDashboardModel(snapshot.version); setError(''); }
    catch (cause) { setError(cause instanceof ModelBusyError ? 'Modelländerung gesperrt: Ein Befehl wird vorbereitet oder Web Locks sind nicht verfügbar.' : cause instanceof ModelChangedError ? 'Das Modell wurde in einem anderen Tab geändert. Bitte erneut prüfen.' : 'Das Modell konnte nicht gelöscht werden.'); }
    finally { setWorking(false); }
  }
  return <div className="settings-card model-settings">
    <h2><Box aria-hidden="true" /> 3D Zuhause</h2>
    <p>Dein Modell bleibt nur in diesem Browser auf diesem Gerät. Es wird nicht hochgeladen oder synchronisiert und kann beim Löschen der Websitedaten verloren gehen.</p>
    {busy ? <p role="status">Modell wird geprüft …</p> : file ? <p>{file.name}</p> : snapshot ? <p>Kein Modell gespeichert</p> : null}
    {(error || storageError) && <p role="alert">{error || 'Der Modellspeicher ist nicht verfügbar.'}</p>}
    <div className="model-settings-actions">
      <label className="model-file-button"><Upload aria-hidden="true" /> {file ? 'Modell ersetzen' : 'Modell auswählen'}
        <input aria-label="3D-Modell auswählen" type="file" accept=".glb,model/gltf-binary" disabled={busy} onChange={event => {
          const chosen = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (chosen) void save(chosen);
        }} />
      </label>
      {file && <Button variant="outline" type="button" disabled={busy} onClick={() => void remove()}>Modell löschen</Button>}
    </div>
  </div>;
}
