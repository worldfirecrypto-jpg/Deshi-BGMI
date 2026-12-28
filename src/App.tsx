import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw, Maximize2 } from 'lucide-react';
import { GameHUD, drawMinimap } from './components/GameHUD';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { DeshiGameEngine } from './game/engine';
import { TOTAL_PLAYERS, WEAPON_SPECS, createInitialArmor, createInitialZone } from './game/rules';
import {
  canClaimDailyReward,
  computeRankFromStats,
  loadProfile,
  loadSettings,
  saveProfile,
  saveSettings,
  type GameModeId,
  type GameSettings,
  type PlayerProfile,
} from './game/settings';
import type {
  EmoteId,
  HealItemId,
  HudSnapshot,
  MatchSnapshot,
  MinimapData,
  OutfitId,
  PeekDir,
  WeaponId,
} from './game/types';

const INITIAL_ZONE = createInitialZone();

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  hp: 100,
  maxHp: 100,
  damageGhostHp: 100,
  boost: 0,
  alive: TOTAL_PLAYERS,
  totalPlayers: TOTAL_PLAYERS,
  kills: 0,
  activeSlot: 0,
  slots: [
    { id: 'akm', magAmmo: WEAPON_SPECS.akm.magSize, reserveAmmo: 150 },
    { id: 'm416', magAmmo: WEAPON_SPECS.m416.magSize, reserveAmmo: 150 },
  ],
  activeWeaponId: 'akm',
  activeWeaponName: WEAPON_SPECS.akm.name,
  reloading: false,
  reloadProgress: 0,
  scope: 0,
  maxScope: WEAPON_SPECS.akm.maxScope,
  crouching: false,
  prone: false,
  peek: 0,
  parachutePhase: 'none',
  altitude: 0,
  planeSeated: 0,
  planeCabinTimer: 0,
  canOpenParachute: false,
  mode: 'classic',
  grenades: 3,
  healing: false,
  sprinting: false,
  sprintLock: false,
  muted: false,
  isFullscreen: false,
  outfit: 'kurta',
  activeEmote: null,
  armor: createInitialArmor(),
  heals: { medkit: 1, bandage: 2, energy: 1 },
  inVehicle: null,
  vehicleSpeed: 0,
  nearbyVehicle: null,
  outsideZone: false,
  zonePhase: 1,
  zoneShrinking: false,
  zoneTimer: INITIAL_ZONE.timer,
  zoneDistance: 0,
  hitMarker: 'none',
  hitAngleRad: null,
  canVault: false,
  damageFlash: 0,
  modelStatus: 'loading',
  noticeText: '',
  voiceCaption: '',
  killFeed: [],
  endSnapshot: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DeshiGameEngine | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const crosshairRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';

    const initialProfile = loadProfile();
    const initialSettings = loadSettings();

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
        onMatchFinished: (snapshot: MatchSnapshot) => {
          setProfile((prev) => {
            const wins = prev.wins + (snapshot.won ? 1 : 0);
            const kills = prev.kills + snapshot.kills;
            const matches = prev.matches + 1;
            const bpGain = (snapshot.won ? 500 : 100) + snapshot.kills * 45;
            const ucGain = snapshot.won ? 20 : 0;
            const next: PlayerProfile = {
              ...prev,
              matches,
              wins,
              kills,
              bestRank: Math.min(prev.bestRank, snapshot.rank),
              level: Math.max(prev.level, 1 + Math.floor((wins * 3 + kills) / 5)),
              rank: computeRankFromStats(wins, kills),
              bp: prev.bp + bpGain,
              uc: prev.uc + ucGain,
            };
            saveProfile(next);
            return next;
          });
        },
      },
      autostart,
    );
    engine.applySettings(initialSettings);
    engine.setPrimaryWeapon(initialProfile.primaryWeapon);
    engine.setMode(initialProfile.mode);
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
  const handleToggleFullscreen = useCallback(() => engineRef.current?.toggleFullscreen(), []);
  const handleSelectOutfit = useCallback((id: OutfitId) => engineRef.current?.setOutfit(id), []);
  const handleTriggerEmote = useCallback((id: EmoteId) => engineRef.current?.triggerEmote(id), []);
  const handleRotateCharacter = useCallback((d: number) => engineRef.current?.rotateLobbyCharacter(d), []);
  const handleFireChange = useCallback((active: boolean) => engineRef.current?.setTouchFire(active), []);
  const handleSpinFireDrag = useCallback((dx: number, dy: number) => engineRef.current?.rotateCameraDelta(dx, dy), []);
  const handleScope = useCallback(() => engineRef.current?.cycleScope(), []);
  const handleJump = useCallback(() => engineRef.current?.triggerJump(), []);
  const handleCrouch = useCallback(() => engineRef.current?.toggleCrouch(), []);
  const handleProne = useCallback(() => engineRef.current?.toggleProne(), []);
  const handlePeek = useCallback((dir: PeekDir) => engineRef.current?.setPeek(dir), []);
  const handleThrowGrenade = useCallback(() => engineRef.current?.throwGrenade(), []);
  const handleReload = useCallback(() => engineRef.current?.triggerReload(), []);
  const handleSprintChange = useCallback((active: boolean) => engineRef.current?.setTouchSprint(active), []);
  const handleToggleSprintLock = useCallback(() => engineRef.current?.toggleSprintLock(), []);
  const handleJoystickMove = useCallback((nx: number, ny: number) => engineRef.current?.setTouchJoystick(nx, ny), []);
  const handleSwitchSlot = useCallback((slot: 0 | 1) => engineRef.current?.switchWeaponSlot(slot), []);
  const handleUseHeal = useCallback((item?: HealItemId) => engineRef.current?.useHealItem(item), []);
  const handleSpeakChat = useCallback((line: string) => engineRef.current?.speakQuickChat(line), []);
  const handleEnterExitVehicle = useCallback(() => engineRef.current?.enterExitVehicle(), []);
  const handleVehicleControls = useCallback(
    (ctrl: { throttle?: number; steer?: number; brake?: boolean }) => engineRef.current?.setVehicleControls(ctrl),
    [],
  );
  const handleHorn = useCallback(() => engineRef.current?.triggerHorn(), []);
  const handleJumpFromPlane = useCallback(() => engineRef.current?.jumpFromPlane(), []);
  const handleOpenParachute = useCallback(() => engineRef.current?.openParachute(), []);

  const handleSelectPrimaryWeapon = useCallback((id: WeaponId) => {
    setProfile((prev) => {
      const next: PlayerProfile = { ...prev, primaryWeapon: id };
      saveProfile(next);
      return next;
    });
    engineRef.current?.setPrimaryWeapon(id);
  }, []);

  const handleSelectMode = useCallback((mode: GameModeId) => {
    setProfile((prev) => {
      const next: PlayerProfile = { ...prev, mode };
      saveProfile(next);
      return next;
    });
    engineRef.current?.setMode(mode);
  }, []);

  const handleClaimDaily = useCallback(() => {
    setProfile((prev) => {
      if (!canClaimDailyReward(prev)) return prev;
      const today = new Date().toISOString().slice(0, 10);
      const next: PlayerProfile = {
        ...prev,
        bp: prev.bp + 500,
        uc: prev.uc + 30,
        lastDailyClaimDate: today,
      };
      saveProfile(next);
      return next;
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next: GameSettings = { ...prev, ...patch };
      saveSettings(next);
      engineRef.current?.applySettings(next);
      return next;
    });
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#16181c]">
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {hud.phase === 'title' && (
        <TitleOverlay
          muted={hud.muted}
          isFullscreen={hud.isFullscreen}
          outfit={hud.outfit}
          activeEmote={hud.activeEmote}
          profile={profile}
          settings={settings}
          onStart={handleStart}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={handleToggleFullscreen}
          onSelectOutfit={handleSelectOutfit}
          onSelectPrimaryWeapon={handleSelectPrimaryWeapon}
          onSelectMode={handleSelectMode}
          onClaimDaily={handleClaimDaily}
          onUpdateSettings={handleUpdateSettings}
          onTriggerEmote={handleTriggerEmote}
          onRotateCharacter={handleRotateCharacter}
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
          onToggleFullscreen={handleToggleFullscreen}
          onFireChange={handleFireChange}
          onSpinFireDrag={handleSpinFireDrag}
          onScope={handleScope}
          onJump={handleJump}
          onCrouch={handleCrouch}
          onProne={handleProne}
          onPeek={handlePeek}
          onThrowGrenade={handleThrowGrenade}
          onReload={handleReload}
          onSprintChange={handleSprintChange}
          onToggleSprintLock={handleToggleSprintLock}
          onJoystickMove={handleJoystickMove}
          onSwitchSlot={handleSwitchSlot}
          onUseHeal={handleUseHeal}
          onTriggerEmote={handleTriggerEmote}
          onSpeakChat={handleSpeakChat}
          onEnterExitVehicle={handleEnterExitVehicle}
          onVehicleControls={handleVehicleControls}
          onHorn={handleHorn}
          onJumpFromPlane={handleJumpFromPlane}
          onOpenParachute={handleOpenParachute}
          peekButtonsEnabled={settings.peekButtons}
          buttonScale={settings.buttonScale}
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

      {/* Mobile Portrait Rotate Guard — prompts player to turn phone horizontally like BGMI */}
      <div className="portrait-rotate-guard">
        <div className="flex flex-col items-center gap-4 text-center max-w-xs">
          <div className="w-16 h-16 rounded-2xl bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center">
            <RotateCw className="w-8 h-8 text-amber-300 animate-spin" style={{ animationDuration: '4s' }} />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-amber-300 tracking-wide">
            Phone Ko Ghumao (Landscape)!
          </h2>
          <p className="text-sm text-stone-200 leading-relaxed">
            Deshi BGMI khelne ke liye apne mobile ko <strong>leta kar (Horizontal Landscape)</strong> pakdo taaki poori badi screen mile!
          </p>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="flex items-center gap-2 px-5 py-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-stone-950 font-display font-extrabold text-base border-2 border-amber-100 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Full Screen + Landscape</span>
          </button>
        </div>
      </div>
    </main>
  );
}
