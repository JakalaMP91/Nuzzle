"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SceneInfo } from '@/lib/dashboard-scene';
import type { VacuumPlace, VacuumState } from '@/lib/home-assistant-vacuum';
import { fitRobotMap, paintRobotMap, readRobotMap, toModel, zoneForRobot, type MapFit, type Pixels, type Point, type Rect } from '@/lib/robot-map';
import { robotBusy, type RobotCommand, type RobotMode } from '@/lib/robot-status';

const address = '/api/home-assistant/vacuum';
const unclear = 'Nicht bestätigt; möglicherweise ausgeführt. Bitte am Roboter prüfen.';
export type RobotPicture = { image: Pixels; fit: MapFit; robot: Point | null; at: { x: number; z: number } | null };
export type RobotControl = {
  state: VacuumState | null; place: VacuumPlace | null; picture: RobotPicture | null; mapProblem: string | null; busy: string | null; error: string;
  mode: RobotMode; setMode: (mode: RobotMode) => void; twice: boolean; setTwice: (twice: boolean) => void;
  run: (command: RobotCommand) => Promise<boolean>; cleanZone: (rect: Rect) => Promise<boolean>;
};

async function ask<T>(part?: string): Promise<T> {
  const response = await fetch(part ? `${address}?part=${part}` : address, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error((await response.json().catch(() => null) as { error?: string } | null)?.error ?? 'Der Saugroboter ist nicht erreichbar.');
  return await response.json() as T;
}
async function loadPicture(info: SceneInfo, dock: readonly number[], docked: boolean): Promise<RobotPicture | string> {
  const response = await fetch(`${address}?part=map`, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
  if (!response.ok) return 'Die Karte des Roboters ist nicht erreichbar.';
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true }); if (!context) return 'Die Karte des Roboters ließ sich nicht lesen.';
  context.drawImage(bitmap, 0, 0); bitmap.close();
  const image = context.getImageData(0, 0, canvas.width, canvas.height), map = readRobotMap(image), fit = map && fitRobotMap(map, info.rooms, dock, docked);
  if (!map || !fit) return 'Die Karte des Roboters passt nicht zum 3D-Modell.';
  return { image, fit, robot: map.robot, at: map.robot && toModel(fit, map.robot) };
}

export function useRobot(info: SceneInfo, dock: readonly number[] | null): RobotControl | null {
  const [state, setState] = useState<VacuumState | null>(null), [place, setPlace] = useState<VacuumPlace | null>(null);
  const [picture, setPicture] = useState<RobotPicture | null>(null), [mapProblem, setMapProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(''), [mode, setMode] = useState<RobotMode>('both'), [twice, setTwice] = useState(false);
  const [turn, setTurn] = useState(0), working = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const enabled = dock !== null, active = robotBusy(state);

  useEffect(() => {
    if (!enabled) return;
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const update = async () => {
      clearTimeout(timer); if (document.hidden) return;
      try { const next = await ask<VacuumState>(); if (live) setState(next); } catch { if (live) setState(null); }
      if (live) { clearTimeout(timer); timer = setTimeout(update, active ? 12000 : 30000); }
    };
    document.addEventListener('visibilitychange', update); void update();
    return () => { live = false; clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
  }, [enabled, active, turn]);
  const reachable = state !== null;
  useEffect(() => { if (!enabled || !reachable) return; let live = true; ask<VacuumPlace>('rooms').then(value => { if (live) setPlace(value); }).catch(() => { /* Rooms then stay without a start button. */ }); return () => { live = false; }; }, [enabled, reachable]);
  // The time stamp of the map changes only when Home Assistant has drawn a new one.
  const stamp = state?.map ?? null, docked = state?.state === 'docked';
  useEffect(() => {
    if (!dock || !stamp) return;
    let live = true;
    loadPicture(info, dock, docked).then(result => { if (!live) return; if (typeof result === 'string') { setPicture(null); setMapProblem(result); } else { setPicture(result); setMapProblem(null); } }).catch(() => { if (live) setMapProblem('Die Karte des Roboters ließ sich nicht lesen.'); });
    return () => { live = false; };
  }, [info, dock, stamp, docked]);

  const send = useCallback(async (command: RobotCommand): Promise<string | null> => {
    try {
      const response = await fetch(address, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(90000) });
      const body = await response.json() as { done?: unknown; error?: unknown };
      return response.ok && body.done === true ? null : typeof body.error === 'string' ? body.error : unclear;
    } catch { return unclear; }
  }, []);
  const perform = useCallback(async (label: string, task: () => Promise<string | null>) => {
    // Pause, stop and the way home never wait for another command.
    const urgent = ['pause', 'stop', 'dock', 'unqueue'].includes(label);
    if (working.current && !urgent) return false;
    if (!urgent) working.current = true;
    setBusy(label); setError('');
    const problem = await task();
    if (!urgent) working.current = false;
    if (mounted.current) { setBusy(null); setError(problem ?? ''); setTurn(value => value + 1); }
    return !problem;
  }, []);
  const run = useCallback((command: RobotCommand) => perform(command.action, () => send(command)), [perform, send]);
  const cleanZone = useCallback((rect: Rect) => perform('zone', async () => {
    if (!dock) return unclear;
    // Position and map must describe the same moment, so both are read again while the robot stands still.
    try {
      const now = await ask<VacuumState>();
      if (robotBusy(now)) return 'Der Saugroboter arbeitet gerade. Bitte zuerst beenden.';
      const [position, fresh] = await Promise.all([ask<Point>('position'), loadPicture(info, dock, now.state === 'docked')]);
      if (typeof fresh === 'string') return `${fresh} Es wurde nichts gestartet.`;
      if (!fresh.robot) return 'Der Roboter ist auf seiner Karte nicht zu sehen. Es wurde nichts gestartet.';
      return await send({ action: 'zone', zone: zoneForRobot(rect, fresh.fit, fresh.robot, position), mode, repeat: twice ? 2 : 1 });
    } catch (problem) { return `${problem instanceof Error && problem.message ? problem.message : 'Der Saugroboter ist nicht erreichbar.'} Es wurde nichts gestartet.`; }
  }), [perform, send, info, dock, mode, twice]);
  return useMemo(() => enabled ? { state, place, picture, mapProblem, busy, error, mode, setMode, twice, setTwice, run, cleanZone } : null, [enabled, state, place, picture, mapProblem, busy, error, mode, twice, run, cleanZone]);
}

export function trailCanvas(picture: RobotPicture, whole: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = picture.image.width; canvas.height = picture.image.height;
  canvas.getContext('2d')?.putImageData(new ImageData(paintRobotMap(picture.image, whole), canvas.width, canvas.height), 0, 0);
  return canvas;
}
