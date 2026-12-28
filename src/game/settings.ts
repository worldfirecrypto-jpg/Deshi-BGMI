export const STORAGE_KEY_SETTINGS = 'deshi_bgmi_settings_v1';
export const STORAGE_KEY_PROFILE = 'deshi_bgmi_profile_v1';

export type GraphicsQuality = 'smooth' | 'hd' | 'ultra';
export type GameModeId = 'classic' | 'tdm';

export interface GameSettings {
  quality: GraphicsQuality;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  hindiVoice: boolean;
  aimAssist: boolean;
  peekButtons: boolean;
  autoPickup: boolean;
  camSensitivity: number; // 0.4..2.0
  scopeSensitivity: number; // 0.4..2.0
  buttonScale: number; // 0.8..1.25
}

export interface PlayerProfile {
  name: string;
  level: number;
  rank: string;
  bp: number;
  uc: number;
  lastDailyClaimDate: string;
  matches: number;
  wins: number;
  kills: number;
  bestRank: number;
  primaryWeapon: 'akm' | 'm416' | 'awm' | 'katta';
  mode: GameModeId;
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'hd',
  masterVolume: 0.9,
  sfxVolume: 0.95,
  hindiVoice: true,
  aimAssist: true,
  peekButtons: true,
  autoPickup: true,
  camSensitivity: 1.0,
  scopeSensitivity: 1.0,
  buttonScale: 1.0,
};

export const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Deshi_Hero',
  level: 1,
  rank: 'Gold',
  bp: 1250,
  uc: 60,
  lastDailyClaimDate: '',
  matches: 0,
  wins: 0,
  kills: 0,
  bestRank: 16,
  primaryWeapon: 'akm',
  mode: 'classic',
};

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      quality: parsed.quality === 'smooth' || parsed.quality === 'hd' || parsed.quality === 'ultra' ? parsed.quality : DEFAULT_SETTINGS.quality,
      masterVolume: clamp(parsed.masterVolume ?? DEFAULT_SETTINGS.masterVolume, 0, 1),
      sfxVolume: clamp(parsed.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume, 0, 1),
      hindiVoice: typeof parsed.hindiVoice === 'boolean' ? parsed.hindiVoice : DEFAULT_SETTINGS.hindiVoice,
      aimAssist: typeof parsed.aimAssist === 'boolean' ? parsed.aimAssist : DEFAULT_SETTINGS.aimAssist,
      peekButtons: typeof parsed.peekButtons === 'boolean' ? parsed.peekButtons : DEFAULT_SETTINGS.peekButtons,
      autoPickup: typeof parsed.autoPickup === 'boolean' ? parsed.autoPickup : DEFAULT_SETTINGS.autoPickup,
      camSensitivity: clamp(parsed.camSensitivity ?? DEFAULT_SETTINGS.camSensitivity, 0.4, 2.0),
      scopeSensitivity: clamp(parsed.scopeSensitivity ?? DEFAULT_SETTINGS.scopeSensitivity, 0.4, 2.0),
      buttonScale: clamp(parsed.buttonScale ?? DEFAULT_SETTINGS.buttonScale, 0.8, 1.25),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PROFILE);
    if (!raw) return { ...DEFAULT_PROFILE };
    const p = JSON.parse(raw) as Partial<PlayerProfile>;
    const validWeapon = p.primaryWeapon === 'akm' || p.primaryWeapon === 'm416' || p.primaryWeapon === 'awm' || p.primaryWeapon === 'katta';
    return {
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : DEFAULT_PROFILE.name,
      level: Math.max(1, Number(p.level) || 1),
      rank: typeof p.rank === 'string' ? p.rank : DEFAULT_PROFILE.rank,
      bp: Math.max(0, Number(p.bp) || 0),
      uc: Math.max(0, Number(p.uc) || 0),
      lastDailyClaimDate: typeof p.lastDailyClaimDate === 'string' ? p.lastDailyClaimDate : '',
      matches: Math.max(0, Number(p.matches) || 0),
      wins: Math.max(0, Number(p.wins) || 0),
      kills: Math.max(0, Number(p.kills) || 0),
      bestRank: Math.max(1, Math.min(16, Number(p.bestRank) || 16)),
      primaryWeapon: validWeapon ? p.primaryWeapon! : 'akm',
      mode: p.mode === 'tdm' ? 'tdm' : 'classic',
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(p: PlayerProfile): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_PROFILE, JSON.stringify(p));
  } catch {
    // ignore storage errors
  }
}

export function canClaimDailyReward(profile: PlayerProfile): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return profile.lastDailyClaimDate !== today;
}

export function computeRankFromStats(wins: number, kills: number): string {
  const score = wins * 40 + kills * 5;
  if (score >= 400) return 'Conqueror';
  if (score >= 260) return 'Ace';
  if (score >= 160) return 'Crown';
  if (score >= 85) return 'Diamond';
  if (score >= 35) return 'Platinum';
  return 'Gold';
}

export function computeWinRatio(wins: number, matches: number): number {
  if (matches <= 0) return 0;
  return Math.round((wins / matches) * 100);
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;
}
