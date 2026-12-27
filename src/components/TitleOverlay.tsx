import { Volume2, VolumeX } from 'lucide-react';

interface TitleOverlayProps {
  muted: boolean;
  onStart: () => void;
  onToggleMute: () => void;
}

export function TitleOverlay({ muted, onStart, onToggleMute }: TitleOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none"
      style={{
        background:
          'linear-gradient(180deg, rgba(16,18,22,0.52) 0%, rgba(16,18,22,0.08) 42%, rgba(12,14,18,0.68) 100%)',
      }}
    >
      {/* Top-right compact audio toggle */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Awaz Chalu Karein' : 'Awaz Band Karein'}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-md tactical-panel text-amber-100 hover:border-amber-400 transition-colors cursor-pointer text-sm font-semibold whitespace-nowrap shrink-0"
        >
          {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          <span>{muted ? 'Awaz Band' : 'Awaz Chalu'}</span>
        </button>
      </div>

      {/* Upper Hero Title Lockup anchored in open golden sky so Deshi Dhaba shines below */}
      <div className="flex flex-col items-center text-center mb-auto pt-2 md:pt-4">
        {/* Custom inline SVG Tactical Crest & Title Emblem */}
        <svg
          viewBox="0 0 640 164"
          className="w-[min(560px,90vw)] h-auto drop-shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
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
          {/* Minimalist crossed AKM / tactical crest accent */}
          <path d="M196 24 L270 24 M370 24 L444 24" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
          <polygon points="320,10 336,24 320,38 304,24" fill="#d97706" stroke="#241506" strokeWidth="3" />
          <circle cx="320" cy="24" r="4.5" fill="#fff7ed" />
          {/* Main bold stencil display lockup */}
          <text
            x="320"
            y="108"
            textAnchor="middle"
            fontFamily="Barlow Condensed, Impact, sans-serif"
            fontWeight="800"
            fontSize="94"
            letterSpacing="4"
            fill="url(#deshiGold)"
            stroke="#1b1208"
            strokeWidth="12"
            paintOrder="stroke fill"
          >
            DESHI BGMI
          </text>
          {/* Clean subtitle divider */}
          <line x1="150" y1="126" x2="490" y2="126" stroke="#f59e0b" strokeWidth="2" opacity="0.7" />
          <text
            x="320"
            y="152"
            textAnchor="middle"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="24"
            letterSpacing="9"
            fill="#fff8eb"
            stroke="#120d08"
            strokeWidth="5"
            paintOrder="stroke fill"
          >
            ULTRA REALISTIC
          </text>
        </svg>

        <div className="mt-7 flex flex-col items-center gap-3 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-10 py-4 rounded-md font-display font-extrabold text-2xl tracking-wider text-stone-950 bg-amber-400 hover:bg-amber-300 active:scale-95 transition-transform cursor-pointer border-2 border-amber-100 shadow-[0_8px_28px_rgba(245,158,11,0.45)] whitespace-nowrap"
          >
            Match Shuru Karein
          </button>
        </div>
      </div>

      {/* Bottom single-line borderless control hint */}
      <div className="text-center">
        <p className="text-xs md:text-sm text-amber-50/90 hud-text-stroke font-medium tracking-wide">
          WASD Chalo · Mouse Drag Ghumao · Click Fire · Q Scope 2x/4x · Space Koodo · C Jhuko · R Reload · Shift Daudo · Esc Ruko
        </p>
      </div>
    </div>
  );
}
