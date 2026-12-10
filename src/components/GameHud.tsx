import {
  Flag,
  Pause,
  Play,
  RotateCcw,
  Home,
  Volume2,
  VolumeX,
  Trophy,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Zap,
  Gamepad2,
  Crosshair,
} from 'lucide-react';
import { UI } from '../game/i18n.ts';
import type {
  AccessoryType,
  GameMode,
  GameScreen,
  PlayerInput,
} from '../game/types.ts';
import { RacerAvatar } from './RacerAvatar.tsx';

export interface HudRacerSummary {
  id: string;
  slot: number;
  name: string;
  color: string;
  accessory: AccessoryType;
  progress: number;
  rank: number;
  finished: boolean;
  finishTime: number | null;
  bonks: number;
  isLocal: boolean;
  isBot: boolean;
}

export interface HudSnapshot {
  courseName: string;
  phase: 'countdown' | 'racing' | 'finished';
  countdownInt: number;
  raceTime: number;
  racers: HudRacerSummary[];
  primaryRank: number;
  gunCharge: number;
  gunAmmo: number;
}

interface GameHudProps {
  screen: GameScreen;
  mode: GameMode;
  hud: HudSnapshot;
  muted: boolean;
  showTouchControls: boolean;
  isHostOrOffline: boolean;
  onToggleMute: () => void;
  onToggleTouchControls: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onBackToMenu: () => void;
  onBackToRoom?: () => void;
  onTouchInputChange: (key: keyof PlayerInput, active: boolean) => void;
}

export function GameHud({
  screen,
  mode,
  hud,
  muted,
  showTouchControls,
  isHostOrOffline,
  onToggleMute,
  onToggleTouchControls,
  onPause,
  onResume,
  onRestart,
  onBackToMenu,
  onBackToRoom,
  onTouchInputChange,
}: GameHudProps) {
  const sortedResults = [...hud.racers].sort((a, b) => a.rank - b.rank);
  const winner = sortedResults[0];
  const localFinished = hud.racers.some((r) => r.isLocal && r.finished);

  // Multi-touch safe pointer capture handlers so holding Left/Right + tapping Jump works seamlessly
  const bindTouch = (key: keyof PlayerInput) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
      }
      onTouchInputChange(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchInputChange(key, false);
    },
    onPointerCancel: () => onTouchInputChange(key, false),
    onLostPointerCapture: () => onTouchInputChange(key, false),
  });

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* Top Perimeter Strip: Works cleanly on small phones, tablets, and desktops */}
      <div className="w-full max-w-5xl mx-auto flex flex-col items-center gap-1.5">
        <div className="flex items-center justify-between gap-2 sm:gap-3 w-full">
          {/* Left: Rank & Tabular Race Timer */}
          <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-white border-2 border-slate-900 shadow-[0_3px_0_#0f172a] shrink-0">
            <div className="flex items-baseline gap-0.5 sm:gap-1">
              <span className="font-display font-extrabold text-base sm:text-xl text-slate-900 leading-none">
                {UI.rankSuffix(hud.primaryRank)}
              </span>
              <span className="text-[11px] sm:text-xs font-bold text-slate-500">
                /{hud.racers.length}
              </span>
            </div>
            <div className="w-px h-4 sm:h-5 bg-slate-200" aria-hidden="true" />
            <span className="font-mono-num font-bold text-xs sm:text-base text-slate-900">
              {hud.raceTime.toFixed(1)}s
            </span>
          </div>

          {/* Center: Live Mini-Course Progress Bar (visible on ALL screen sizes!) */}
          <div className="flex flex-1 max-w-md flex-col gap-1 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-white border-2 border-slate-900 shadow-[0_3px_0_#0f172a] min-w-0">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-slate-600">
              <span className="truncate">{hud.courseName}</span>
              <Flag className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-900 shrink-0 ml-1" />
            </div>
            <div className="relative h-2 sm:h-2.5 bg-slate-200 rounded-full border border-slate-300">
              {hud.racers.map((r) => (
                <div
                  key={r.id}
                  style={{
                    transform: `translateX(${Math.round(r.progress * 100)}%)`,
                    left: 0,
                    width: '100%',
                  }}
                  className="absolute top-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-100"
                >
                  <div
                    style={{ backgroundColor: r.color }}
                    className={`-ml-1.5 sm:-ml-2 rounded-full border-2 border-slate-900 ${
                      r.isLocal ? 'w-3.5 h-3.5 sm:w-4 sm:h-4 -mt-0.5 z-10' : 'w-2.5 h-2.5 sm:w-3 sm:h-3 opacity-90'
                    }`}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Right: Touch Toggle, Sound & Pause Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto shrink-0">
            <button
              type="button"
              onClick={onToggleTouchControls}
              aria-label={UI.touchControlsToggle}
              title={UI.touchControlsToggle}
              className={`flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl border-2 border-slate-900 shadow-[0_3px_0_#0f172a] active:translate-y-0.5 cursor-pointer ${
                showTouchControls
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-white hover:bg-amber-50 text-slate-900'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? UI.soundOff : UI.soundOn}
              className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white hover:bg-amber-50 border-2 border-slate-900 text-slate-900 shadow-[0_3px_0_#0f172a] active:translate-y-0.5 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={screen === 'PAUSED' ? onResume : onPause}
              aria-label={UI.paused}
              className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white hover:bg-amber-50 border-2 border-slate-900 text-slate-900 shadow-[0_3px_0_#0f172a] active:translate-y-0.5 cursor-pointer"
            >
              {screen === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Blaster Unlock Charge / Live 3-Shot Ammo Indicator */}
        {screen === 'PLAYING' && hud.phase === 'racing' && (
          <div
            className={`flex items-center gap-2 px-3 py-1 rounded-xl border-2 border-slate-900 shadow-[0_3px_0_#0f172a] transition-colors ${
              hud.gunAmmo > 0 ? 'bg-orange-500 text-white' : 'bg-white/95 text-slate-900'
            }`}
          >
            <Crosshair
              className={`w-3.5 h-3.5 shrink-0 ${
                hud.gunAmmo > 0 ? 'text-yellow-200' : 'text-orange-500'
              }`}
            />
            {hud.gunAmmo > 0 ? (
              <>
                <span className="font-display font-extrabold text-xs tracking-wide">
                  {UI.blasterReady} [F]
                </span>
                <div className="flex items-center gap-1">
                  {[0, 1, 2].map((idx) => (
                    <span
                      key={idx}
                      className={`w-2.5 h-2.5 rounded-full border border-slate-900 ${
                        idx < hud.gunAmmo ? 'bg-yellow-300' : 'bg-orange-900/40'
                      }`}
                    />
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="w-20 sm:w-28 h-2 bg-slate-200 rounded-full overflow-hidden border border-slate-300">
                  <div
                    style={{ width: `${Math.min(100, Math.max(0, hud.gunCharge))}%` }}
                    className="h-full bg-orange-500 transition-[width] duration-100"
                  />
                </div>
                <span className="font-mono-num font-bold text-[11px] text-slate-700 w-8 text-right">
                  {Math.floor(hud.gunCharge)}%
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Center Countdown or Brief Finish Celebration Banner */}
      {screen === 'PLAYING' && hud.phase === 'countdown' && hud.countdownInt > 0 && (
        <div className="flex items-center justify-center my-auto">
          <div className="font-display font-extrabold text-7xl sm:text-9xl text-amber-300 drop-shadow-[0_8px_0_#0f172a] [-webkit-text-stroke:3px_#0f172a]">
            {hud.countdownInt}
          </div>
        </div>
      )}

      {screen === 'PLAYING' && hud.phase === 'racing' && localFinished && (
        <div className="flex items-center justify-center my-auto">
          <div className="px-6 py-2 rounded-2xl bg-amber-300 border-[3px] border-slate-900 shadow-[0_6px_0_#0f172a] font-display font-extrabold text-3xl sm:text-5xl text-slate-950">
            {UI.finishedBanner}
          </div>
        </div>
      )}

      {/* Multi-Touch Responsive On-Screen Controls (Phones & Tablets, or toggled on) */}
      {screen === 'PLAYING' && showTouchControls && (
        <div className="flex items-end justify-between w-full pb-1 sm:pb-2 pointer-events-auto select-none">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              {...bindTouch('left')}
              aria-label="Move Left"
              className="w-12 h-12 sm:w-15 sm:h-15 rounded-2xl bg-white/90 border-2 border-slate-900 shadow-[0_3px_0_#0f172a] flex items-center justify-center text-slate-900 active:bg-amber-200 touch-none"
            >
              <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
            <button
              type="button"
              {...bindTouch('up')}
              aria-label={UI.climbHint}
              className="w-12 h-12 sm:w-15 sm:h-15 rounded-2xl bg-amber-300/95 border-2 border-slate-900 shadow-[0_3px_0_#0f172a] flex items-center justify-center text-slate-900 active:bg-amber-400 touch-none"
            >
              <ArrowUp className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
            <button
              type="button"
              {...bindTouch('right')}
              aria-label="Move Right"
              className="w-12 h-12 sm:w-15 sm:h-15 rounded-2xl bg-white/90 border-2 border-slate-900 shadow-[0_3px_0_#0f172a] flex items-center justify-center text-slate-900 active:bg-amber-200 touch-none"
            >
              <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              {...bindTouch('shoot')}
              aria-label={UI.fireHint}
              className={`w-12 h-12 sm:w-15 sm:h-15 rounded-2xl border-2 border-slate-900 shadow-[0_3px_0_#0f172a] flex flex-col items-center justify-center font-display font-extrabold text-[10px] leading-tight touch-none transition-colors ${
                hud.gunAmmo > 0
                  ? 'bg-orange-500 text-white active:bg-orange-400'
                  : 'bg-white/70 text-slate-400 opacity-75'
              }`}
            >
              <Crosshair className="w-5 h-5" />
              <span>{hud.gunAmmo > 0 ? `×${hud.gunAmmo}` : `${Math.floor(hud.gunCharge)}%`}</span>
            </button>
            <button
              type="button"
              {...bindTouch('dive')}
              aria-label={UI.diveHint}
              className="w-12 h-12 sm:w-15 sm:h-15 rounded-2xl bg-sky-400/95 border-2 border-slate-900 shadow-[0_3px_0_#0f172a] flex items-center justify-center text-slate-950 font-bold active:bg-sky-300 touch-none"
            >
              <Zap className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
            <button
              type="button"
              {...bindTouch('jump')}
              aria-label="Jump"
              className="w-14 h-14 sm:w-17 sm:h-17 rounded-2xl bg-emerald-400/95 border-2 border-slate-900 shadow-[0_3px_0_#0f172a] flex items-center justify-center text-slate-950 font-display font-extrabold text-xs sm:text-sm active:bg-emerald-300 touch-none"
            >
              JUMP
            </button>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {screen === 'PAUSED' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/55 pointer-events-auto">
          <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-white border-[3px] border-slate-900 rounded-2xl p-5 sm:p-6 shadow-[0_8px_0_#0f172a] text-center">
            <h2 className="font-display font-extrabold text-2xl text-slate-900 mb-4">
              {UI.paused}
            </h2>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-extrabold border-2 border-slate-900 shadow-[0_4px_0_#0f172a] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{UI.resume}</span>
              </button>
              {isHostOrOffline && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="w-full py-3 px-4 rounded-xl bg-amber-300 hover:bg-amber-200 text-slate-950 font-bold border-2 border-slate-900 shadow-[0_4px_0_#0f172a] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{UI.restart}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onBackToMenu}
                className="w-full py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold border-2 border-slate-900 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>{UI.backToMenu}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / PODIUM MODAL */}
      {screen === 'FINISH' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 pointer-events-auto">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white border-[3px] border-slate-900 rounded-2xl p-5 sm:p-6 shadow-[0_10px_0_#0f172a]">
            <div className="flex flex-col items-center text-center mb-4">
              <div className="w-11 h-11 rounded-2xl bg-amber-300 border-2 border-slate-900 flex items-center justify-center mb-2 shadow-[0_3px_0_#0f172a]">
                <Trophy className="w-5 h-5 text-slate-900" />
              </div>
              <h2 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
                {UI.raceComplete}
              </h2>
              {winner && (
                <p className="text-sm font-bold text-slate-600 mt-0.5">
                  {UI.winner}: <span className="text-slate-900">{winner.name}</span>
                </p>
              )}
            </div>

            <div className="space-y-2 mb-4 max-h-[42dvh] overflow-y-auto pr-1">
              {sortedResults.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border-2 ${
                    r.rank === 1
                      ? 'bg-amber-50 border-slate-900'
                      : r.isLocal
                      ? 'bg-sky-50 border-sky-400'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display font-extrabold text-sm sm:text-base w-8 text-slate-900 shrink-0">
                      {UI.rankSuffix(r.rank)}
                    </span>
                    <RacerAvatar color={r.color} accessory={r.accessory} size={30} />
                    <span className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                      {r.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs font-mono-num shrink-0">
                    <span className="text-slate-500">
                      {UI.bonksLabel}: {r.bonks}
                    </span>
                    <span className="font-bold text-slate-900 w-12 text-right">
                      {r.finishTime !== null
                        ? `${r.finishTime.toFixed(1)}s`
                        : `${Math.round(r.progress * 100)}%`}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={mode === 'online' && isHostOrOffline && onBackToRoom ? onBackToRoom : onBackToMenu}
                className="px-3.5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold text-sm border-2 border-slate-900 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Home className="w-4 h-4" />
                <span>{mode === 'online' && isHostOrOffline && onBackToRoom ? UI.backToRoom : UI.backToMenu}</span>
              </button>
              {isHostOrOffline ? (
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-extrabold text-base border-2 border-slate-900 shadow-[0_4px_0_#0f172a] active:translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{UI.playAgain}</span>
                </button>
              ) : (
                <div className="flex-1 py-3 px-3 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold text-center border-2 border-slate-200">
                  {UI.waitingHost}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
