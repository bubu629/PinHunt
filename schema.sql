CREATE TABLE IF NOT EXISTS users (
    tg_id INTEGER PRIMARY KEY,
    username TEXT,
    first_name TEXT,
    lang TEXT DEFAULT 'zh',
    balance REAL DEFAULT 1000.0,
    shield_count INTEGER DEFAULT 0,
    radar_expire_at INTEGER DEFAULT 0,
    vip_expire_at INTEGER DEFAULT 0,
    last_checkin_date TEXT,
    invited_by INTEGER,
    created_at INTEGER DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS siphon_wells (
    well_id TEXT PRIMARY KEY DEFAULT 'global',
    current_pool REAL DEFAULT 5000.0,
    trigger_threshold REAL DEFAULT 50000.0,
    status TEXT DEFAULT 'accumulating',
    last_erupt_at INTEGER,
    updated_at INTEGER DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS game_rounds (
    round_id INTEGER PRIMARY KEY AUTOINCREMENT,
    server_seed_hash TEXT NOT NULL,
    server_seed TEXT,
    crash_point REAL NOT NULL,
    is_eruption_round INTEGER DEFAULT 0,
    well_payout_total REAL DEFAULT 0.0,
    status TEXT DEFAULT 'betting',
    started_at INTEGER
);

CREATE TABLE IF NOT EXISTS bets (
    bet_id INTEGER PRIMARY KEY AUTOINCREMENT,
    round_id INTEGER NOT NULL,
    tg_id INTEGER NOT NULL,
    bet_amount REAL NOT NULL,
    well_contribution REAL NOT NULL,
    auto_cashout REAL,
    cashout_multiplier REAL,
    payout REAL DEFAULT 0.0,
    well_bonus REAL DEFAULT 0.0,
    used_shield INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (unixepoch())
);

INSERT OR IGNORE INTO siphon_wells (well_id, current_pool, trigger_threshold, status)
VALUES ('global', 5000.0, 50000.0, 'accumulating');
