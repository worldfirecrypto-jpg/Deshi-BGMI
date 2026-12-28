import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  Crosshair,
  Heart,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  RotateCcw,
  Shield,
  Smile,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EMOTE_PACK, VOICE_QUICK_CHAT, WEAPON_SPECS } from '../game/rules';
import type { EmoteId, HealItemId, HudSnapshot, MinimapData, PeekDir } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  crosshairRef: React.RefObject<HTMLDivElement | null>;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onFireChange: (active: boolean) => void;
  onSpinFireDrag: (dx: number, dy: number) => void;
  onScope: () => void;
  onJump: () => void;
  onCrouch: () => void;
  onProne: () => void;
  onPeek: (dir: PeekDir) => void;
  onThrowGrenade: () => void;
  onReload: () => void;
  onSprintChange: (active: boolean) => void;
  onToggleSprintLock: () => void;
  onJoystickMove: (nx: number, ny: number) => void;
  onSwitchSlot: (slot: 0 | 1) => void;
  onUseHeal: (item?: HealItemId) => void;
  onTriggerEmote: (id: EmoteId) => void;
  onSpeakChat: (line: string) => void;
  onEnterExitVehicle: () => void;
  onVehicleControls: (ctrl: { throttle?: number; steer?: number; brake?: boolean }) => void;
  onHorn: () => void;
  onJumpFromPlane: () => void;
  onOpenParachute: () => void;
  peekButtonsEnabled: boolean;
  buttonScale: number;
}

export function drawMinimap(canvas: HTMLCanvasElement | null, data: MinimapData): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const scale = w / 168;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#2d3b26';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(cx, cy);

  // Kacchi roads
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(-3.8 * scale, -67 * scale, 7.6 * scale, 134 * scale);
  ctx.fillRect(-67 * scale, 0.4 * scale, 134 * scale, 7.2 * scale);

  // Landmarks, Houses, Petrol Pump, Water Tank, Khet
  for (let i = 0; i < data.buildings.length; i++) {
    const b = data.buildings[i];
    ctx.fillStyle =
      b.kind === 'dhaba'
        ? '#d97706'
        : b.kind === 'pump'
          ? '#0284c7'
          : b.kind === 'tank'
            ? '#cbd5e1'
            : b.kind === 'farm'
              ? '#a1862d'
              : b.kind === 'house'
                ? '#9a4f38'
                : '#73685c';
    ctx.fillRect(
      (b.x - b.w / 2) * scale,
      (b.z - b.d / 2) * scale,
      Math.max(2, b.w * scale),
      Math.max(2, b.d * scale),
    );
  }

  // Vehicles (Thar = red, Truck = orange, Auto = yellow)
  for (let i = 0; i < data.vehicles.length; i++) {
    const v = data.vehicles[i];
    ctx.fillStyle = v.kind === 'thar' ? '#ef4444' : v.kind === 'truck' ? '#f97316' : '#facc15';
    ctx.fillRect(v.x * scale - 2.5, v.z * scale - 2.5, 5, 5);
  }

  // Next Safe Zone dashed ring
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(data.zone.targetCenterX * scale, data.zone.targetCenterZ * scale, Math.max(2, data.zone.targetRadius * scale), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Active Blue Zone wall circle
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(data.zone.centerX * scale, data.zone.centerZ * scale, Math.max(2, data.zone.radius * scale), 0, Math.PI * 2);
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
    } else if (Math.hypot(bot.x - data.playerX, bot.z - data.playerZ) < 36) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.beginPath();
      ctx.arc(bx, bz, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cargo Plane flight path (dashed white line) + golden airplane icon!
  if (data.plane) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(data.plane.startX * scale, data.plane.startZ * scale);
    ctx.lineTo(data.plane.endX * scale, data.plane.endZ * scale);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(data.plane.x * scale, data.plane.z * scale);
    ctx.rotate(-data.plane.yaw + Math.PI);
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(2, -1.5);
    ctx.lineTo(6.5, 1.5);
    ctx.lineTo(1.8, 1.5);
    ctx.lineTo(1.4, 5.5);
    ctx.lineTo(3.2, 6.6);
    ctx.lineTo(0, 5.8);
    ctx.lineTo(-3.2, 6.6);
    ctx.lineTo(-1.4, 5.5);
    ctx.lineTo(-1.8, 1.5);
    ctx.lineTo(-6.5, 1.5);
    ctx.lineTo(-2, -1.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Player directional arrow (hidden while sitting inside the plane so airplane icon stays clean)
  if (!data.plane || Math.hypot(data.playerX - data.plane.x, data.playerZ - data.plane.z) > 6) {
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
  }

  ctx.restore();
}

export function GameHUD({
  hud,
  minimapRef,
  crosshairRef,
  onPause,
  onRestart,
  onToggleMute,
  onToggleFullscreen,
  onFireChange,
  onSpinFireDrag,
  onScope,
  onJump,
  onCrouch,
  onProne,
  onPeek,
  onThrowGrenade,
  onReload,
  onSprintChange,
  onToggleSprintLock,
  onJoystickMove,
  onSwitchSlot,
  onUseHeal,
  onTriggerEmote,
  onSpeakChat,
  onEnterExitVehicle,
  onVehicleControls,
  onHorn,
  onJumpFromPlane,
  onOpenParachute,
  peekButtonsEnabled,
  buttonScale,
}: GameHUDProps) {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyPointerId = useRef<number | null>(null);
  const fireDragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [openMenu, setOpenMenu] = useState<'none' | 'voice' | 'emote' | 'heal'>('none');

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
    return () => {
      onJoystickMove(0, 0);
      onFireChange(false);
    };
  }, [onJoystickMove, onFireChange]);

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (hud.damageGhostHp / hud.maxHp) * 100));
  const totalHeals = hud.heals.medkit + hud.heals.bandage + hud.heals.energy;
  const activeSlot = hud.slots[hud.activeSlot];
  const isSkydiving =
    hud.parachutePhase === 'freefall' ||
    hud.parachutePhase === 'parachute' ||
    hud.parachutePhase === 'landing';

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

      {/* 2x / 4x / 8x Optical Scope Overlay (behind HUD chrome so counters stay readable) */}
      {hud.scope > 0 && (
        <div
          className="fixed inset-0 z-0 pointer-events-none flex items-center justify-center"
          style={{
            background:
              hud.scope === 8
                ? 'radial-gradient(circle at center, transparent 18%, rgba(0,0,0,0.94) 21%, rgba(0,0,0,0.98) 100%)'
                : hud.scope === 4
                  ? 'radial-gradient(circle at center, transparent 22%, rgba(0,0,0,0.9) 25%, rgba(0,0,0,0.96) 100%)'
                  : 'radial-gradient(circle at center, transparent 28%, rgba(0,0,0,0.85) 32%, rgba(0,0,0,0.93) 100%)',
          }}
        >
          <div className="relative w-[min(64vh,64vw)] h-[min(64vh,64vw)] rounded-full border-2 border-stone-500/80 flex items-center justify-center">
            <div className="absolute inset-x-0 top-1/2 h-[1.5px] bg-stone-950/90" />
            <div className="absolute inset-y-0 left-1/2 w-[1.5px] bg-stone-950/90" />
            {hud.scope === 8 && (
              <>
                <div className="absolute w-24 h-[1px] bg-amber-300/60 top-[56%]" />
                <div className="absolute w-16 h-[1px] bg-amber-300/50 top-[62%]" />
              </>
            )}
            <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
            <span className="absolute bottom-6 font-mono-num text-xs font-bold text-amber-300 hud-text-stroke">
              {hud.scope}x SCOPE
            </span>
          </div>
        </div>
      )}

      {/* Peek Left (<) / Right (>) Buttons when Scope is active & enabled in Settings */}
      {peekButtonsEnabled && hud.scope > 0 && !hud.inVehicle && hud.parachutePhase === 'none' && (
        <div
          data-ui="true"
          className="fixed z-20 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(86vw,540px)] flex items-center justify-between pointer-events-none"
        >
          <button
            type="button"
            tabIndex={-1}
            data-active={hud.peek === -1}
            onPointerDown={(e) => {
              e.stopPropagation();
              onPeek(hud.peek === -1 ? 0 : -1);
            }}
            aria-label="Baayein Jhanko Peek Left"
            className={`touch-btn pointer-events-auto w-11 h-11 md:w-12 md:h-12 rounded-full font-display font-extrabold text-xl cursor-pointer ${
              hud.peek === -1 ? 'border-amber-400 text-amber-300 bg-amber-500/30' : 'text-white'
            }`}
          >
            &lt;
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-active={hud.peek === 1}
            onPointerDown={(e) => {
              e.stopPropagation();
              onPeek(hud.peek === 1 ? 0 : 1);
            }}
            aria-label="Daayein Jhanko Peek Right"
            className={`touch-btn pointer-events-auto w-11 h-11 md:w-12 md:h-12 rounded-full font-display font-extrabold text-xl cursor-pointer ${
              hud.peek === 1 ? 'border-amber-400 text-amber-300 bg-amber-500/30' : 'text-white'
            }`}
          >
            &gt;
          </button>
        </div>
      )}

      {/* Center Dynamic Crosshair & Hit Marker */}
      {!hud.inVehicle && hud.parachutePhase !== 'plane_interior' && hud.parachutePhase !== 'plane_flying' && (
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
          {hud.hitMarker !== 'none' && (
            <svg viewBox="0 0 36 36" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9">
              <path
                d="M7 7 L14 14 M29 7 L22 14 M7 29 L14 22 M29 29 L22 22"
                stroke={hud.hitMarker === 'kill' || hud.hitMarker === 'headshot' ? '#ef4444' : '#ffffff'}
                strokeWidth={hud.hitMarker === 'kill' ? 3.2 : 2.4}
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>
      )}

      {/* BGMI Directional Red Hit-Arc Indicator showing bullet direction */}
      {!hud.inVehicle && hud.parachutePhase === 'none' && hud.hitAngleRad !== null && (
        <div
          aria-hidden="true"
          data-testid="hit-direction-arc"
          className="fixed left-1/2 top-1/2 pointer-events-none w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center"
          style={{ transform: `translate(-50%, -50%) rotate(${hud.hitAngleRad}rad)` }}
        >
          <svg viewBox="0 0 100 100" className="w-full h-full">
            <path
              d="M 28 14 A 42 42 0 0 1 72 14"
              fill="none"
              stroke="#ef4444"
              strokeWidth="6.5"
              strokeLinecap="round"
              opacity="0.92"
            />
          </svg>
        </div>
      )}

      {/* Top Row: Minimap Radar (left) | Alive/Kills/Zone + Voice/Fullscreen/Audio/Pause (right) */}
      <div className="relative z-10 flex items-start justify-between p-2 md:p-3.5 gap-1.5">
        <div className="flex flex-col gap-1 shrink-0">
          <div className="tactical-panel rounded-md overflow-hidden p-0.5 w-[68px] h-[68px] sm:w-[92px] sm:h-[92px] md:w-[126px] md:h-[126px]">
            <canvas ref={minimapRef} width={132} height={132} className="w-full h-full block rounded-sm" />
          </div>
          <div className="flex flex-col gap-0.5 max-w-[180px] md:max-w-[235px]">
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

        {/* Top-Right: Alive / Kills / Zone + Voice, Full Screen, Mute, Pause, Restart */}
        <div className="flex items-center gap-1 md:gap-1.5 shrink-0 flex-wrap justify-end max-w-[76vw]">
          <div className="tactical-panel rounded-md px-2 py-1 md:px-3.5 md:py-1.5 flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-[9px] md:text-[11px] uppercase tracking-wider text-stone-300 font-semibold">Zinda</span>
              <span className="font-mono-num text-sm sm:text-base md:text-lg font-bold text-amber-300 leading-none">{hud.alive}</span>
            </div>
            <span className="w-[1px] h-3.5 bg-white/15 shrink-0" />
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-[9px] md:text-[11px] uppercase tracking-wider text-stone-300 font-semibold">Shikaar</span>
              <span className="font-mono-num text-sm sm:text-base md:text-lg font-bold text-red-400 leading-none">{hud.kills}</span>
            </div>
            <span className="w-[1px] h-3.5 bg-white/15 shrink-0" />
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span className="text-[9px] md:text-[11px] uppercase tracking-wider text-sky-300 font-semibold">
                {hud.zoneShrinking ? `Z${hud.zonePhase}↓` : `Z${hud.zonePhase}`}
              </span>
              <span className="font-mono-num text-xs sm:text-sm md:text-base font-bold text-white leading-none">{hud.zoneTimer}s</span>
            </div>
          </div>

          <div className="flex items-center gap-1 md:gap-1.5 pointer-events-auto shrink-0" data-ui="true">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setOpenMenu((m) => (m === 'voice' ? 'none' : 'voice'));
            }}
            aria-label="Bol Voice Chat"
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-md tactical-panel flex items-center justify-center cursor-pointer ${
              openMenu === 'voice' ? 'border-amber-400 text-amber-300' : 'text-amber-100 hover:border-amber-400'
            }`}
          >
            <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            aria-label={hud.isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
          >
            {hud.isFullscreen ? <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Awaz Chalu Karein' : 'Awaz Band Karein'}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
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
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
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
            className="hidden sm:flex w-9 h-9 rounded-md tactical-panel items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          </div>
        </div>
      </div>

      {/* Quick-Chat Voice Dropdown */}
      {openMenu === 'voice' && (
        <div
          data-ui="true"
          className="fixed z-20 top-12 right-2 md:right-4 pointer-events-auto tactical-panel rounded-md p-2 flex flex-col gap-1 max-w-[230px]"
        >
          <div className="text-[10px] font-bold uppercase text-amber-300 px-1">Deshi Voice-Pack</div>
          {VOICE_QUICK_CHAT.map((line) => (
            <button
              key={line}
              type="button"
              onClick={() => {
                onSpeakChat(line);
                setOpenMenu('none');
              }}
              className="text-left text-xs text-stone-100 px-2 py-1.5 rounded bg-black/35 hover:bg-amber-400/25 border border-white/10 cursor-pointer"
            >
              {line}
            </button>
          ))}
        </div>
      )}

      {/* Emote Wheel Dropdown */}
      {openMenu === 'emote' && (
        <div
          data-ui="true"
          className="fixed z-20 bottom-32 right-3 md:right-6 pointer-events-auto tactical-panel rounded-md p-2 grid grid-cols-2 gap-1.5 w-[210px]"
        >
          {EMOTE_PACK.map((em) => (
            <button
              key={em.id}
              type="button"
              onClick={() => {
                onTriggerEmote(em.id);
                setOpenMenu('none');
              }}
              className="px-2 py-2 rounded text-[11px] font-bold text-amber-100 bg-black/40 hover:bg-amber-400/30 border border-white/15 cursor-pointer"
            >
              {em.name}
            </button>
          ))}
        </div>
      )}

      {/* Heal Picker Dropdown */}
      {openMenu === 'heal' && (
        <div
          data-ui="true"
          className="fixed z-20 bottom-32 left-3 md:left-6 pointer-events-auto tactical-panel rounded-md p-2 flex flex-col gap-1 w-[165px]"
        >
          {(['medkit', 'bandage', 'energy'] as HealItemId[]).map((item) => (
            <button
              key={item}
              type="button"
              disabled={hud.heals[item] <= 0}
              onClick={() => {
                onUseHeal(item);
                setOpenMenu('none');
              }}
              className="flex items-center justify-between px-2.5 py-1.5 rounded text-xs font-semibold bg-black/40 border border-white/10 text-stone-100 disabled:opacity-40 cursor-pointer hover:border-amber-400"
            >
              <span className="capitalize">{item === 'energy' ? 'Energy Drink' : item}</span>
              <span className="font-mono-num text-amber-300">x{hud.heals[item]}</span>
            </button>
          ))}
        </div>
      )}

      {/* Transient Hinglish Notice / Zone Warning / Voice Caption */}
      <div className="fixed z-10 top-[76px] md:top-[64px] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none max-w-[90vw]">
        {(hud.parachutePhase === 'plane_interior' || hud.parachutePhase === 'plane_flying') && (
          <div className="flex items-center gap-2 px-3 py-1 rounded-sm font-mono-num text-xs sm:text-sm font-bold tracking-wide border border-amber-300/80" style={{ background: 'rgba(18, 22, 27, 0.88)', color: '#fde68a' }}>
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: hud.parachutePhase === 'plane_flying' ? '#22c55e' : '#ef4444' }} />
            <span>
              {hud.parachutePhase === 'plane_interior'
                ? `Cargo Cabin · Ramp ${Math.max(0, hud.planeCabinTimer).toFixed(1)}s`
                : 'Deshi Flight · Jump Window'}
            </span>
            <span className="text-white">· {hud.altitude}m</span>
          </div>
        )}
        {(hud.parachutePhase === 'freefall' || hud.parachutePhase === 'parachute') && (
          <span
            className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-sm font-mono-num text-xs sm:text-sm font-bold tracking-wide border border-amber-300/70"
            style={{ background: 'rgba(18, 22, 27, 0.85)', color: '#fde68a' }}
          >
            <span>{hud.parachutePhase === 'parachute' ? 'Tiranga Chute' : 'Freefall'}</span>
            <span className="text-white">↓ {hud.altitude}m</span>
          </span>
        )}
        {(hud.noticeText || hud.outsideZone) && (
          <span
            className="inline-block px-3 py-0.5 rounded-sm font-display text-sm sm:text-base md:text-lg font-bold tracking-wide hud-text-stroke whitespace-nowrap"
            style={{
              background: hud.outsideZone ? 'rgba(3, 105, 161, 0.85)' : 'rgba(18, 22, 27, 0.78)',
              color: hud.outsideZone ? '#e0f2fe' : '#fde68a',
            }}
          >
            {hud.outsideZone ? `Blue Zone se bahar! Safe Zone ${hud.zoneDistance}m` : hud.noticeText}
          </span>
        )}
        {hud.voiceCaption && (
          <span className="inline-block px-3 py-0.5 rounded-sm text-[11px] sm:text-xs font-semibold text-white bg-black/65 border border-amber-400/50 whitespace-nowrap">
            &ldquo;{hud.voiceCaption}&rdquo;
          </span>
        )}
      </div>

      {/* Drive (Gaadi Chalao) Popup when near parked Thar or Auto */}
      {!hud.inVehicle && hud.nearbyVehicle && (
        <div
          data-ui="true"
          className="fixed z-20 bottom-[132px] md:bottom-[120px] right-4 md:right-10 pointer-events-auto"
        >
          <button
            type="button"
            onClick={onEnterExitVehicle}
            className="flex items-center gap-2 px-4 py-2 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-extrabold text-base sm:text-lg border-2 border-amber-100 shadow-lg cursor-pointer"
          >
            <Car className="w-4 h-4" />
            <span>Drive ({hud.nearbyVehicle === 'thar' ? 'Thar' : hud.nearbyVehicle === 'truck' ? 'Truck' : 'Auto'})</span>
          </button>
        </div>
      )}

      {/* Bottom Controls Row: Plane Jump Mode vs Driving Mode vs On-Foot Mode */}
      <div className="fixed z-10 inset-x-0 bottom-0 flex flex-col gap-1.5 p-2 sm:p-3 md:p-4">
        {hud.parachutePhase === 'plane_interior' || hud.parachutePhase === 'plane_flying' ? (
          <div className="flex items-end justify-between gap-3 w-full px-1 pb-1">
            <div className="tactical-panel rounded-md px-3.5 py-2 flex flex-col gap-0.5 pointer-events-none">
              <div className="text-[10px] uppercase tracking-wider font-bold text-amber-300">
                Deshi Military Cargo Plane
              </div>
              <div className="flex items-center gap-2 text-sm sm:text-base font-display font-extrabold text-white">
                <span>Seats Par Baithe Log:</span>
                <span className="font-mono-num text-amber-300">{hud.planeSeated}</span>
              </div>
              <div className="text-[10px] text-stone-300">
                {hud.parachutePhase === 'plane_interior'
                  ? 'Ungli se 360° cabin ghumao · Darwaza khul raha hai...'
                  : 'Apni pasand ke gaon / dhabe par koodne ke liye dabao!'}
              </div>
            </div>

            <div className="pointer-events-auto" data-ui="true">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onJumpFromPlane();
                }}
                className="px-6 py-3 sm:px-8 sm:py-3.5 rounded-md bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-stone-950 font-display font-extrabold text-lg sm:text-2xl tracking-wide border-2 border-amber-100 shadow-2xl cursor-pointer active:scale-95 transition-transform"
              >
                Jump (Koodo)
              </button>
            </div>
          </div>
        ) : hud.inVehicle ? (
          <div className="flex items-end justify-between gap-2 w-full">
            {/* Left Steering */}
            <div className="flex items-center gap-2 pointer-events-auto" data-ui="true">
              <button
                type="button"
                onPointerDown={() => onVehicleControls({ steer: 1 })}
                onPointerUp={() => onVehicleControls({ steer: 0 })}
                onPointerCancel={() => onVehicleControls({ steer: 0 })}
                onPointerLeave={() => onVehicleControls({ steer: 0 })}
                className="touch-btn w-14 h-14 md:w-16 md:h-16 rounded-full font-display font-bold text-xl text-white cursor-pointer"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={() => onVehicleControls({ steer: -1 })}
                onPointerUp={() => onVehicleControls({ steer: 0 })}
                onPointerCancel={() => onVehicleControls({ steer: 0 })}
                onPointerLeave={() => onVehicleControls({ steer: 0 })}
                className="touch-btn w-14 h-14 md:w-16 md:h-16 rounded-full font-display font-bold text-xl text-white cursor-pointer"
              >
                ▶
              </button>
            </div>

            {/* Center Speedometer */}
            <div className="tactical-panel rounded-md px-4 py-1.5 flex items-baseline gap-2">
              <span className="text-[11px] uppercase font-bold text-amber-300">
                {hud.inVehicle === 'thar' ? 'Deshi Thar' : hud.inVehicle === 'truck' ? 'Deshi Truck' : 'Auto-Rickshaw'}
              </span>
              <span className="font-mono-num text-xl md:text-2xl font-bold text-white leading-none">{hud.vehicleSpeed}</span>
              <span className="text-[10px] text-stone-300">km/h</span>
            </div>

            {/* Right Drive Pedals */}
            <div className="flex items-end gap-2 pointer-events-auto" data-ui="true">
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={onHorn}
                  className="touch-btn px-3 py-1.5 rounded-md text-xs font-bold text-amber-200 cursor-pointer"
                >
                  Horn
                </button>
                <button
                  type="button"
                  onClick={onEnterExitVehicle}
                  className="px-3 py-1.5 rounded-md text-xs font-bold bg-red-600/85 hover:bg-red-500 border border-red-200/70 text-white cursor-pointer"
                >
                  Exit (Utro)
                </button>
              </div>
              <button
                type="button"
                onPointerDown={() => onVehicleControls({ brake: true })}
                onPointerUp={() => onVehicleControls({ brake: false })}
                onPointerCancel={() => onVehicleControls({ brake: false })}
                onPointerLeave={() => onVehicleControls({ brake: false })}
                className="touch-btn w-14 h-14 md:w-16 md:h-16 rounded-full text-xs font-bold text-red-200 cursor-pointer"
              >
                Brake
              </button>
              <button
                type="button"
                onPointerDown={() => onVehicleControls({ throttle: 1 })}
                onPointerUp={() => onVehicleControls({ throttle: 0 })}
                onPointerCancel={() => onVehicleControls({ throttle: 0 })}
                onPointerLeave={() => onVehicleControls({ throttle: 0 })}
                className="touch-fire-btn w-16 h-16 md:w-20 md:h-20 rounded-full text-sm font-display font-extrabold text-white cursor-pointer"
              >
                Race
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end justify-between gap-2 w-full">
            {/* Bottom-Left: Joystick + Sprint Lock + Heal Button */}
            <div
              className="flex flex-col items-start gap-1.5 pointer-events-auto shrink-0"
              style={{ transform: `scale(${buttonScale})`, transformOrigin: 'bottom left' }}
              data-ui="true"
            >
              {isSkydiving ? (
                <div className="px-2.5 py-1 rounded-sm bg-black/60 border border-amber-300/60 text-[10px] font-bold text-amber-200 tracking-wide">
                  {hud.parachutePhase === 'freefall' ? 'Glide / Dive · Udo' : 'Tiranga Parachute'}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    tabIndex={-1}
                    data-active={hud.sprintLock || hud.sprinting}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleSprintLock();
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSprintChange(true);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      onSprintChange(false);
                    }}
                    className="touch-btn px-2 py-1 rounded-md text-[10px] font-bold text-amber-100 cursor-pointer flex items-center gap-1"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Daudo</span>
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setOpenMenu((m) => (m === 'heal' ? 'none' : 'heal'));
                    }}
                    className="touch-btn px-2 py-1 rounded-md text-[10px] font-bold text-emerald-200 cursor-pointer flex items-center gap-1"
                  >
                    <Heart className="w-3 h-3 text-emerald-400" />
                    <span>Heal ({totalHeals})</span>
                  </button>
                </div>
              )}
              <div
                ref={joyBaseRef}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  joyPointerId.current = e.pointerId;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateJoystick(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (joyPointerId.current !== e.pointerId) return;
                  e.stopPropagation();
                  updateJoystick(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (joyPointerId.current !== e.pointerId) return;
                  e.stopPropagation();
                  joyPointerId.current = null;
                  setJoyKnob({ x: 0, y: 0 });
                  onJoystickMove(0, 0);
                }}
                onPointerCancel={() => {
                  joyPointerId.current = null;
                  setJoyKnob({ x: 0, y: 0 });
                  onJoystickMove(0, 0);
                }}
                aria-label="Move Joystick"
                className="relative w-[78px] h-[78px] sm:w-[94px] sm:h-[94px] md:w-[112px] md:h-[112px] rounded-full border-2 border-white/35 bg-black/40 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
              >
                <div className="w-[26px] h-[26px] rounded-full border border-white/25" />
                <div
                  className="absolute w-8 h-8 sm:w-10 sm:h-10 md:w-11 md:h-11 rounded-full bg-amber-400/85 border-2 border-amber-100 shadow-lg pointer-events-none"
                  style={{ transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)` }}
                />
              </div>
            </div>

            {/* Bottom-Center: Armor Badges + HP/Boost Bar + 2 Gun Switch Slots (hidden while skydiving) */}
            {!isSkydiving && (
              <div className="flex flex-col items-center gap-1 min-w-[160px] max-w-[300px] flex-1 pointer-events-auto" data-ui="true">
                {/* Two Active Gun Switch Slots */}
                <div className="flex items-center gap-1.5 w-full">
                  {([0, 1] as const).map((idx) => {
                    const s = hud.slots[idx];
                    const active = hud.activeSlot === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSwitchSlot(idx);
                        }}
                        className={`flex-1 px-2 py-1 rounded-sm text-left border cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-400/25 border-amber-400 text-amber-100'
                            : 'bg-black/45 border-white/15 text-stone-300 hover:border-white/40'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-1 whitespace-nowrap">
                          <span className="text-[10px] font-bold truncate">{WEAPON_SPECS[s.id].name}</span>
                          <span className="font-mono-num text-[10px] text-amber-300">
                            {s.magAmmo}/{s.reserveAmmo}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {hud.reloading && (
                  <div className="w-full h-1 rounded-full bg-black/70 overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
                  </div>
                )}

                {/* HP + Boost + Armor Level Readout */}
                <div className="tactical-panel rounded-md px-2.5 py-1 w-full flex flex-col gap-1 pointer-events-none">
                  <div className="flex items-center justify-between gap-2 text-[10px] whitespace-nowrap">
                    <div className="flex items-center gap-1.5 font-mono-num font-bold text-stone-200">
                      <Shield className="w-3 h-3 text-sky-300" />
                      <span>H{hud.armor.helmetLevel}</span>
                      <span>V{hud.armor.vestLevel}</span>
                    </div>
                    <div className="font-mono-num font-bold text-white">
                      HP {hud.hp} · {activeSlot.magAmmo}/{activeSlot.reserveAmmo}
                    </div>
                  </div>
                  {hud.boost > 0 && (
                    <div className="h-1 w-full bg-stone-900 rounded-sm overflow-hidden">
                      <div className="h-full bg-sky-400" style={{ width: `${Math.min(100, hud.boost)}%` }} />
                    </div>
                  )}
                  <div className="relative h-2 w-full bg-stone-900/90 rounded-sm overflow-hidden border border-white/10">
                    <div className="absolute inset-y-0 left-0 bg-red-500/80 transition-all duration-200" style={{ width: `${ghostPct}%` }} />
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
            )}

            {/* Bottom-Right: Open Parachute (in freefall) OR combat action cluster */}
            <div
              className="flex items-end gap-1.5 md:gap-2 pointer-events-auto shrink-0"
              style={{ transform: `scale(${buttonScale})`, transformOrigin: 'bottom right' }}
              data-ui="true"
            >
              {hud.parachutePhase === 'freefall' && hud.canOpenParachute && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenParachute();
                  }}
                  className="px-4 py-2.5 sm:px-5 sm:py-3 rounded-md bg-gradient-to-r from-orange-500 via-stone-100 to-emerald-600 text-stone-950 font-display font-extrabold text-sm sm:text-base border-2 border-white shadow-xl cursor-pointer active:scale-95 transition-transform mr-1"
                >
                  Open Parachute
                </button>
              )}
              {!isSkydiving && (
                <>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={hud.grenades <= 0 || hud.parachutePhase !== 'none'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onThrowGrenade();
                  }}
                  aria-label="Bam Grenade Feko"
                  className="touch-btn w-10 h-10 md:w-12 md:h-12 rounded-full flex flex-col items-center justify-center text-orange-200 disabled:opacity-40 cursor-pointer"
                >
                  <span className="text-[9px] font-bold leading-none">Bam</span>
                  <span className="font-mono-num text-[9px] text-amber-300 leading-none">({hud.grenades})</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setOpenMenu((m) => (m === 'emote' ? 'none' : 'emote'));
                  }}
                  aria-label="Emote Dance"
                  className="touch-btn w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center text-amber-200 cursor-pointer"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-active={hud.scope > 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onScope();
                  }}
                  aria-label="Scope Zoom Badlo"
                  className="touch-btn w-10 h-10 md:w-12 md:h-12 rounded-full flex flex-col items-center justify-center text-white cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5 text-amber-300" />
                  <span className="text-[9px] font-bold leading-none">{hud.scope === 0 ? `${hud.maxScope}x` : `${hud.scope}x`}</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-active={hud.reloading}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onReload();
                  }}
                  aria-label="Reload Karein"
                  className="touch-btn w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center text-[9px] md:text-[10px] font-bold text-amber-100 cursor-pointer"
                >
                  Reload
                </button>
              </div>

              <div className="flex flex-col items-center gap-1.5">
                <div className="flex gap-1">
                  <button
                    type="button"
                    tabIndex={-1}
                    data-active={hud.prone}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onProne();
                    }}
                    aria-label="Leto Prone"
                    className={`touch-btn w-9 h-9 md:w-11 md:h-11 rounded-full flex items-center justify-center text-[9px] font-bold cursor-pointer ${
                      hud.prone ? 'text-amber-300 border-amber-400' : 'text-white'
                    }`}
                  >
                    Leto
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-active={hud.crouching}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCrouch();
                    }}
                    aria-label="Jhuko Crouch"
                    className="touch-btn w-9 h-9 md:w-11 md:h-11 rounded-full flex items-center justify-center text-[9px] font-bold text-white cursor-pointer"
                  >
                    Jhuko
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-active={hud.canVault}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onJump();
                    }}
                    aria-label={hud.canVault ? 'Deewar Par Chhalang Vault' : 'Koodo Jump'}
                    className={`touch-btn w-9 h-9 md:w-11 md:h-11 rounded-full flex items-center justify-center text-[9px] font-bold cursor-pointer ${
                      hud.canVault ? 'border-amber-400 text-amber-300 bg-amber-500/25' : 'text-white'
                    }`}
                  >
                    {hud.canVault ? 'Vault' : 'Koodo'}
                  </button>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  data-fire-btn="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore if unsupported
                    }
                    fireDragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
                    onFireChange(true);
                  }}
                  onPointerMove={(e) => {
                    e.stopPropagation();
                    if (fireDragRef.current && fireDragRef.current.id === e.pointerId) {
                      const dx = e.clientX - fireDragRef.current.x;
                      const dy = e.clientY - fireDragRef.current.y;
                      fireDragRef.current.x = e.clientX;
                      fireDragRef.current.y = e.clientY;
                      onSpinFireDrag(dx, dy);
                    }
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if (fireDragRef.current && fireDragRef.current.id === e.pointerId) {
                      fireDragRef.current = null;
                    }
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // ignore
                    }
                    onFireChange(false);
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    if (fireDragRef.current && fireDragRef.current.id === e.pointerId) {
                      fireDragRef.current = null;
                    }
                    onFireChange(false);
                  }}
                  aria-label="Spin Fire Button"
                  className="touch-fire-btn touch-none w-[66px] h-[66px] sm:w-[76px] sm:h-[76px] md:w-[90px] md:h-[90px] rounded-full flex flex-col items-center justify-center text-white font-display font-extrabold leading-none cursor-pointer"
                >
                  <span className="text-lg sm:text-xl tracking-wider">FIRE</span>
                  <span className="text-[9px] font-sans font-bold text-amber-100/90 tracking-tight mt-0.5">
                    360° Aim
                  </span>
                </button>
              </div>
              </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
