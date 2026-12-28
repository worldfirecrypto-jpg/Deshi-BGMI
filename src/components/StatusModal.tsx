import type { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function StatusModal({ hud, onResume, onRestart, onTitle }: StatusModalProps) {
  if (hud.phase === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ background: 'rgba(10, 12, 16, 0.72)' }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Match Ruka Hai"
          className="tactical-panel rounded-lg w-full max-w-sm p-6 flex flex-col gap-5 text-center"
        >
          <div>
            <h2 className="font-display text-4xl font-extrabold text-amber-300 tracking-wide">
              Match Ruka Hai
            </h2>
            <p className="text-xs text-stone-300 mt-1">
              Taiyaar ho toh wapas maidan me aao
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 py-3 border-y border-white/10">
            <div>
              <div className="text-[11px] uppercase text-stone-400">Zinda</div>
              <div className="font-mono-num text-2xl font-bold text-amber-300">{hud.alive}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-stone-400">Shikaar</div>
              <div className="font-mono-num text-2xl font-bold text-red-400">{hud.kills}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-stone-400">HP</div>
              <div className="font-mono-num text-2xl font-bold text-white">{hud.hp}</div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 rounded-md font-display text-xl font-bold bg-amber-400 hover:bg-amber-300 text-stone-950 cursor-pointer"
            >
              Aage Khelein
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="w-full py-2.5 rounded-md font-semibold text-sm bg-stone-800 hover:bg-stone-700 border border-white/20 text-white cursor-pointer"
            >
              Naya Match Shuru Karein
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="w-full py-2 rounded-md text-xs font-medium text-stone-300 hover:text-white cursor-pointer"
            >
              Mukhya Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'gameover' && hud.endSnapshot) {
    const snap = hud.endSnapshot;
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ background: 'rgba(10, 12, 16, 0.78)' }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={snap.won ? 'Jeet Gaye' : 'Aap Maare Gaye'}
          className="tactical-panel rounded-lg w-full max-w-md p-6 md:p-7 flex flex-col gap-5 text-center"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-amber-300/90">
              Rank #{snap.rank} / {snap.totalPlayers}
            </div>
            <h2
              className={`font-display text-3xl md:text-4xl font-extrabold tracking-wide mt-1 ${
                snap.won ? 'text-amber-300' : 'text-red-400'
              }`}
            >
              {snap.won ? 'Balle Balle!' : 'Aap Maare Gaye!'}
            </h2>
            <p className="text-sm font-semibold text-stone-100 mt-1">
              {snap.won
                ? 'Winner Winner Deshi Dinner!'
                : 'Agli baar aur dhyan se khelo — Blue Zone aur dushman dono tez hain.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 py-4 border-y border-white/10">
            <div>
              <div className="text-[11px] uppercase text-stone-400">Shikaar</div>
              <div className="font-mono-num text-3xl font-bold text-amber-300">{snap.kills}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-stone-400">Damage</div>
              <div className="font-mono-num text-3xl font-bold text-white">{snap.damageDealt}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-stone-400">Samay</div>
              <div className="font-mono-num text-3xl font-bold text-sky-300">{snap.survivalSeconds}s</div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full py-3.5 rounded-md font-display text-2xl font-extrabold bg-amber-400 hover:bg-amber-300 text-stone-950 cursor-pointer"
            >
              Phir Se Khelein
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="w-full py-2 text-xs font-medium text-stone-300 hover:text-white cursor-pointer"
            >
              Mukhya Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
