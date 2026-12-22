export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt?: string;
}

export interface Ball {
  id?: number;
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ballInOver: number;
  label: string;
  isLegal: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatter: string | null;
  fielder: string | null;
  commentary: string | null;
  commentarySource: string | null;
  createdAt: string;
  replayed?: boolean;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
  order: number;
  team?: string;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noballs: number;
  economy: number;
  team?: string;
}

export interface OverSummary {
  over: number;
  bowler: string;
  runs: number;
  bowlerRuns: number;
  wickets: number;
  legalBalls: number;
  tokens: string[];
  completed: boolean;
}

export interface FallOfWicket {
  wicket: number;
  runs: number;
  overs: string;
  batter: string;
  bowler: string;
  wicketType: string;
  seq: number;
}

export interface InningsState {
  innings: number;
  battingTeam: string;
  battingTeamName: string;
  bowlingTeam: string;
  bowlingTeamName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  totalDeliveries: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noballs: number;
    byes: number;
    legbyes: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  currentOver: string[];
  currentBatter: string;
  currentNonStriker: string;
  currentBowler: string;
  currentPartnership: {
    runs: number;
    balls: number;
    batterA: string;
    batterB: string;
  };
  completed: boolean;
  completedOvers: number[];
}

export interface InningsSummary {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  summary: string;
  highlights: string[];
  source: string;
  createdAt: string;
}

export interface Scorecard {
  matchId: string;
  title: string;
  venue: string;
  format: string;
  oversPerInnings: number;
  cycle: number;
  lastSeq: number;
  toss: { winner: string; decision: string };
  phase: 'upcoming' | 'live' | 'innings_break' | 'completed';
  resultText: string | null;
  currentInnings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  battingTeam: string;
  battingTeamName: string;
  bowlingTeam: string;
  bowlingTeamName: string;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  currentOverTokens: string[];
  currentBatter: string;
  currentNonStriker: string;
  currentBowler: string;
  currentPartnership: {
    runs: number;
    balls: number;
    batterA: string;
    batterB: string;
  };
  topScorer: BatterStats | null;
  bestBowler: BowlerStats | null;
  nextPredictable: { innings: number; over: number } | null;
  innings: InningsState[];
  summaries: InningsSummary[];
  lastBall: Ball | null;
  recentBalls: Ball[];
}

export interface MatchListItem {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  venue: string;
  format: string;
  oversPerInnings: number;
  status: string;
  currentCycle: number;
  lastSeq: number;
  scorecard: Scorecard;
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface Prediction {
  id: string;
  matchId: string;
  cycle: number;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  totalPredictions: number;
  scoredPredictions: number;
  exactHits: number;
  nearHits: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: 'fan' | 'admin';
  text: string;
  createdAt: string;
}

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused?: boolean;
  source?: string;
}
