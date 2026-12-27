import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { HudSnapshot, MinimapData } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  crosshairRef: React.RefObject<HTMLDivElement | null>;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onFireChange: (active: boolean) => void;
  onScope: () => void;
  onJump: () => void;
  onCrouch: () => void;
  onReload: () => void;
  onSprintChange: (active: boolean) => void;
  onJoystickMove: (nx: number, ny: number) => void;
}

export function drawMinimap(canvas: HTMLCanvasElement | null, data: MinimapData): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const scale = w / 156; // Shows ~78m radius clearly

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#2f3d28';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);

  // Kacchi roads
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(-3.6 * scale, -54 * scale, 7.2 * scale, 108 * scale);
  ctx.fillRect(-54 * scale, 0.6 * scale, 108 * scale, 6.8 * scale);

  // Buildings & Deshi Dhaba
  for (let i = 0; i < data.buildings.length; i++) {
    const b = data.buildings[i];
    ctx.fillStyle =
      b.kind === 'dhaba' ? '#d97706' : b.kind === 'house' ? '#9a4f38' : '#73685c';
    ctx.fillRect(
      (b.x - b.w / 2) * scale,
      (b.z - b.d / 2) * scale,
      Math.max(2, b.w * scale),
      Math.max(2, b.d * scale),
    );
  }

  // Next Safe Zone dashed white ring
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(
    data.zone.targetCenterX * scale,
    data.zone.targetCenterZ * scale,
    Math.max(2, data.zone.targetRadius * scale),
    0,
    Math.PI * 2,
  );
  ctx.stroke();
  ctx.setLineDash([]);

  // Active Blue Zone wall circle
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(
    data.zone.centerX * scale,
    data.zone.centerZ * scale,
    Math.max(2, data.zone.radius * scale),
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  // Enemy gunfire pings
  for (let i = 0; i < data.bots.length; i++) {
    const bot = data.bots[i];
    if (!bot.alive) continue;
    const bx = bot.x * scale;
    const bz = bot.z * scale;
    if (bot.firing) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(bx, bz, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (Math.hypot(bot.x - data.playerX, bot.z - data.playerZ) < 34) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.72)';
      ctx.beginPath();
      ctx.arc(bx, bz, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Player directional arrow
  ctx.save();
  ctx.translate(data.playerX * scale, data.playerZ * scale);
  ctx.rotate(-data.playerYaw + Math.PI);
  ctx.fillStyle = '#fef08a';
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(4.2, 4.2);
  ctx.lineTo(0, 1.8);
  ctx.lineTo(-4.2, 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function GameHUD({
  hud,
  minimapRef,
  crosshairRef,
  onPause,
  onRestart,
  onToggleMute,
  onFireChange,
  onScope,
  onJump,
  onCrouch,
  onReload,
  onSprintChange,
  onJoystickMove,
}: GameHUDProps) {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onJoystickMove(0, 0);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onJoystickMove(dx / maxR, dy / maxR);
  };

  useEffect(() => {
    // Keep body clean of stuck joystick on unmount
    return () => {
      onJoystickMove(0, 0);
      onFireChange(false);
    };
  }, [onJoystickMove, onFireChange]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (hud.damageGhostHp / hud.maxHp) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Peripheral red damage / low-HP / blue-zone vignette */}
      {(hud.damageFlash > 0.02 || hud.outsideZone || hud.hp <= 28) && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: hud.outsideZone
              ? 'inset 0 0 110px rgba(29, 161, 255, 0.58)'
              : `inset 0 0 120px rgba(220, 38, 38, ${Math.min(0.68, hud.damageFlash + (hud.hp <= 28 ? 0.25 : 0))})`,
          }}
        />
      )}

      {/* 2x / 4x Optical Scope Overlay (behind HUD chrome so counters stay readable) */}
      {hud.scope > 0 && (
        <div
          className="fixed inset-0 z-0 pointer-events-none flex items-center justify-center"
          style={{
            background:
              hud.scope === 4
                ? 'radial-gradient(circle at center, transparent 22%, rgba(0,0,0,0.9) 25%, rgba(0,0,0,0.96) 100%)'
                : 'radial-gradient(circle at center, transparent 28%, rgba(0,0,0,0.85) 32%, rgba(0,0,0,0.93) 100%)',
          }}
        >
          <div className="relative w-[min(62vh,62vw)] h-[min(62vh,62vw)] rounded-full border-2 border-stone-500/80 flex items-center justify-center">
            <div className="absolute inset-x-0 top-1/2 h-[1.5px] bg-stone-950/90" />
            <div className="absolute inset-y-0 left-1/2 w-[1.5px] bg-stone-950/90" />
            <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
            <span className="absolute bottom-6 font-mono-num text-xs font-bold text-amber-300 hud-text-stroke">
              {hud.scope}x SCOPE
            </span>
          </div>
        </div>
      )}

      {/* Center Dynamic Crosshair & Hit Marker */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        style={{ display: hud.scope > 0 ? 'none' : 'block' }}
      >
        <div ref={crosshairRef} className="relative w-1 h-1" style={{ ['--spread' as string]: '11px' }}>
          <span className="absolute w-[2px] h-2.5 bg-amber-100 shadow-[0_0_3px_#000]" style={{ left: '-1px', top: 'calc(-1 * var(--spread) - 10px)' }} />
          <span className="absolute w-[2px] h-2.5 bg-amber-100 shadow-[0_0_3px_#000]" style={{ left: '-1px', top: 'var(--spread)' }} />
          <span className="absolute h-[2px] w-2.5 bg-amber-100 shadow-[0_0_3px_#000]" style={{ top: '-1px', left: 'calc(-1 * var(--spread) - 10px)' }} />
          <span className="absolute h-[2px] w-2.5 bg-amber-100 shadow-[0_0_3px_#000]" style={{ top: '-1px', left: 'var(--spread)' }} />
          <span className="absolute w-1 h-1 rounded-full bg-amber-300 -left-[1.5px] -top-[1.5px]" />
        </div>

        {/* Crisp Hit / Headshot / Kill X-marker */}
        {hud.hitMarker !== 'none' && (
          <svg
            viewBox="0 0 36 36"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9"
          >
            <path
              d="M7 7 L14 14 M29 7 L22 14 M7 29 L14 22 M29 29 L22 22"
              stroke={hud.hitMarker === 'kill' || hud.hitMarker === 'headshot' ? '#ef4444' : '#ffffff'}
              strokeWidth={hud.hitMarker === 'kill' ? 3.2 : 2.4}
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>

      {/* Top Row: Minimap (left), Alive/Kills/Zone (center), Utility Buttons (right) */}
      <div className="relative z-10 flex items-start justify-between p-2 md:p-4 gap-1.5 md:gap-2">
        {/* Top-Left: Corner Minimap & Kill Feed */}
        <div className="flex flex-col gap-1 shrink-0">
          <div className="tactical-panel rounded-md overflow-hidden p-0.5 w-[68px] h-[68px] sm:w-[96px] sm:h-[96px] md:w-[132px] md:h-[132px]">
            <canvas
              ref={minimapRef}
              width={132}
              height={132}
              className="w-full h-full block rounded-sm"
            />
          </div>
          {/* Hinglish Kill Feed */}
          <div className="flex flex-col gap-1 max-w-[180px] md:max-w-[240px]">
            {hud.killFeed.map((entry) => (
              <div
                key={entry.id}
                className="text-[10px] md:text-xs font-semibold px-1.5 py-0.5 rounded-sm hud-text-stroke truncate"
                style={{
                  background: entry.isPlayerKill
                    ? 'rgba(180, 83, 9, 0.72)'
                    : entry.isZone
                      ? 'rgba(3, 105, 161, 0.72)'
                      : 'rgba(16, 19, 23, 0.65)',
                }}
              >
                {entry.text}
              </div>
            ))}
          </div>
        </div>

        {/* Top-Center: Compact Match Readout (strictly single-line) */}
        <div className="tactical-panel rounded-md px-2.5 py-1.5 md:px-5 md:py-2 flex items-center gap-2.5 sm:gap-4 md:gap-6 shrink min-w-0">
          <div className="flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-[9px] md:text-xs uppercase tracking-wider text-stone-300 font-semibold">Zinda</span>
            <span className="font-mono-num text-base sm:text-xl md:text-2xl font-bold text-amber-300 leading-none">{hud.alive}</span>
          </div>
          <span className="w-[1px] h-4 bg-white/15 shrink-0" />
          <div className="flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-[9px] md:text-xs uppercase tracking-wider text-stone-300 font-semibold">Shikaar</span>
            <span className="font-mono-num text-base sm:text-xl md:text-2xl font-bold text-red-400 leading-none">{hud.kills}</span>
          </div>
          <span className="w-[1px] h-4 bg-white/15 shrink-0" />
          <div className="flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-[9px] md:text-xs uppercase tracking-wider text-sky-300 font-semibold">
              {hud.zoneShrinking ? `Z${hud.zonePhase}↓` : `Z${hud.zonePhase}`}
            </span>
            <span className="font-mono-num text-sm sm:text-base md:text-lg font-bold text-white leading-none">{hud.zoneTimer}s</span>
          </div>
        </div>

        {/* Top-Right: Mute, Pause, Restart Icon Buttons */}
        <div className="flex items-center gap-1 md:gap-2 pointer-events-auto shrink-0" data-ui="true">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Awaz Chalu Karein' : 'Awaz Band Karein'}
            className="w-8 h-8 sm:w-10 sm:h-10 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Match Rokein"
            className="w-8 h-8 sm:w-10 sm:h-10 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            aria-label="Naya Match Shuru Karein"
            className="hidden sm:flex w-10 h-10 rounded-md tactical-panel items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Transient Hinglish Notice / Outside Blue Zone Warning */}
      {(hud.noticeText || hud.outsideZone) && (
        <div className="fixed z-10 top-[82px] md:top-[76px] left-1/2 -translate-x-1/2 text-center pointer-events-none max-w-[92vw]">
          <span
            className="inline-block px-3.5 py-1 rounded-sm font-display text-base md:text-xl font-bold tracking-wide hud-text-stroke whitespace-nowrap"
            style={{
              background: hud.outsideZone ? 'rgba(3, 105, 161, 0.85)' : 'rgba(18, 22, 27, 0.78)',
              color: hud.outsideZone ? '#e0f2fe' : '#fde68a',
            }}
          >
            {hud.outsideZone
              ? `Blue Zone se bahar! Safe Zone ${hud.zoneDistance}m`
              : hud.noticeText}
          </span>
        </div>
      )}

      {/* Bottom Controls Area: HP/Ammo floats cleanly above buttons on narrow mobile */}
      <div className="fixed z-10 inset-x-0 bottom-0 flex flex-col gap-2 p-2.5 sm:p-3 md:p-5">
        {/* Compact mobile HP/AKM bar (shown above buttons on < md) */}
        <div className="flex md:hidden justify-center w-full pointer-events-none">
          <div className="tactical-panel rounded-md px-3 py-1 w-full max-w-[260px] flex flex-col gap-1">
            {hud.reloading && (
              <div className="w-full h-1 rounded-full bg-black/70 overflow-hidden">
                <div
                  className="h-full bg-amber-400"
                  style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                />
              </div>
            )}
            <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
              <div className="flex items-baseline gap-1">
                <span className="text-[10px] font-bold uppercase text-stone-300">AKM</span>
                <span className="font-mono-num text-base font-bold text-amber-300 leading-none">{hud.ammo}</span>
                <span className="font-mono-num text-[11px] text-stone-300 leading-none">/{hud.reserveAmmo}</span>
              </div>
              <span className="font-mono-num text-[11px] font-bold text-white leading-none">HP {hud.hp}</span>
            </div>
            <div className="relative h-2 w-full bg-stone-900/90 rounded-sm overflow-hidden">
              <div className="absolute inset-y-0 left-0 bg-red-500/80" style={{ width: `${ghostPct}%` }} />
              <div
                className="absolute inset-y-0 left-0"
                style={{
                  width: `${hpPct}%`,
                  background: hpPct > 55 ? '#e5e7eb' : hpPct > 28 ? '#f59e0b' : '#ef4444',
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-end justify-between gap-2 w-full">
          {/* Bottom-Left: Smooth Virtual Joystick + Daudo (Sprint) */}
          <div className="flex flex-col items-start gap-2 pointer-events-auto shrink-0" data-ui="true">
            <button
              type="button"
              tabIndex={-1}
              data-active={hud.sprinting}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSprintChange(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onSprintChange(false);
              }}
              onPointerCancel={() => onSprintChange(false)}
              onPointerLeave={() => onSprintChange(false)}
              aria-label="Daudo Sprint"
              className="touch-btn px-3 py-1.5 rounded-md text-[11px] md:text-xs font-bold tracking-wide text-amber-100 cursor-pointer whitespace-nowrap"
            >
              Daudo
            </button>

            <div
              ref={joyBaseRef}
              onPointerDown={handleJoyStart}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyEnd}
              onPointerCancel={handleJoyEnd}
              aria-label="Move Joystick"
              className="relative w-[84px] h-[84px] sm:w-[100px] sm:h-[100px] md:w-[118px] md:h-[118px] rounded-full border-2 border-white/35 bg-black/40 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
            >
              <div className="w-[30px] h-[30px] rounded-full border border-white/25" />
              <div
                className="absolute w-9 h-9 sm:w-11 sm:h-11 md:w-12 md:h-12 rounded-full bg-amber-400/85 border-2 border-amber-100 shadow-lg pointer-events-none"
                style={{
                  transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)`,
                }}
              />
            </div>
          </div>

          {/* Bottom-Center (desktop/tablet >= md): HP Bar & AKM Ammo */}
          <div className="hidden md:flex flex-col items-center gap-1.5 mb-1 min-w-[200px] max-w-[280px] flex-1">
            {hud.reloading && (
              <div className="w-full h-1.5 rounded-full bg-black/70 overflow-hidden mb-0.5">
                <div
                  className="h-full bg-amber-400 transition-all duration-75"
                  style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                />
              </div>
            )}
            <div className="tactical-panel rounded-md px-3.5 py-2 w-full flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 whitespace-nowrap">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">AKM 7.62</span>
                  <span className="font-mono-num text-xl font-bold text-amber-300 leading-none">{hud.ammo}</span>
                  <span className="font-mono-num text-xs text-stone-300 leading-none">/ {hud.reserveAmmo}</span>
                </div>
                <span className="font-mono-num text-xs font-bold text-white leading-none">HP {hud.hp}</span>
              </div>
              <div className="relative h-2.5 w-full bg-stone-900/90 rounded-sm overflow-hidden border border-white/10">
                <div
                  className="absolute inset-y-0 left-0 bg-red-500/80 transition-all duration-200"
                  style={{ width: `${ghostPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 transition-all duration-75"
                  style={{
                    width: `${hpPct}%`,
                    background: hpPct > 55 ? '#e5e7eb' : hpPct > 28 ? '#f59e0b' : '#ef4444',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Bottom-Right: Big FIRE button + 2x/4x Scope + Koodo (Jump) + Jhuko (Crouch) + Reload */}
          <div className="flex items-end gap-1.5 md:gap-2.5 pointer-events-auto shrink-0" data-ui="true">
            <div className="flex flex-col gap-1.5 md:gap-2">
              <button
                type="button"
                tabIndex={-1}
                data-active={hud.scope > 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onScope();
                }}
                aria-label="Scope Zoom Badlo"
                className="touch-btn w-11 h-11 md:w-14 md:h-14 rounded-full flex flex-col items-center justify-center text-white cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 md:w-4 md:h-4 text-amber-300" />
                <span className="text-[9px] md:text-[10px] font-bold leading-none mt-0.5">
                  {hud.scope === 0 ? 'Scope' : `${hud.scope}x`}
                </span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-active={hud.reloading}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onReload();
                }}
                aria-label="AKM Reload Karein"
                className="touch-btn w-11 h-11 md:w-14 md:h-14 rounded-full flex items-center justify-center text-[9px] md:text-xs font-bold text-amber-100 cursor-pointer"
              >
                Reload
              </button>
            </div>

            <div className="flex flex-col items-center gap-1.5 md:gap-2">
              <div className="flex gap-1.5 md:gap-2">
                <button
                  type="button"
                  tabIndex={-1}
                  data-active={hud.crouching}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCrouch();
                  }}
                  aria-label="Jhuko Crouch"
                  className="touch-btn w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center text-[9px] md:text-[10px] font-bold text-white cursor-pointer"
                >
                  Jhuko
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onJump();
                  }}
                  aria-label="Koodo Jump"
                  className="touch-btn w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center text-[9px] md:text-[10px] font-bold text-white cursor-pointer"
                >
                  Koodo
                </button>
              </div>
              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onFireChange(true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onFireChange(false);
                }}
                onPointerCancel={() => onFireChange(false)}
                onPointerLeave={() => onFireChange(false)}
                aria-label="AKM Fire Button"
                className="touch-fire-btn w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] md:w-[92px] md:h-[92px] rounded-full flex flex-col items-center justify-center text-white font-display font-extrabold text-lg sm:text-xl md:text-2xl tracking-wider cursor-pointer"
              >
                FIRE
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
