import React, { useRef, useState } from 'react';
import {
  Award,
  Backpack,
  Coins,
  Gift,
  Maximize2,
  Minimize2,
  Settings,
  Smile,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { EMOTE_PACK, OUTFIT_PACK, WEAPON_SPECS, getOutfitSpec } from '../game/rules';
import {
  canClaimDailyReward,
  computeWinRatio,
  type GameModeId,
  type GameSettings,
  type GraphicsQuality,
  type PlayerProfile,
} from '../game/settings';
import type { EmoteId, OutfitId, WeaponId } from '../game/types';

interface TitleOverlayProps {
  muted: boolean;
  isFullscreen: boolean;
  outfit: OutfitId;
  activeEmote: EmoteId | null;
  profile: PlayerProfile;
  settings: GameSettings;
  onStart: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSelectOutfit: (id: OutfitId) => void;
  onSelectPrimaryWeapon: (id: WeaponId) => void;
  onSelectMode: (mode: GameModeId) => void;
  onClaimDaily: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onTriggerEmote: (id: EmoteId) => void;
  onRotateCharacter: (deltaRad: number) => void;
}

const WEAPON_LIST: WeaponId[] = ['akm', 'm416', 'awm', 'katta'];

export function TitleOverlay({
  muted,
  isFullscreen,
  outfit,
  activeEmote,
  profile,
  settings,
  onStart,
  onToggleMute,
  onToggleFullscreen,
  onSelectOutfit,
  onSelectPrimaryWeapon,
  onSelectMode,
  onClaimDaily,
  onUpdateSettings,
  onTriggerEmote,
  onRotateCharacter,
}: TitleOverlayProps) {
  const [drawer, setDrawer] = useState<'none' | 'inventory' | 'stats' | 'emotes' | 'settings'>('none');
  const [invTab, setInvTab] = useState<'outfits' | 'guns'>('outfits');
  const [setTab, setSetTab] = useState<'graphics' | 'basic' | 'sensitivity' | 'controls'>('graphics');
  const [rewardToast, setRewardToast] = useState('');
  const dragX = useRef<number | null>(null);

  const canClaim = canClaimDailyReward(profile);
  const activeOutfitSpec = getOutfitSpec(outfit);
  const winRatio = computeWinRatio(profile.wins, profile.matches);

  const handleStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragX.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handleStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragX.current === null) return;
    const dx = e.clientX - dragX.current;
    dragX.current = e.clientX;
    onRotateCharacter(dx * 0.012);
  };
  const handleStageUp = () => {
    dragX.current = null;
  };

  const handleClaim = () => {
    if (!canClaim) {
      setRewardToast('Aaj ka gift le chuke ho! Kal aana.');
      window.setTimeout(() => setRewardToast(''), 2200);
      return;
    }
    onClaimDaily();
    setRewardToast('+500 BP & +30 UC Mil Gaya!');
    window.setTimeout(() => setRewardToast(''), 2600);
  };

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4 md:p-5 pointer-events-none select-none overflow-hidden"
      style={{
        background:
          'linear-gradient(180deg, rgba(12,15,19,0.42) 0%, rgba(12,15,19,0.02) 45%, rgba(10,12,16,0.68) 100%)',
      }}
    >
      {/* Center 360-degree drag stage for spinning the 3D Hero in the Army Camp Lobby */}
      <div
        onPointerDown={handleStageDown}
        onPointerMove={handleStageMove}
        onPointerUp={handleStageUp}
        onPointerCancel={handleStageUp}
        aria-label="Character 360 Ghumao"
        className="fixed inset-y-16 left-[28%] right-[24%] pointer-events-auto cursor-grab active:cursor-grabbing z-0"
      />

      {/* TOP ROW: Top-Left (Profile + Mode + Big Yellow/Orange START) | Top-Right (BP, UC, Gift, Audio, FullScreen) */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        {/* Top-Left BGMI Cluster */}
        <div className="flex flex-col items-start gap-1.5 sm:gap-2 pointer-events-auto">
          {/* Player Profile Card */}
          <div className="tactical-panel rounded-md px-2 py-1 sm:px-3.5 sm:py-2 flex items-center gap-2 sm:gap-2.5">
            <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-md bg-amber-500/25 border border-amber-400 flex items-center justify-center font-display font-extrabold text-amber-300 text-sm sm:text-lg">
              DH
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-bold text-xs sm:text-base text-white tracking-wide">
                  {profile.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/60 font-mono-num text-[9px] font-bold text-amber-200">
                  Lv.{profile.level}
                </span>
              </div>
              <div className="text-[10px] sm:text-xs font-semibold text-amber-300">
                Rank: {profile.rank}
              </div>
            </div>
          </div>

          {/* Mode Selector (Deshi Erangel Classic / TDM 4v4) */}
          <div className="tactical-panel rounded-md p-0.5 sm:p-1 flex items-center gap-1">
            {([
              { id: 'classic', label: 'Deshi Erangel Classic' },
              { id: 'tdm', label: 'TDM 4v4' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMode(m.id)}
                className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded text-[10px] sm:text-[11px] font-bold cursor-pointer whitespace-nowrap border transition-colors ${
                  profile.mode === m.id
                    ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                    : 'bg-transparent border-transparent text-stone-300 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Big BGMI Yellow/Orange START Button */}
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-4 py-1.5 lg:px-7 lg:py-3 rounded-md font-display font-extrabold text-base sm:text-lg lg:text-2xl tracking-wider text-stone-950 bg-gradient-to-b from-amber-300 to-orange-500 hover:from-amber-200 hover:to-orange-400 active:scale-95 transition-transform cursor-pointer border-2 border-amber-100 shadow-[0_8px_24px_rgba(245,158,11,0.5)] whitespace-nowrap"
          >
            START · Match Shuru
          </button>
        </div>

        {/* Center Top Emblem (hidden on very short mobile screens to keep camp clear) */}
        <div className="hidden lg:flex flex-col items-center pointer-events-none">
          <svg
            viewBox="0 0 420 84"
            className="w-[260px] h-auto drop-shadow-[0_6px_16px_rgba(0,0,0,0.85)]"
            aria-label="DESHI BGMI - ULTRA REALISTIC"
            role="img"
          >
            <defs>
              <linearGradient id="deshiGold" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffe58f" />
                <stop offset="55%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
            </defs>
            <text
              x="210"
              y="56"
              textAnchor="middle"
              fontFamily="Barlow Condensed, Impact, sans-serif"
              fontWeight="800"
              fontSize="66"
              letterSpacing="2"
              fill="url(#deshiGold)"
              stroke="#1b1208"
              strokeWidth="10"
              paintOrder="stroke fill"
            >
              DESHI BGMI
            </text>
            <text
              x="210"
              y="78"
              textAnchor="middle"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="14"
              letterSpacing="6"
              fill="#fff8eb"
              stroke="#120d08"
              strokeWidth="4"
              paintOrder="stroke fill"
            >
              ARMY CAMP LOBBY
            </text>
          </svg>
        </div>

        {/* Top-Right: BP Coins, UC Balance, Daily Gift, Mute, FullScreen */}
        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            <div className="tactical-panel rounded-md px-2.5 py-1.5 flex items-center gap-2.5 font-mono-num text-xs font-bold whitespace-nowrap">
              <span className="flex items-center gap-1 text-amber-300">
                <Coins className="w-3.5 h-3.5" />
                <span>{profile.bp} BP</span>
              </span>
              <span className="w-[1px] h-3 bg-white/15" />
              <span className="text-sky-300">{profile.uc} UC</span>
            </div>

            <button
              type="button"
              onClick={handleClaim}
              aria-label="Daily Reward Gift"
              className={`relative flex items-center gap-1 px-2.5 py-1.5 rounded-md tactical-panel text-xs font-bold cursor-pointer whitespace-nowrap ${
                canClaim
                  ? 'border-amber-400 text-amber-200 bg-amber-500/20'
                  : 'text-stone-300 hover:border-amber-400'
              }`}
            >
              <Gift className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">{canClaim ? 'Daily Reward' : 'Claimed'}</span>
              {canClaim && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 border border-white" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
              className="w-8 h-8 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-amber-400" /> : <Maximize2 className="w-4 h-4 text-amber-400" />}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Awaz Chalu Karein' : 'Awaz Band Karein'}
              className="w-8 h-8 rounded-md tactical-panel flex items-center justify-center text-amber-100 hover:border-amber-400 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
            </button>
          </div>
          {rewardToast && (
            <div className="px-2.5 py-1 rounded bg-emerald-600/90 border border-emerald-200 text-white text-xs font-bold">
              {rewardToast}
            </div>
          )}
        </div>
      </div>

      {/* Center Popups / Drawers (Inventory, Career Stats, Emotes, Settings) */}
      {drawer !== 'none' && (
        <div
          data-ui="true"
          className="fixed z-30 inset-x-0 bottom-[62px] sm:bottom-[68px] flex justify-center px-3 pointer-events-none"
        >
          <div className="tactical-panel rounded-lg p-3 sm:p-4 pointer-events-auto w-full max-w-[540px] max-h-[62vh] overflow-y-auto border-amber-400/50 bg-[#11151b]/92">
            <div className="flex items-center justify-between border-b border-white/15 pb-2 mb-3">
              <h2 className="font-display font-bold text-lg sm:text-xl text-amber-300 tracking-wide">
                {drawer === 'inventory'
                  ? 'Inventory (Kapde & Guns)'
                  : drawer === 'stats'
                    ? 'Career & Stats'
                    : drawer === 'emotes'
                      ? 'Emotes (Lobby Dance)'
                      : 'Settings (Game Control)'}
              </h2>
              <button
                type="button"
                onClick={() => setDrawer('none')}
                aria-label="Band Karein"
                className="w-7 h-7 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center text-stone-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {drawer === 'inventory' && (
              <div>
                <div className="flex gap-1.5 mb-2.5">
                  <button
                    type="button"
                    onClick={() => setInvTab('outfits')}
                    className={`px-3 py-1 rounded text-xs font-bold cursor-pointer border ${
                      invTab === 'outfits' ? 'bg-amber-400/25 border-amber-400 text-amber-200' : 'bg-black/30 border-white/10 text-stone-300'
                    }`}
                  >
                    Outfits (Kapde)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvTab('guns')}
                    className={`px-3 py-1 rounded text-xs font-bold cursor-pointer border ${
                      invTab === 'guns' ? 'bg-amber-400/25 border-amber-400 text-amber-200' : 'bg-black/30 border-white/10 text-stone-300'
                    }`}
                  >
                    Primary Gun
                  </button>
                </div>
                {invTab === 'outfits' ? (
                  <div className="grid grid-cols-2 gap-2">
                    {OUTFIT_PACK.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectOutfit(item.id)}
                        className={`p-2 rounded text-left cursor-pointer border transition-colors ${
                          outfit === item.id
                            ? 'bg-amber-400/20 border-amber-400 text-amber-100'
                            : 'bg-black/40 border-white/10 text-stone-200 hover:border-amber-300/60'
                        }`}
                      >
                        <div className="text-xs font-bold">{item.name}</div>
                        <div className="text-[10px] text-stone-400">{item.tag}</div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {WEAPON_LIST.map((wid) => {
                      const sp = WEAPON_SPECS[wid];
                      const active = profile.primaryWeapon === wid;
                      return (
                        <button
                          key={wid}
                          type="button"
                          onClick={() => onSelectPrimaryWeapon(wid)}
                          className={`p-2 rounded text-left cursor-pointer border transition-colors ${
                            active
                              ? 'bg-amber-400/20 border-amber-400 text-amber-100'
                              : 'bg-black/40 border-white/10 text-stone-200 hover:border-amber-300/60'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span>{sp.name}</span>
                            <span className="font-mono-num text-[10px] text-amber-300">{sp.caliber}</span>
                          </div>
                          <div className="text-[10px] text-stone-400">
                            Damage {sp.damage} · Mag {sp.magSize} · {sp.maxScope}x
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {drawer === 'stats' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Total Matches', val: String(profile.matches), accent: 'text-white' },
                  { label: 'Total Kills', val: String(profile.kills), accent: 'text-red-400' },
                  { label: 'Total Wins', val: String(profile.wins), accent: 'text-amber-300' },
                  { label: 'Win Ratio', val: `${winRatio}%`, accent: 'text-emerald-300' },
                ].map((c) => (
                  <div key={c.label} className="rounded bg-black/40 border border-white/10 p-2.5 text-center">
                    <div className={`font-mono-num text-xl font-bold ${c.accent}`}>{c.val}</div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold mt-0.5">{c.label}</div>
                  </div>
                ))}
                <div className="col-span-2 sm:col-span-4 rounded bg-black/35 border border-white/10 px-3 py-2 flex items-center justify-between text-xs text-stone-200">
                  <span>Current Rank: <strong className="text-amber-300">{profile.rank}</strong></span>
                  <span>Best Rank: <strong className="text-white">#{profile.bestRank}</strong></span>
                </div>
              </div>
            )}

            {drawer === 'emotes' && (
              <div className="grid grid-cols-2 gap-2">
                {EMOTE_PACK.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => onTriggerEmote(em.id)}
                    className={`px-3 py-2.5 rounded text-center text-xs font-bold cursor-pointer border transition-colors ${
                      activeEmote === em.id
                        ? 'bg-amber-400/25 border-amber-400 text-amber-200'
                        : 'bg-black/40 border-white/10 text-stone-100 hover:border-amber-300/60'
                    }`}
                  >
                    {em.name}
                  </button>
                ))}
              </div>
            )}

            {drawer === 'settings' && (
              <div>
                <div className="flex gap-1 mb-3 flex-wrap">
                  {([
                    { id: 'graphics', label: 'Graphics & Audio' },
                    { id: 'basic', label: 'Basic' },
                    { id: 'sensitivity', label: 'Sensitivity' },
                    { id: 'controls', label: 'Controls Layout' },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSetTab(t.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer border ${
                        setTab === t.id ? 'bg-amber-400/25 border-amber-400 text-amber-200' : 'bg-black/30 border-white/10 text-stone-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {setTab === 'graphics' && (
                  <div className="flex flex-col gap-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-200">Quality</span>
                      <div className="flex gap-1.5">
                        {(['smooth', 'hd', 'ultra'] as GraphicsQuality[]).map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => onUpdateSettings({ quality: q })}
                            className={`px-3 py-1 rounded uppercase font-bold cursor-pointer border ${
                              settings.quality === q
                                ? 'bg-amber-400 text-stone-950 border-amber-200'
                                : 'bg-black/40 text-stone-200 border-white/15'
                            }`}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                    <SliderRow
                      label={`Master Volume (${Math.round(settings.masterVolume * 100)}%)`}
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.masterVolume}
                      onChange={(v) => onUpdateSettings({ masterVolume: v })}
                    />
                    <SliderRow
                      label={`Gun SFX Volume (${Math.round(settings.sfxVolume * 100)}%)`}
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.sfxVolume}
                      onChange={(v) => onUpdateSettings({ sfxVolume: v })}
                    />
                    <ToggleRow
                      label="Hindi Voice-Pack"
                      checked={settings.hindiVoice}
                      onToggle={() => onUpdateSettings({ hindiVoice: !settings.hindiVoice })}
                    />
                  </div>
                )}

                {setTab === 'basic' && (
                  <div className="flex flex-col gap-2 text-xs">
                    <ToggleRow
                      label="Aim Assist (Target Help)"
                      checked={settings.aimAssist}
                      onToggle={() => onUpdateSettings({ aimAssist: !settings.aimAssist })}
                    />
                    <ToggleRow
                      label="Peek Buttons (< / >)"
                      checked={settings.peekButtons}
                      onToggle={() => onUpdateSettings({ peekButtons: !settings.peekButtons })}
                    />
                    <ToggleRow
                      label="Auto-Pickup Loot"
                      checked={settings.autoPickup}
                      onToggle={() => onUpdateSettings({ autoPickup: !settings.autoPickup })}
                    />
                  </div>
                )}

                {setTab === 'sensitivity' && (
                  <div className="flex flex-col gap-3 text-xs">
                    <SliderRow
                      label={`Camera Rotation Speed (${Math.round(settings.camSensitivity * 100)}%)`}
                      min={0.4}
                      max={2.0}
                      step={0.1}
                      value={settings.camSensitivity}
                      onChange={(v) => onUpdateSettings({ camSensitivity: v })}
                    />
                    <SliderRow
                      label={`Scope (2x/4x/8x) Sensitivity (${Math.round(settings.scopeSensitivity * 100)}%)`}
                      min={0.4}
                      max={2.0}
                      step={0.1}
                      value={settings.scopeSensitivity}
                      onChange={(v) => onUpdateSettings({ scopeSensitivity: v })}
                    />
                  </div>
                )}

                {setTab === 'controls' && (
                  <div className="flex flex-col gap-3 text-xs">
                    <SliderRow
                      label={`Button Size (${Math.round(settings.buttonScale * 100)}%)`}
                      min={0.8}
                      max={1.25}
                      step={0.05}
                      value={settings.buttonScale}
                      onChange={(v) => onUpdateSettings({ buttonScale: v })}
                    />
                    <p className="text-[11px] text-stone-400">
                      Match ke andar sabhi touch buttons (FIRE, Scope, Reload, Leto, Jhuko, Koodo, Bam) is size par adjust honge.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM NAVIGATION BAR: Inventory | Career/Stats | Emotes | Hint | Settings (Gear) */}
      <div className="relative z-10 flex items-center justify-between gap-2 pointer-events-auto">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <NavBtn
            icon={<Backpack className="w-4 h-4 text-amber-300" />}
            label="Inventory"
            sub={activeOutfitSpec.id.toUpperCase()}
            active={drawer === 'inventory'}
            onClick={() => setDrawer((d) => (d === 'inventory' ? 'none' : 'inventory'))}
          />
          <NavBtn
            icon={<Award className="w-4 h-4 text-amber-300" />}
            label="Career"
            sub={`${profile.kills} Kills`}
            active={drawer === 'stats'}
            onClick={() => setDrawer((d) => (d === 'stats' ? 'none' : 'stats'))}
          />
          <NavBtn
            icon={<Smile className="w-4 h-4 text-amber-300" />}
            label="Emotes"
            sub="Dance"
            active={drawer === 'emotes'}
            onClick={() => setDrawer((d) => (d === 'emotes' ? 'none' : 'emotes'))}
          />
        </div>

        <p className="hidden md:block text-[11px] text-amber-50/85 hud-text-stroke font-medium tracking-wide">
          Beech me drag karke Hero 360° ghumao · {WEAPON_SPECS[profile.primaryWeapon].name} Equipped
        </p>

        <button
          type="button"
          onClick={() => setDrawer((d) => (d === 'settings' ? 'none' : 'settings'))}
          aria-label="Settings"
          className={`flex items-center gap-1.5 px-3 py-2 rounded-md tactical-panel cursor-pointer transition-colors ${
            drawer === 'settings' ? 'border-amber-400 text-amber-200' : 'text-amber-100 hover:border-amber-400'
          }`}
        >
          <Settings className="w-4 h-4 text-amber-300" />
          <span className="text-xs font-bold">Settings</span>
        </button>
      </div>
    </div>
  );
}

function NavBtn({
  icon,
  label,
  sub,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sub: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-md tactical-panel cursor-pointer transition-colors ${
        active ? 'border-amber-400 bg-amber-500/20 text-amber-100' : 'text-stone-100 hover:border-amber-400'
      }`}
    >
      {icon}
      <div className="leading-tight text-left">
        <div className="text-xs font-bold">{label}</div>
        <div className="hidden sm:block text-[9px] text-stone-400">{sub}</div>
      </div>
    </button>
  );
}

function SliderRow({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-semibold text-stone-200">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-amber-400 cursor-pointer"
      />
    </label>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-white/10">
      <span className="font-semibold text-stone-200">{label}</span>
      <button
        type="button"
        onClick={onToggle}
        className={`px-3 py-1 rounded font-bold text-[11px] cursor-pointer border ${
          checked ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200' : 'bg-black/40 border-white/15 text-stone-400'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </button>
    </div>
  );
}
