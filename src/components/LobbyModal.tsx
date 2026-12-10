import { useState } from 'react';
import { ArrowLeft, Check, Copy, Link2, Play, Plus, LogIn, Crown, Bot } from 'lucide-react';
import { COURSES } from '../game/courses.ts';
import { UI } from '../game/i18n.ts';
import { MAX_PLAYERS, RACER_PRESETS, type RoomStatePayload } from '../game/types.ts';
import { RacerAvatar } from './RacerAvatar.tsx';

interface LobbyModalProps {
  connected: boolean;
  busyAction: 'create' | 'join' | null;
  playerId: string | null;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  room: RoomStatePayload | null;
  roomError: string | null;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onUpdateConfig: (courseId: string, fillWithBots: boolean) => void;
  onStartRace: () => void;
  onBack: () => void;
}

export function LobbyModal({
  connected,
  busyAction,
  playerId,
  playerName,
  onChangePlayerName,
  room,
  roomError,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onUpdateConfig,
  onStartRace,
  onBack,
}: LobbyModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);

  const isHost = Boolean(room && playerId && room.players.some((p) => p.id === playerId && p.isHost));

  const copyText = (text: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMode(kind);
    window.setTimeout(() => setCopiedMode(null), 1600);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-slate-950/55">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white border-[3px] border-slate-900 rounded-2xl p-4 sm:p-5 shadow-[0_10px_0_#0f172a]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={room ? onLeaveRoom : onBack}
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 border-2 border-slate-900 text-slate-900 cursor-pointer shrink-0"
              aria-label={UI.backToMenu}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h2 className="font-display font-extrabold text-lg sm:text-xl text-slate-900">
              {UI.lobbyTitle}
            </h2>
          </div>
          {!connected && (
            <span className="text-xs font-bold text-amber-700">{UI.connecting}</span>
          )}
        </div>

        {roomError && (
          <div className="mb-3.5 px-3 py-2 rounded-xl bg-red-50 border-2 border-red-300 text-red-800 text-xs font-bold">
            {roomError}
          </div>
        )}

        {!room ? (
          /* Zero-login instant code join / create */
          <div className="space-y-3.5">
            <button
              type="button"
              disabled={!connected || busyAction !== null}
              onClick={onCreateRoom}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-slate-950 font-display font-extrabold text-base border-2 border-slate-900 shadow-[0_4px_0_#0f172a] active:translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-5 h-5" />
              <span>{busyAction === 'create' ? UI.connecting : UI.createRoom}</span>
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (busyAction === null && joinCode.trim().length === 4) {
                  onJoinRoom(joinCode);
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                maxLength={4}
                disabled={busyAction !== null}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder={UI.enterCode}
                aria-label={UI.roomCode}
                className="flex-1 min-w-0 px-3 py-3 rounded-xl border-2 border-slate-900 font-mono-num font-extrabold text-center text-lg uppercase tracking-[0.25em] focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!connected || busyAction !== null || joinCode.trim().length !== 4}
                className="px-4 sm:px-5 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-white font-display font-bold border-2 border-slate-900 shadow-[0_4px_0_#0f172a] active:translate-y-0.5 cursor-pointer shrink-0 flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                <span>{busyAction === 'join' ? UI.connecting : UI.joinRoom}</span>
              </button>
            </form>

            <div className="pt-2 border-t border-slate-200 flex items-center gap-2.5">
              <label className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                {UI.optionalName}
              </label>
              <input
                type="text"
                maxLength={14}
                value={playerName}
                onChange={(e) => onChangePlayerName(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-900 font-semibold text-xs focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>
        ) : (
          /* Active Room Roster */
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-amber-50 border-2 border-slate-900">
              <div>
                <div className="text-[11px] font-bold text-slate-600">{UI.roomCode}</div>
                <div className="font-mono-num font-extrabold text-2xl sm:text-3xl tracking-[0.2em] text-slate-900 leading-tight">
                  {room.code}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyText(room.code, 'code')}
                  className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white hover:bg-slate-50 border-2 border-slate-900 text-slate-900 text-xs font-bold shadow-[0_2px_0_#0f172a] active:translate-y-0.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedMode === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedMode === 'code' ? UI.copied : UI.copyCode}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(`${window.location.origin}${window.location.pathname}?room=${room.code}`, 'link')}
                  className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white hover:bg-slate-50 border-2 border-slate-900 text-slate-900 text-xs font-bold shadow-[0_2px_0_#0f172a] active:translate-y-0.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedMode === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedMode === 'link' ? UI.copied : UI.copyLink}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-medium">
              <span>{UI.waitingFriends}</span>
              <span className="font-mono-num font-bold text-slate-900 shrink-0">
                {room.players.length}/{MAX_PLAYERS}
              </span>
            </div>

            {/* Up to 8 Racer Slots */}
            {(() => {
              const usedSlots = new Set(room.players.map((p) => p.slot));
              const botSlots = new Set<number>();
              if (room.fillWithBots) {
                const targetCount = Math.max(6, room.players.length);
                let total = room.players.length;
                for (let s = 0; s < MAX_PLAYERS && total < targetCount; s++) {
                  if (!usedSlots.has(s)) {
                    botSlots.add(s);
                    total += 1;
                  }
                }
              }

              return (
                <div className="grid grid-cols-2 gap-1.5 sm:gap-2 max-h-[34dvh] overflow-y-auto pr-0.5">
                  {Array.from({ length: MAX_PLAYERS }, (_, slotIdx) => {
                    const player = room.players.find((p) => p.slot === slotIdx);
                    const preset = RACER_PRESETS[slotIdx % RACER_PRESETS.length];
                    const isBotPreview = !player && botSlots.has(slotIdx);

                    return (
                      <div
                        key={slotIdx}
                        className={`flex items-center gap-2 p-2 rounded-xl border-2 ${
                          player
                            ? 'bg-white border-slate-900'
                            : isBotPreview
                            ? 'bg-slate-50 border-slate-300 border-dashed'
                            : 'bg-slate-50/50 border-slate-200 border-dashed opacity-60'
                        }`}
                      >
                        <RacerAvatar color={preset.color} accessory={preset.accessory} size={28} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 font-bold text-xs text-slate-900 truncate">
                            {player ? (
                              <>
                                <span className="truncate">{player.name}</span>
                                {player.isHost && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                              </>
                            ) : isBotPreview ? (
                              <span className="flex items-center gap-1 text-slate-500">
                                <Bot className="w-3.5 h-3.5 shrink-0" />
                                <span>{UI.botSlot}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400">Open Slot</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {player
                              ? player.id === playerId
                                ? `${UI.youTag}${player.isHost ? ` · ${UI.hostTag}` : ''}`
                                : player.isHost
                                ? UI.hostTag
                                : `P${slotIdx + 1}`
                              : preset.nameEn}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* Course & Bot Fill */}
            <div className="space-y-2 pt-1 border-t border-slate-200">
              <div className="grid grid-cols-3 gap-1.5">
                {COURSES.map((c) => {
                  const active = room.courseId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateConfig(c.id, room.fillWithBots)}
                      className={`py-1.5 px-1.5 rounded-lg border-2 text-[11px] sm:text-xs font-bold truncate transition-colors ${
                        active
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-600'
                      } ${isHost ? 'cursor-pointer hover:border-slate-400' : 'cursor-default'}`}
                    >
                      {c.nameEn}
                    </button>
                  );
                })}
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={room.fillWithBots}
                  disabled={!isHost}
                  onChange={(e) => onUpdateConfig(room.courseId, e.target.checked)}
                  className="w-4 h-4 accent-slate-900 rounded"
                />
                <span>{UI.fillBots}</span>
              </label>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-sm border-2 border-slate-900 cursor-pointer whitespace-nowrap"
              >
                {UI.leaveRoom}
              </button>
              {isHost ? (
                <button
                  type="button"
                  onClick={onStartRace}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-extrabold text-base border-2 border-slate-900 shadow-[0_4px_0_#0f172a] active:translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>{UI.startMatch}</span>
                </button>
              ) : (
                <div className="flex-1 py-3 px-3 rounded-xl bg-slate-100 text-slate-600 font-semibold text-xs sm:text-sm text-center border-2 border-slate-200">
                  {UI.waitingHost}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
