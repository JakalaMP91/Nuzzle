"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SceneInfo } from '@/lib/dashboard-scene';
import type { VacuumPlace, VacuumState } from '@/lib/home-assistant-vacuum';
import { anchorRobot, fitRobotMap, metersPerPixel, paintRobotMap, placeRobot, readRobotMap, toModel, zoneForRobot, type MapFit, type Pixels, type Point, type Rect, type RobotAnchor } from '@/lib/robot-map';
import { robotBusy, type RobotCommand, type RobotMode } from '@/lib/robot-status';

const address = '/api/home-assistant/vacuum';
const unclear = 'Nicht bestätigt; möglicherweise ausgeführt. Bitte am Roboter prüfen.';
export type RobotPicture = { image: Pixels; fit: MapFit; robot: Point | null; at: { x: number; z: number } | null; home: Point | null };
export type RobotControl = {
  state: VacuumState | null; place: VacuumPlace | null; picture: RobotPicture | null; mapProblem: string | null; live: { x: number; z: number } | null; busy: string | null; error: string;
  mode: RobotMode; setMode: (mode: RobotMode) => void; twice: boolean; setTwice: (twice: boolean) => void;
  run: (command: RobotCommand) => Promise<boolean>; cleanZone: (rect: Rect) => Promise<boolean>;
};

async function ask<T>(part?: string): Promise<T> {
  const response = await fetch(part ? `${address}?part=${part}` : address, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error((await response.json().catch(() => null) as { error?: string } | null)?.error ?? 'Der Saugroboter ist nicht erreichbar.');
  return await response.json() as T;
}
// The anchor outlives a visit, so the robot can be followed even when the app is opened in the middle of a run.
const anchorKey = 'nuzzle-robot-anchor';
const recallAnchor = (rooms: string): RobotAnchor | null => { try { const saved = JSON.parse(localStorage.getItem(anchorKey) ?? 'null'); return saved?.rooms === rooms && [saved.angle, saved.x, saved.z].every(Number.isFinite) ? { angle: saved.angle, x: saved.x, z: saved.z } : null; } catch { return null; } };
const keepAnchor = (rooms: string, anchor: RobotAnchor) => { try { localStorage.setItem(anchorKey, JSON.stringify({ rooms, ...anchor })); } catch { /* Then it is learned again next time. */ } };

async function loadPicture(info: SceneInfo, dock: readonly number[], docked: boolean): Promise<RobotPicture | string> {
  const response = await fetch(`${address}?part=map`, { cache: 'no-store', signal: AbortSignal.timeout(25000) });
  if (!response.ok) return 'Die Karte des Roboters ist nicht erreichbar.';
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true }); if (!context) return 'Die Karte des Roboters ließ sich nicht lesen.';
  context.drawImage(bitmap, 0, 0); bitmap.close();
  const image = context.getImageData(0, 0, canvas.width, canvas.height), map = readRobotMap(image), fit = map && fitRobotMap(map, info.rooms, dock, docked);
  if (!map || !fit) return 'Die Karte des Roboters passt nicht zum 3D-Modell.';
  // At its station the drawn robot may be missing; then the station itself marks the place. Drawn far apart, the picture is from before the return.
  const apart = map.robot && map.dock ? Math.hypot(map.robot.x - map.dock.x, map.robot.y - map.dock.y) * metersPerPixel : 0;
  return { image, fit, robot: map.robot, at: map.robot && toModel(fit, map.robot), home: docked && apart < .7 ? map.robot ?? map.dock : null };
}

export function useRobot(info: SceneInfo, dock: readonly number[] | null): RobotControl | null {
  const [state, setState] = useState<VacuumState | null>(null), [place, setPlace] = useState<VacuumPlace | null>(null);
  const [picture, setPicture] = useState<RobotPicture | null>(null), [mapProblem, setMapProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState(''), [chosen, setMode] = useState<RobotMode | null>(null), [twice, setTwice] = useState(false);
  const [turn, setTurn] = useState(0), working = useRef(false), soon = useRef(0), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const enabled = dock !== null, active = robotBusy(state);
  const mode: RobotMode = chosen ?? (state?.mode?.options.includes('custom') ? 'custom' : 'both');
  const [live, setLive] = useState<{ x: number; z: number } | null>(null), rooms = useMemo(() => JSON.stringify(info.rooms.map(room => room.rect)), [info]), anchor = useRef<RobotAnchor | null>(null), learned = useRef(false), [again, setAgain] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true, timer: ReturnType<typeof setTimeout> | undefined;
    const update = async () => {
      clearTimeout(timer); if (document.hidden) return;
      try { const next = await ask<VacuumState>(); if (live) setState(next); } catch { if (live) setState(null); }
      // A command takes a moment to show up in Home Assistant, so it is looked for more often at first.
      if (live) { clearTimeout(timer); timer = setTimeout(update, Date.now() < soon.current ? 2500 : active ? 8000 : 10000); }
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

  // Standing in its station the robot ties its own coordinates to the model, once per visit.
  useEffect(() => {
    if (!docked || !picture?.home || learned.current) return;
    let on = true, timer: ReturnType<typeof setTimeout> | undefined; const { fit, home } = picture;
    ask<Point>('position').then(position => { if (!on) return; learned.current = true; anchor.current = anchorRobot(fit, home, position); keepAnchor(rooms, anchor.current); }).catch(() => { if (on) timer = setTimeout(() => setAgain(value => value + 1), 30000); });
    return () => { on = false; clearTimeout(timer); };
  }, [docked, picture, rooms, again]);
  // Home Assistant redraws the map only every 30 to 45 seconds; the position alone can be asked for at any time.
  const moving = state?.state === 'cleaning' || state?.state === 'returning';
  useEffect(() => {
    if (!enabled || !moving) return;
    let on = true, failed = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const follow = async () => {
      clearTimeout(timer); if (document.hidden || !on) return;
      anchor.current ??= recallAnchor(rooms); if (!anchor.current) { timer = setTimeout(follow, 4000); return; }
      try {
        const place = placeRobot(anchor.current, await ask<Point>('position')); failed = 0;
        const inside = info.rooms.some(({ rect: [x0, z0, x1, z1] }) => place.x > x0 - .6 && place.x < x1 + .6 && place.z > z0 - .6 && place.z < z1 + .6);
        if (!inside) { anchor.current = null; learned.current = false; localStorage.removeItem(anchorKey); if (on) { setLive(null); timer = setTimeout(follow, 4000); } return; }
        if (on) setLive(place);
      } catch { failed++; }
      // Three failures in a row: leave the cloud alone and fall back to the map.
      if (failed > 2 && on) setLive(null);
      if (on) { clearTimeout(timer); timer = setTimeout(follow, failed ? failed > 2 ? 60000 : 5000 : 3000); }
    };
    document.addEventListener('visibilitychange', follow); void follow();
    return () => { on = false; clearTimeout(timer); document.removeEventListener('visibilitychange', follow); setLive(null); };
  }, [enabled, moving, rooms, info]);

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
    if (mounted.current) { soon.current = Date.now() + 40000; setBusy(null); setError(problem ?? ''); setTurn(value => value + 1); }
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
      return await send({ action: 'zone', zone: zoneForRobot(rect, fresh.fit, fresh.robot, position), area: rect.map(value => Math.round(value * 1000) / 1000), mode, repeat: twice ? 2 : 1 });
    } catch (problem) { return `${problem instanceof Error && problem.message ? problem.message : 'Der Saugroboter ist nicht erreichbar.'} Es wurde nichts gestartet.`; }
  }), [perform, send, info, dock, mode, twice]);
  return useMemo(() => enabled ? { state, place, picture, mapProblem, live, busy, error, mode, setMode, twice, setTwice, run, cleanZone } : null, [enabled, state, place, picture, mapProblem, live, busy, error, mode, twice, run, cleanZone]);
}

export function trailCanvas(picture: RobotPicture, whole: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = picture.image.width; canvas.height = picture.image.height;
  canvas.getContext('2d')?.putImageData(new ImageData(paintRobotMap(picture.image, whole), canvas.width, canvas.height), 0, 0);
  return canvas;
}
