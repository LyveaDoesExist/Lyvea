// ===== Core types for สงครามจอกศักดิ์สิทธิ์ (Grail War TH) =====

export type ServantClass =
  | "Saber"
  | "Archer"
  | "Lancer"
  | "Rider"
  | "Caster"
  | "Assassin"
  | "Berserker";

export type Role = "master" | "servant";
export type StatKey = "str" | "end" | "agi" | "mana" | "luck";
export type Stats = Record<StatKey, number>; // 0 (E-) .. 5 (A+)

export type NPType = "strike" | "barrage" | "aegis" | "renewal";

export type PhaseName = "day" | "night";
export type GameStatus = "lobby" | "running" | "ended";
/** inside a running phase: choose actions, then resolve scenes */
export type PhaseStage = "planning" | "scenes";

export interface MasterSheet {
  name: string;
  appearance: string;
  magecraft: string; // สายเวท
  wish: string;
  bio: string;
  home: string; // location id of the base
}

export interface ServantSheet {
  trueName: string; // ชื่อจริง (secret)
  alias: string; // what others call them before knowing the true name
  appearance: string;
  legend: string; // ตำนาน (secret)
  weakness: string; // จุดอ่อน (secret)
  personality: string;
  npName: string; // ชื่อไม้ตาย (secret until used)
  npDesc: string;
  npType: NPType;
  bonus: Partial<Stats>; // +3 points distributed by the player
}

export interface Player {
  id: string;
  token: string; // secret auth token (never sent to other players)
  name: string; // display name of the real person / bot label
  isBot: boolean;
  teamId: string;
  role: Role;
  sheetDone: boolean;
  lastSeen: number;
}

export interface Team {
  id: string;
  cls: ServantClass;
  masterId: string | null;
  servantId: string | null;
  master: MasterSheet | null;
  servant: ServantSheet | null;
  servantHp: number;
  servantMaxHp: number;
  masterHp: number;
  masterMaxHp: number;
  mana: number;
  maxMana: number;
  commandSpells: number;
  workshop: number; // Caster/home defence level 0..3
  servantAlive: boolean;
  masterAlive: boolean;
  /** phases left before a masterless servant fades. null = has master */
  fading: number | null;
  /** servant revealed their true name to their own master */
  revealedToMaster: boolean;
  eliminatedAt: number | null; // phase index when eliminated
  battleContinuationUsed: boolean; // Lancer passive
  botPersona?: string;
}

export type PhaseAction =
  | { kind: "explore"; location: string; masterComes: boolean }
  | { kind: "home" }
  | { kind: "scout"; targetTeam: string }
  | { kind: "raid"; targetTeam: string; masterComes: boolean };

export type ServantCombatAction =
  | { kind: "attack"; targetTeam: string; targetRole: Role }
  | { kind: "np"; targetTeam: string }
  | { kind: "defend" }
  | { kind: "flee" }
  | { kind: "hold" }; // talk / wait, no hostility

export type MasterCombatAction =
  | { kind: "boost" }
  | { kind: "heal" }
  | { kind: "analyze"; targetTeam: string }
  | { kind: "hide" }
  | { kind: "command"; order: "power" | "recall" | "restore" }
  | { kind: "wait" };

export interface SceneParticipant {
  teamId: string;
  servantPresent: boolean;
  masterPresent: boolean;
  fled: boolean;
}

export interface Scene {
  id: string;
  location: string;
  kind: "encounter" | "raid";
  raidTarget?: string;
  participants: SceneParticipant[];
  round: number;
  maxRounds: number;
  roundDeadline: number;
  servantActions: Record<string, ServantCombatAction>; // by teamId
  masterActions: Record<string, MasterCombatAction>; // by teamId
  hostile: boolean; // anyone attacked yet
  ended: boolean;
  chatId: string;
  /** team that gets to strike first in round 1 because of an ambush */
  ambushBy?: string;
  /** what every participant has seen (used for shared narration labels) */
  revealedNames: string[]; // teamIds whose true name was exposed here
  revealedClasses: string[]; // teamIds whose class was exposed here
  summary: string[]; // short per-round summaries
  final?: boolean; // the Final Night battle: nobody can flee
}

export interface ChatMessage {
  id: string;
  at: number;
  from: string; // playerId or "gm"
  text: string;
}

export interface Chat {
  id: string;
  kind: "team" | "scene";
  members: string[]; // playerIds
  title: string;
  open: boolean;
  messages: ChatMessage[];
}

export interface LogEntry {
  id: string;
  at: number;
  day: number;
  phase: PhaseName;
  /** who may read it: list of playerIds, or "all" */
  visibleTo: string[] | "all";
  title: string;
  text: string; // rules/template text (always present)
  narration?: string; // AI narration, filled in later
  narrationPending?: boolean;
  narrationContext?: string; // safe context the AI may use (already filtered)
  claimAt?: number; // narrator job claim time
  sceneId?: string;
}

/** Facts a player has learned about another team. */
export interface Intel {
  seenServant?: boolean; // knows the servant's alias & appearance
  seenMaster?: boolean; // knows the master's name & appearance
  pairing?: boolean; // knows this master and servant belong together
  cls?: boolean;
  trueName?: boolean;
  npName?: boolean;
  home?: boolean;
  weakness?: boolean;
}

export interface Settings {
  teamCount: number; // 2..7
  phaseHours: number; // planning window per phase
  roundMinutes: number; // window per combat round
  aiNarration: boolean;
  maxDays: number; // the night of this day is the Final Night
}

export interface Game {
  id: string;
  code: string;
  createdAt: number;
  hostPlayerId: string;
  status: GameStatus;
  settings: Settings;
  phaseIndex: number; // 0 = day 1, 1 = night 1, 2 = day 2 ...
  stage: PhaseStage;
  phaseDeadline: number;
  players: Player[];
  teams: Team[];
  pendingActions: Record<string, PhaseAction>; // by teamId
  actionBy: Record<string, string>; // teamId -> playerId who set it
  scenes: Scene[];
  chats: Chat[];
  log: LogEntry[];
  knowledge: Record<string, Record<string, Intel>>; // playerId -> teamId -> intel
  winnerTeam: string | null;
  /** chats where a bot owes a reply (filled in by the narrator job) */
  botQueue: { chatId: string; botId: string; claimAt?: number }[];
  seq: number; // id counter
  rngState: number;
}
