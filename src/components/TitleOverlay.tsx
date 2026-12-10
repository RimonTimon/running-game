import { Play, Users, Volume2, VolumeX, Gamepad2 } from 'lucide-react';
import { COURSES } from '../game/courses.ts';
import { UI } from '../game/i18n.ts';

interface TitleOverlayProps {
  muted: boolean;
  onToggleMute: () => void;
  courseId: string;
  onSelectCourse: (id: string) => void;
  onPlaySolo: () => void;
  onOpenMultiplayer: () => void;
  onPlayLocal2P: () => void;
  bestTimes: Record<string, number>;
}

export function TitleOverlay({
  muted,
  onToggleMute,
  courseId,
  onSelectCourse,
  onPlaySolo,
  onOpenMultiplayer,
  onPlayLocal2P,
  bestTimes,
}: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-6 pointer-events-none overflow-y-auto">
      {/* Top Minimal Corner Utility: Mute Only */}
      <div className="flex items-center justify-end pointer-events-auto shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? UI.soundOff : UI.soundOn}
          className="flex items-center justify-center w-10 h-10 rounded-xl bg-white text-slate-900 border-2 border-slate-900 shadow-[0_3px_0_#0f172a] hover:bg-amber-50 active:translate-y-0.5 transition-transform cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Clean, Airy Center Stack (adapts cleanly to portrait & landscape mobile screens) */}
      <div className="flex flex-col items-center justify-center gap-3 sm:gap-5 w-full max-w-md mx-auto my-auto py-2">
        {/* Bespoke SVG Title Lockup */}
        <div className="flex flex-col items-center text-center select-none">
          <svg
            viewBox="0 0 540 112"
            className="w-[240px] sm:w-[390px] max-h-[16dvh] h-auto drop-shadow-[0_6px_0_rgba(15,23,42,0.92)]"
            role="img"
            aria-label="Wobble Dash"
          >
            <polygon
              points="18,18 524,8 514,96 8,104"
              fill="#FACC15"
              stroke="#0F172A"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <polygon points="26,26 516,18 510,44 20,52" fill="#FEF08A" />
            <g transform="translate(54, 58) rotate(-14)">
              <circle cx="0" cy="-16" r="8" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3.5" />
              <path d="M-9 -20 L9 -20" stroke="#EF4444" strokeWidth="3.5" strokeLinecap="round" />
              <path
                d="M0 -8 L0 8 M0 -4 L-12 -10 M0 -4 L13 2 M0 8 L-10 20 M0 8 L11 16"
                stroke="#0F172A"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path
                d="M0 -8 L0 8 M0 -4 L-12 -10 M0 -4 L13 2 M0 8 L-10 20 M0 8 L11 16"
                stroke="#EF4444"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
            <text
              x="295"
              y="72"
              textAnchor="middle"
              fill="#0F172A"
              fontFamily="Bricolage Grotesque, sans-serif"
              fontWeight="800"
              fontSize="58"
              letterSpacing="-1.5"
            >
              WOBBLE DASH
            </text>
          </svg>
        </div>

        {/* Simple, Responsive Action Stack */}
        <div className="w-full flex flex-col gap-2.5 sm:gap-3 pointer-events-auto">
          {/* Compact Single-Row Course Switcher */}
          <div className="flex items-center gap-1 p-1 sm:p-1.5 rounded-xl bg-white border-2 border-slate-900 shadow-[0_4px_0_#0f172a]">
            {COURSES.map((course) => {
              const selected = course.id === courseId;
              return (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => onSelectCourse(course.id)}
                  className={`flex-1 py-2 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-sm font-bold transition-colors cursor-pointer truncate ${
                    selected
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {course.nameEn}
                </button>
              );
            })}
          </div>

          {/* Primary Play CTA */}
          <button
            type="button"
            onClick={onPlaySolo}
            className="w-full py-3.5 sm:py-4 px-5 rounded-xl bg-emerald-400 hover:bg-emerald-300 active:translate-y-0.5 text-slate-950 font-display font-extrabold text-base sm:text-xl border-[3px] border-slate-900 shadow-[0_5px_0_#0f172a] transition-all flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-5 h-5 fill-current shrink-0" />
            <span>{UI.playSolo}</span>
          </button>

          {/* Clean Secondary Multiplayer Row */}
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={onOpenMultiplayer}
              className="py-2.5 sm:py-3 px-3 rounded-xl bg-white hover:bg-sky-50 active:translate-y-0.5 text-slate-900 font-bold text-xs sm:text-sm border-2 border-slate-900 shadow-[0_4px_0_#0f172a] transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-sky-600 shrink-0" />
              <span className="truncate">{UI.playFriends}</span>
            </button>

            <button
              type="button"
              onClick={onPlayLocal2P}
              className="py-2.5 sm:py-3 px-3 rounded-xl bg-white hover:bg-amber-50 active:translate-y-0.5 text-slate-900 font-bold text-xs sm:text-sm border-2 border-slate-900 shadow-[0_4px_0_#0f172a] transition-all flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap"
            >
              <Gamepad2 className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="truncate">{UI.playLocal2P}</span>
            </button>
          </div>

          {bestTimes[courseId] !== undefined && (
            <div className="text-center">
              <span className="inline-block px-3 py-0.5 rounded-md bg-slate-900/80 text-amber-300 font-mono-num text-xs font-bold">
                Best · {bestTimes[courseId].toFixed(1)}s
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Single Flat Control-Hint Line (compact on mobile) */}
      <div className="flex justify-center shrink-0">
        <p className="px-3.5 py-1.5 rounded-lg bg-slate-900/85 text-slate-100 text-[11px] sm:text-sm font-medium text-center max-w-full">
          {UI.controlsHint}
        </p>
      </div>
    </div>
  );
}
