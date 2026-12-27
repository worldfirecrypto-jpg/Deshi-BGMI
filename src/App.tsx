import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD, drawMinimap } from './components/GameHUD';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { DeshiGameEngine } from './game/engine';
import type { HudSnapshot, MinimapData } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  hp: 100,
  maxHp: 100,
  damageGhostHp: 100,
  alive: 13,
  totalPlayers: 13,
  kills: 0,
  ammo: 30,
  magSize: 30,
  reserveAmmo: 150,
  reloading: false,
  reloadProgress: 0,
  scope: 0,
  crouching: false,
  sprinting: false,
  muted: false,
  outsideZone: false,
  zonePhase: 1,
  zoneShrinking: false,
  zoneTimer: 18,
  zoneDistance: 0,
  hitMarker: 'none',
  damageDirAngle: null,
  damageFlash: 0,
  pointerLocked: false,
  modelStatus: 'loading',
  noticeText: '',
  killFeed: [],
  endSnapshot: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DeshiGameEngine | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const crosshairRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';

    const engine = new DeshiGameEngine(
      container,
      {
        onHudUpdate: (snap) => setHud(snap),
        onMinimapUpdate: (data: MinimapData) => {
          drawMinimap(minimapRef.current, data);
        },
        onCrosshairSpread: (px: number) => {
          if (crosshairRef.current) {
            crosshairRef.current.style.setProperty('--spread', `${px.toFixed(1)}px`);
          }
        },
      },
      autostart,
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => engineRef.current?.startMatch(), []);
  const handlePause = useCallback(() => engineRef.current?.togglePause(), []);
  const handleTitle = useCallback(() => engineRef.current?.returnToTitle(), []);
  const handleToggleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleFireChange = useCallback((active: boolean) => engineRef.current?.setTouchFire(active), []);
  const handleScope = useCallback(() => engineRef.current?.cycleScope(), []);
  const handleJump = useCallback(() => engineRef.current?.triggerJump(), []);
  const handleCrouch = useCallback(() => engineRef.current?.toggleCrouch(), []);
  const handleReload = useCallback(() => engineRef.current?.triggerReload(), []);
  const handleSprintChange = useCallback((active: boolean) => engineRef.current?.setTouchSprint(active), []);
  const handleJoystickMove = useCallback((nx: number, ny: number) => engineRef.current?.setTouchJoystick(nx, ny), []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#16181c]">
      {/* Isolated WebGL mount container outside React HUD reconciliation */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {hud.phase === 'title' && (
        <TitleOverlay
          muted={hud.muted}
          onStart={handleStart}
          onToggleMute={handleToggleMute}
        />
      )}

      {hud.phase === 'playing' && (
        <GameHUD
          hud={hud}
          minimapRef={minimapRef}
          crosshairRef={crosshairRef}
          onPause={handlePause}
          onRestart={handleStart}
          onToggleMute={handleToggleMute}
          onFireChange={handleFireChange}
          onScope={handleScope}
          onJump={handleJump}
          onCrouch={handleCrouch}
          onReload={handleReload}
          onSprintChange={handleSprintChange}
          onJoystickMove={handleJoystickMove}
        />
      )}

      {(hud.phase === 'paused' || hud.phase === 'gameover') && (
        <StatusModal
          hud={hud}
          onResume={handlePause}
          onRestart={handleStart}
          onTitle={handleTitle}
        />
      )}
    </main>
  );
}
