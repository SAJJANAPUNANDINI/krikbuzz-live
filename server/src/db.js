import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_SQUAD_IND = [
  'Rohit Sharma',
  'Yashasvi Jaiswal',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Hardik Pandya',
  'Rishabh Pant',
  'Ravindra Jadeja',
  'Axar Patel',
  'Jasprit Bumrah',
  'Arshdeep Singh',
  'Kuldeep Yadav',
];

export const DEFAULT_SQUAD_AUS = [
  'Travis Head',
  'Mitchell Marsh',
  'David Warner',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Tim David',
  'Matthew Wade',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
  'Josh Hazlewood',
];

export const DEFAULT_SQUAD_ENG = [
  'Phil Salt',
  'Jos Buttler',
  'Will Jacks',
  'Jonny Bairstow',
  'Harry Brook',
  'Liam Livingstone',
  'Sam Curran',
  'Jofra Archer',
  'Adil Rashid',
  'Mark Wood',
  'Reece Topley',
];

export const DEFAULT_SQUAD_SA = [
  'Quinton de Kock',
  'Reeza Hendricks',
  'Aiden Markram',
  'Heinrich Klaasen',
  'David Miller',
  'Tristan Stubbs',
  'Marco Jansen',
  'Kagiso Rabada',
  'Anrich Nortje',
  'Keshav Maharaj',
  'Tabraiz Shamsi',
];

function nowIso() {
  return new Date().toISOString();
}

export function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA synchronous = NORMAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      team_a TEXT NOT NULL,
      team_b TEXT NOT NULL,
      team_a_short TEXT NOT NULL,
      team_b_short TEXT NOT NULL,
      venue TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'T20',
      overs_per_innings INTEGER NOT NULL DEFAULT 20,
      status TEXT NOT NULL DEFAULT 'live',
      current_cycle INTEGER NOT NULL DEFAULT 1,
      squad_a_json TEXT NOT NULL,
      squad_b_json TEXT NOT NULL,
      toss_json TEXT NOT NULL,
      last_seq INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS balls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      is_legal INTEGER NOT NULL,
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      batter TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      bowler TEXT NOT NULL,
      runs_off_bat INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT,
      extra_runs INTEGER NOT NULL DEFAULT 0,
      total_runs INTEGER NOT NULL,
      is_wicket INTEGER NOT NULL DEFAULT 0,
      wicket_type TEXT,
      dismissed_batter TEXT,
      fielder TEXT,
      commentary TEXT,
      commentary_source TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(match_id, seq),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_balls_match_cycle ON balls(match_id, cycle, innings, seq);

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1,
      user_id TEXT NOT NULL,
      innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK(bucket IN ('0-5', '6-10', '11+')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'scored')),
      actual_runs INTEGER,
      actual_bucket TEXT,
      points INTEGER,
      created_at TEXT NOT NULL,
      scored_at TEXT,
      UNIQUE(match_id, cycle, user_id, innings, over_num),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions(match_id, cycle, innings, over_num, status);
    CREATE INDEX IF NOT EXISTS idx_predictions_user ON predictions(match_id, user_id);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL DEFAULT 'fan',
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_time ON chat_messages(match_id, created_at);

    CREATE TABLE IF NOT EXISTS innings_summaries (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL,
      summary TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(match_id, cycle, innings),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
  `);

  function mapMatchRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      teamA: row.team_a,
      teamB: row.team_b,
      teamAShort: row.team_a_short,
      teamBShort: row.team_b_short,
      venue: row.venue,
      format: row.format,
      oversPerInnings: row.overs_per_innings,
      status: row.status,
      currentCycle: row.current_cycle,
      squadA: JSON.parse(row.squad_a_json),
      squadB: JSON.parse(row.squad_b_json),
      toss: JSON.parse(row.toss_json),
      lastSeq: row.last_seq,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function mapBallRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      seq: row.seq,
      cycle: row.cycle,
      innings: row.innings,
      over: row.over_num,
      ballInOver: row.ball_in_over,
      label: `${row.over_num - 1}.${row.ball_in_over}`,
      isLegal: Boolean(row.is_legal),
      battingTeam: row.batting_team,
      bowlingTeam: row.bowling_team,
      batter: row.batter,
      nonStriker: row.non_striker,
      bowler: row.bowler,
      runsOffBat: row.runs_off_bat,
      extraType: row.extra_type || null,
      extraRuns: row.extra_runs,
      totalRuns: row.total_runs,
      isWicket: Boolean(row.is_wicket),
      wicketType: row.wicket_type || null,
      dismissedBatter: row.dismissed_batter || null,
      fielder: row.fielder || null,
      commentary: row.commentary || null,
      commentarySource: row.commentary_source || null,
      createdAt: row.created_at,
    };
  }

  function mapUserRow(row, includeHash = false) {
    if (!row) return null;
    const user = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      createdAt: row.created_at,
    };
    if (includeHash) {
      user.passwordHash = row.password_hash;
    }
    return user;
  }

  function mapPredictionRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      cycle: row.cycle,
      userId: row.user_id,
      innings: row.innings,
      over: row.over_num,
      bucket: row.bucket,
      status: row.status,
      actualRuns: row.actual_runs,
      actualBucket: row.actual_bucket,
      points: row.points,
      createdAt: row.created_at,
      scoredAt: row.scored_at,
    };
  }

  function mapChatRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      userId: row.user_id,
      userName: row.user_name,
      userRole: row.user_role,
      text: row.text,
      createdAt: row.created_at,
    };
  }

  function mapSummaryRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      cycle: row.cycle,
      innings: row.innings,
      summary: row.summary,
      highlights: JSON.parse(row.highlights_json),
      source: row.source,
      createdAt: row.created_at,
    };
  }

  function withTransaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const repo = {
    raw: db,

    close() {
      db.close();
    },

    // --- Users ---
    createUser({ email, name, passwordHash, role = 'fan' }) {
      const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const normalizedEmail = email.trim().toLowerCase();
      const createdAt = nowIso();
      db.prepare(
        `INSERT INTO users (id, email, name, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, normalizedEmail, name.trim(), passwordHash, role, createdAt);
      return { id, email: normalizedEmail, name: name.trim(), role, createdAt };
    },

    findUserByEmail(email, includeHash = false) {
      const row = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.trim().toLowerCase());
      return mapUserRow(row, includeHash);
    },

    findUserById(id) {
      const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
      return mapUserRow(row, false);
    },

    ensureAdminUser({ email, name, passwordHash }) {
  const existing = repo.findUserByEmail(email, false);

  if (existing) {
    db.prepare(`
      UPDATE users
      SET name = ?, password_hash = ?, role = 'admin'
      WHERE id = ?
    `).run(name.trim(), passwordHash, existing.id);

    return { ...existing, name: name.trim(), role: 'admin' };
  }

  return repo.createUser({
    email,
    name,
    passwordHash,
    role: 'admin'
  });
},

    // --- Matches ---
    upsertMatch(match) {
      const ts = nowIso();
      const existing = db.prepare(`SELECT id FROM matches WHERE id = ?`).get(match.id);
      if (existing) {
        return repo.getMatch(match.id);
      }
      db.prepare(
        `INSERT INTO matches (
          id, title, team_a, team_b, team_a_short, team_b_short, venue, format,
          overs_per_innings, status, current_cycle, squad_a_json, squad_b_json,
          toss_json, last_seq, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        match.id,
        match.title,
        match.teamA,
        match.teamB,
        match.teamAShort,
        match.teamBShort,
        match.venue,
        match.format || 'T20',
        match.oversPerInnings || 20,
        match.status || 'live',
        match.currentCycle || 1,
        JSON.stringify(match.squadA),
        JSON.stringify(match.squadB),
        JSON.stringify(match.toss),
        0,
        ts,
        ts
      );
      return repo.getMatch(match.id);
    },

    getMatch(id) {
      const row = db.prepare(`SELECT * FROM matches WHERE id = ?`).get(id);
      return mapMatchRow(row);
    },

    listMatches() {
      const rows = db.prepare(`SELECT * FROM matches ORDER BY CASE WHEN id = 'demo' THEN 0 ELSE 1 END, created_at ASC`).all();
      return rows.map(mapMatchRow);
    },

    updateMatchStatus(id, status) {
      const ts = nowIso();
      db.prepare(`UPDATE matches SET status = ?, updated_at = ? WHERE id = ?`).run(status, ts, id);
      return repo.getMatch(id);
    },

    startNextCycle(id, nextToss) {
      return withTransaction(() => {
        const match = repo.getMatch(id);
        if (!match) return null;
        const nextCycle = match.currentCycle + 1;
        const ts = nowIso();
        db.prepare(
          `UPDATE matches SET current_cycle = ?, status = 'live', toss_json = ?, updated_at = ? WHERE id = ?`
        ).run(nextCycle, JSON.stringify(nextToss || match.toss), ts, id);
        return repo.getMatch(id);
      });
    },

    // --- Balls ---
    appendBall(matchId, ball) {
      return withTransaction(() => {
        const mRow = db.prepare(`SELECT last_seq, current_cycle FROM matches WHERE id = ?`).get(matchId);
        if (!mRow) {
          throw new Error(`Match not found: ${matchId}`);
        }
        const seq = mRow.last_seq + 1;
        const cycle = ball.cycle ?? mRow.current_cycle;
        const createdAt = ball.createdAt || nowIso();

        const info = db.prepare(
          `INSERT INTO balls (
            match_id, seq, cycle, innings, over_num, ball_in_over, is_legal,
            batting_team, bowling_team, batter, non_striker, bowler,
            runs_off_bat, extra_type, extra_runs, total_runs,
            is_wicket, wicket_type, dismissed_batter, fielder,
            commentary, commentary_source, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          matchId,
          seq,
          cycle,
          ball.innings,
          ball.over,
          ball.ballInOver,
          ball.isLegal ? 1 : 0,
          ball.battingTeam,
          ball.bowlingTeam,
          ball.batter,
          ball.nonStriker,
          ball.bowler,
          ball.runsOffBat || 0,
          ball.extraType || null,
          ball.extraRuns || 0,
          ball.totalRuns,
          ball.isWicket ? 1 : 0,
          ball.wicketType || null,
          ball.dismissedBatter || null,
          ball.fielder || null,
          ball.commentary || null,
          ball.commentarySource || null,
          createdAt
        );

        db.prepare(`UPDATE matches SET last_seq = ?, updated_at = ? WHERE id = ?`).run(seq, createdAt, matchId);

        const row = db.prepare(`SELECT * FROM balls WHERE id = ?`).get(Number(info.lastInsertRowid));
        return mapBallRow(row);
      });
    },

    updateBallCommentary(matchId, seq, commentary, source) {
      db.prepare(
        `UPDATE balls SET commentary = ?, commentary_source = ? WHERE match_id = ? AND seq = ?`
      ).run(commentary, source, matchId, seq);
      const row = db.prepare(`SELECT * FROM balls WHERE match_id = ? AND seq = ?`).get(matchId, seq);
      return mapBallRow(row);
    },

    getBallsSince(matchId, sinceSeq = 0, limit = 1000) {
      const safeSince = Number.isFinite(sinceSeq) && sinceSeq > 0 ? Math.floor(sinceSeq) : 0;
      const safeLimit = Math.max(1, Math.min(5000, Number(limit) || 1000));
      const rows = db
        .prepare(`SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`)
        .all(matchId, safeSince, safeLimit);
      return rows.map(mapBallRow);
    },

    getCycleBalls(matchId, cycle) {
      const rows = db
        .prepare(`SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC`)
        .all(matchId, cycle);
      return rows.map(mapBallRow);
    },

    getBallBySeq(matchId, seq) {
      const row = db.prepare(`SELECT * FROM balls WHERE match_id = ? AND seq = ?`).get(matchId, seq);
      return mapBallRow(row);
    },

    // --- Predictions ---
    createPrediction({ matchId, cycle, userId, innings, over, bucket }) {
      const id = `prd_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const createdAt = nowIso();
      db.prepare(
        `INSERT INTO predictions (id, match_id, cycle, user_id, innings, over_num, bucket, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      ).run(id, matchId, cycle, userId, innings, over, bucket, createdAt);
      const row = db.prepare(`SELECT * FROM predictions WHERE id = ?`).get(id);
      return mapPredictionRow(row);
    },

    getPendingPredictionsForOver(matchId, cycle, innings, over) {
      const rows = db
        .prepare(
          `SELECT p.*, u.name AS user_name
           FROM predictions p
           JOIN users u ON u.id = p.user_id
           WHERE p.match_id = ? AND p.cycle = ? AND p.innings = ? AND p.over_num = ? AND p.status = 'pending'`
        )
        .all(matchId, cycle, innings, over);
      return rows.map((row) => ({ ...mapPredictionRow(row), userName: row.user_name }));
    },

    markPredictionScored(id, { actualRuns, actualBucket, points }) {
      const scoredAt = nowIso();
      db.prepare(
        `UPDATE predictions
         SET status = 'scored', actual_runs = ?, actual_bucket = ?, points = ?, scored_at = ?
         WHERE id = ? AND status = 'pending'`
      ).run(actualRuns, actualBucket, points, scoredAt, id);
      const row = db.prepare(`SELECT * FROM predictions WHERE id = ?`).get(id);
      return mapPredictionRow(row);
    },

    getUserPredictions(matchId, userId, cycle = null) {
      let rows;
      if (cycle !== null) {
        rows = db
          .prepare(
            `SELECT * FROM predictions WHERE match_id = ? AND user_id = ? AND cycle = ? ORDER BY innings DESC, over_num DESC`
          )
          .all(matchId, userId, cycle);
      } else {
        rows = db
          .prepare(
            `SELECT * FROM predictions WHERE match_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100`
          )
          .all(matchId, userId);
      }
      return rows.map(mapPredictionRow);
    },

    getLeaderboard(matchId, limit = 50) {
      const rows = db
        .prepare(
          `SELECT
            u.id AS user_id,
            u.name AS name,
            COALESCE(SUM(CASE WHEN p.status = 'scored' THEN p.points ELSE 0 END), 0) AS points,
            COUNT(p.id) AS total_predictions,
            SUM(CASE WHEN p.status = 'scored' THEN 1 ELSE 0 END) AS scored_predictions,
            SUM(CASE WHEN p.points = 10 THEN 1 ELSE 0 END) AS exact_hits,
            SUM(CASE WHEN p.points = 3 THEN 1 ELSE 0 END) AS near_hits
           FROM predictions p
           JOIN users u ON u.id = p.user_id
           WHERE p.match_id = ?
           GROUP BY u.id, u.name
           ORDER BY points DESC, exact_hits DESC, near_hits DESC, u.name ASC
           LIMIT ?`
        )
        .all(matchId, limit);

      return rows.map((row, idx) => ({
        rank: idx + 1,
        userId: row.user_id,
        name: row.name,
        points: Number(row.points || 0),
        totalPredictions: Number(row.total_predictions || 0),
        scoredPredictions: Number(row.scored_predictions || 0),
        exactHits: Number(row.exact_hits || 0),
        nearHits: Number(row.near_hits || 0),
      }));
    },

    // --- Chat ---
    createChatMessage({ matchId, userId, userName, userRole = 'fan', text }) {
      const id = `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const createdAt = nowIso();
      db.prepare(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, matchId, userId, userName, userRole, text, createdAt);
      const row = db.prepare(`SELECT * FROM chat_messages WHERE id = ?`).get(id);
      return mapChatRow(row);
    },

    getRecentChatMessages(matchId, limit = 50) {
      const rows = db
        .prepare(
          `SELECT * FROM (
             SELECT * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?
           ) ORDER BY created_at ASC`
        )
        .all(matchId, limit);
      return rows.map(mapChatRow);
    },

    // --- Innings Summaries ---
    saveInningsSummary({ matchId, cycle, innings, summary, highlights, source }) {
      const id = `sum_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const createdAt = nowIso();
      db.prepare(
        `INSERT OR REPLACE INTO innings_summaries (id, match_id, cycle, innings, summary, highlights_json, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, matchId, cycle, innings, summary, JSON.stringify(highlights), source, createdAt);
      const row = db
        .prepare(`SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? AND innings = ?`)
        .get(matchId, cycle, innings);
      return mapSummaryRow(row);
    },

    getInningsSummaries(matchId, cycle) {
      const rows = db
        .prepare(
          `SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC`
        )
        .all(matchId, cycle);
      return rows.map(mapSummaryRow);
    },
  };

  return repo;
}

export function seedInitialData(repo, { adminEmail, adminPassword, adminName, hashPassword, oversPerInnings = 20 }) {
  repo.ensureAdminUser({
    email: adminEmail,
    name: adminName,
    passwordHash: hashPassword(adminPassword),
  });

  repo.upsertMatch({
    id: 'demo',
    title: 'India vs Australia · Live T20',
    teamA: 'India',
    teamB: 'Australia',
    teamAShort: 'IND',
    teamBShort: 'AUS',
    venue: 'Wankhede Stadium, Mumbai',
    format: 'T20',
    oversPerInnings,
    status: 'live',
    currentCycle: 1,
    squadA: DEFAULT_SQUAD_IND,
    squadB: DEFAULT_SQUAD_AUS,
    toss: { winner: 'IND', decision: 'bat' },
  });

  repo.upsertMatch({
    id: 'eng-sa-t20',
    title: 'England vs South Africa · T20 Classic',
    teamA: 'England',
    teamB: 'South Africa',
    teamAShort: 'ENG',
    teamBShort: 'SA',
    venue: 'Lord’s Cricket Ground, London',
    format: 'T20',
    oversPerInnings: 20,
    status: 'upcoming',
    currentCycle: 1,
    squadA: DEFAULT_SQUAD_ENG,
    squadB: DEFAULT_SQUAD_SA,
    toss: { winner: 'ENG', decision: 'bat' },
  });
}
