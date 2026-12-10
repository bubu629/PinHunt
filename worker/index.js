const BETTING_DURATION_MS = 5000;
const CRASH_DISPLAY_MS = 3000;
const GROWTH_RATE = 0.08; // M(t) = exp(0.08 * t_seconds)
const WELL_SIPHON_RATE = 0.05;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-TG-Init-Data"
    }
  });
}

function getMultiplierAtElapsed(elapsedMs) {
  if (elapsedMs <= 0) return 1.0;
  const t = elapsedMs / 1000;
  return Number(Math.exp(GROWTH_RATE * t).toFixed(2));
}

function getElapsedForMultiplier(mult) {
  if (mult <= 1) return 0;
  return Math.round((Math.log(mult) / GROWTH_RATE) * 1000);
}

async function sha256Hex(input) {
  const buf = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function generateCrashPoint(serverSeed) {
  const hex = await sha256Hex(serverSeed);
  // 取前 8 个十六进制字符（32位无符号整数）
  const intVal = parseInt(hex.slice(0, 8), 16);
  const r = intVal / 0xffffffff;
  // ~3% 秒爆概率 (1.00x)，其余按 97% RTP 分布
  if (r < 0.03) return 1.0;
  const houseEdge = 0.97;
  const raw = houseEdge / (1 - r);
  return Math.max(1.01, Math.min(100.0, Number(raw.toFixed(2))));
}

async function verifyTelegramInitData(initData, botToken) {
  if (!initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  const authDate = Number(params.get("auth_date") || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!authDate || nowSec - authDate > 86400) return null;

  params.delete("hash");
  const entries = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");

  if (!botToken) {
    // 未配置 BOT_TOKEN 时仅解析 user 字段用于过渡联调
    const userRaw = params.get("user");
    return userRaw ? JSON.parse(userRaw) : null;
  }

  const enc = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    "raw",
    enc.encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const secretBytes = await crypto.subtle.sign("HMAC", secretKey, enc.encode(botToken));

  const hmacKey = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBytes = await crypto.subtle.sign("HMAC", hmacKey, enc.encode(dataCheckString));
  const computedHex = [...new Uint8Array(sigBytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

  if (computedHex !== hash) return null;
  const userRaw = params.get("user");
  return userRaw ? JSON.parse(userRaw) : null;
}

async function getOrCreateUser(db, tgUser, startParam) {
  const tgId = tgUser?.id || 100001;
  let user = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(tgId).first();
  if (!user) {
    let inviterId = null;
    if (startParam && startParam.startsWith("ref_")) {
      const candidate = Number(startParam.replace("ref_", ""));
      if (Number.isInteger(candidate) && candidate > 0 && candidate !== tgId) {
        inviterId = candidate;
      }
    }
    await db.prepare(
      `INSERT INTO users (tg_id, username, first_name, invited_by)
       VALUES (?, ?, ?, ?)`
    ).bind(
      tgId,
      tgUser?.username || "guest",
      tgUser?.first_name || "Player",
      inviterId
    ).run();
    user = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(tgId).first();
  }
  return user;
}

async function ensureActiveRound(db) {
  const nowMs = Date.now();
  let round = await db.prepare("SELECT * FROM game_rounds ORDER BY round_id DESC LIMIT 1").first();

  if (!round) {
    return await createNewRound(db, nowMs, 0);
  }

  // 1. 下注期结束 -> 进入飞行期
  if (round.status === "betting" && nowMs >= round.started_at) {
    await db.prepare("UPDATE game_rounds SET status = 'running' WHERE round_id = ?")
      .bind(round.round_id).run();
    round.status = "running";
  }

  // 2. 飞行期检查是否达到爆仓时间
  if (round.status === "running") {
    const flightDurationMs = getElapsedForMultiplier(round.crash_point);
    const crashAtMs = round.started_at + flightDurationMs;
    if (nowMs >= crashAtMs) {
      await settleRoundCrash(db, round);
      round = await db.prepare("SELECT * FROM game_rounds WHERE round_id = ?")
        .bind(round.round_id).first();
    }
  }

  // 3. 爆仓展示期结束 -> 开启下一局
  if (round.status === "crashed") {
    const flightDurationMs = getElapsedForMultiplier(round.crash_point);
    const crashAtMs = round.started_at + flightDurationMs;
    if (nowMs >= crashAtMs + CRASH_DISPLAY_MS) {
      return await createNewRound(db, nowMs, round.well_payout_total || 0);
    }
  }

  return round;
}

async function createNewRound(db, nowMs, prevWellPayout) {
  let well = await db.prepare("SELECT * FROM siphon_wells WHERE well_id = 'global'").first();
  if (!well) {
    await db.prepare(
      "INSERT INTO siphon_wells (well_id, current_pool, trigger_threshold, status) VALUES ('global', 5000.0, 50000.0, 'accumulating')"
    ).run();
    well = await db.prepare("SELECT * FROM siphon_wells WHERE well_id = 'global'").first();
  }

  let isEruption = 0;
  if (well.current_pool >= well.trigger_threshold && prevWellPayout === 0) {
    isEruption = 1;
    await db.prepare("UPDATE siphon_wells SET status = 'erupting', updated_at = ? WHERE well_id = 'global'")
      .bind(Math.floor(nowMs / 1000)).run();
  } else {
    const ratio = well.current_pool / well.trigger_threshold;
    const nextStatus = ratio >= 0.8 ? "boiling" : "accumulating";
    await db.prepare("UPDATE siphon_wells SET status = ?, updated_at = ? WHERE well_id = 'global'")
      .bind(nextStatus, Math.floor(nowMs / 1000)).run();
  }

  const seedBytes = crypto.getRandomValues(new Uint8Array(16));
  const serverSeed = [...seedBytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const serverSeedHash = await sha256Hex(serverSeed);
  const crashPoint = await generateCrashPoint(serverSeed);
  const startedAt = nowMs + BETTING_DURATION_MS;

  const res = await db.prepare(
    `INSERT INTO game_rounds (server_seed_hash, server_seed, crash_point, is_eruption_round, status, started_at)
     VALUES (?, ?, ?, ?, 'betting', ?)`
  ).bind(serverSeedHash, serverSeed, crashPoint, isEruption, startedAt).run();

  return await db.prepare("SELECT * FROM game_rounds WHERE round_id = ?")
    .bind(res.meta.last_row_id).first();
}

async function settleRoundCrash(db, round) {
  await db.prepare("UPDATE game_rounds SET status = 'crashed' WHERE round_id = ? AND status = 'running'")
    .bind(round.round_id).run();

  // 处理自动逃顶（auto_cashout <= crash_point 且尚未逃顶的注单）
  const pendingBets = await db.prepare(
    "SELECT * FROM bets WHERE round_id = ? AND cashout_multiplier IS NULL"
  ).bind(round.round_id).all();

  for (const b of pendingBets.results || []) {
    if (b.auto_cashout && Number(b.auto_cashout) >= 1.01 && Number(b.auto_cashout) <= round.crash_point) {
      const mult = Number(b.auto_cashout);
      const payout = Number((b.bet_amount * mult).toFixed(2));
      await db.prepare(
        "UPDATE bets SET cashout_multiplier = ?, payout = ? WHERE bet_id = ? AND cashout_multiplier IS NULL"
      ).bind(mult, payout, b.bet_id).run();
      await db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
        .bind(payout, b.tg_id).run();
    } else if (b.used_shield && round.crash_point <= 1.25) {
      // 防爆护盾：1.25x 内秒爆退还 80% 本金
      const refund = Number((b.bet_amount * 0.8).toFixed(2));
      await db.prepare("UPDATE bets SET payout = ? WHERE bet_id = ?")
        .bind(refund, b.bet_id).run();
      await db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
        .bind(refund, b.tg_id).run();
    }
  }

  // 若为井喷局，派发 70% 井内奖池给在 >= 2.0x 逃顶的玩家
  if (round.is_eruption_round === 1) {
    const well = await db.prepare("SELECT * FROM siphon_wells WHERE well_id = 'global'").first();
    const winners = await db.prepare(
      "SELECT * FROM bets WHERE round_id = ? AND cashout_multiplier >= 2.0"
    ).bind(round.round_id).all();

    const pool = Number(well?.current_pool || 0);
    const distributable = Number((pool * 0.7).toFixed(2));
    const list = winners.results || [];
    const totalWeight = list.reduce((sum, item) => sum + Number(item.bet_amount), 0);

    if (distributable > 0 && totalWeight > 0) {
      for (const w of list) {
        const bonus = Number(((Number(w.bet_amount) / totalWeight) * distributable).toFixed(2));
        await db.prepare("UPDATE bets SET well_bonus = ? WHERE bet_id = ?")
          .bind(bonus, w.bet_id).run();
        await db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
          .bind(bonus, w.tg_id).run();
      }
      const remainPool = Number((pool - distributable).toFixed(2));
      await db.prepare(
        "UPDATE siphon_wells SET current_pool = ?, status = 'accumulating', last_erupt_at = ?, updated_at = ? WHERE well_id = 'global'"
      ).bind(remainPool, Math.floor(Date.now() / 1000), Math.floor(Date.now() / 1000)).run();

      await db.prepare("UPDATE game_rounds SET well_payout_total = ? WHERE round_id = ?")
        .bind(distributable, round.round_id).run();
    } else {
      await db.prepare("UPDATE siphon_wells SET status = 'accumulating', updated_at = ? WHERE well_id = 'global'")
        .bind(Math.floor(Date.now() / 1000)).run();
    }
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-TG-Init-Data"
        }
      });
    }

    const url = new URL(request.url);
    const db = env.DB;

    if (url.pathname.startsWith("/api/")) {
      const initData = request.headers.get("X-TG-Init-Data") || "";
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      const startParam = url.searchParams.get("startapp") || "";
      const user = await getOrCreateUser(db, tgUser, startParam);
      const round = await ensureActiveRound(db);
      const well = await db.prepare("SELECT * FROM siphon_wells WHERE well_id = 'global'").first();

      const nowMs = Date.now();
      const currentMultiplier = round.status === "running"
        ? Math.min(round.crash_point, getMultiplierAtElapsed(nowMs - round.started_at))
        : round.status === "crashed"
          ? round.crash_point
          : 1.0;

      // 1. 获取全局状态与玩家信息
      if (url.pathname === "/api/state" && request.method === "GET") {
        const myBets = await db.prepare(
          "SELECT * FROM bets WHERE round_id = ? AND tg_id = ? ORDER BY bet_id DESC"
        ).bind(round.round_id, user.tg_id).all();

        const recentRounds = await db.prepare(
          "SELECT round_id, crash_point, is_eruption_round, well_payout_total FROM game_rounds WHERE status = 'crashed' ORDER BY round_id DESC LIMIT 12"
        ).all();

        return jsonResponse({
          nowMs,
          user,
          well,
          round: {
            round_id: round.round_id,
            status: round.status,
            started_at: round.started_at,
            server_seed_hash: round.server_seed_hash,
            server_seed: round.status === "crashed" ? round.server_seed : null,
            crash_point: round.status === "crashed" ? round.crash_point : null,
            is_eruption_round: round.is_eruption_round,
            well_payout_total: round.well_payout_total,
            current_multiplier: currentMultiplier
          },
          myBets: myBets.results || [],
          recentRounds: recentRounds.results || []
        });
      }

      // 2. 下注接口
      if (url.pathname === "/api/bet" && request.method === "POST") {
        if (round.status !== "betting") {
          return jsonResponse({ error: "当前不在下注阶段" }, 400);
        }
        const body = await request.json();
        const amount = Number(body.amount);
        const autoCashout = body.autoCashout ? Number(body.autoCashout) : null;
        const useShield = Boolean(body.useShield);

        if (!Number.isFinite(amount) || amount < 10 || amount > 100000) {
          return jsonResponse({ error: "下注金额需在 10 ~ 100,000 之间" }, 400);
        }

        const existingCount = await db.prepare(
          "SELECT COUNT(*) AS cnt FROM bets WHERE round_id = ? AND tg_id = ?"
        ).bind(round.round_id, user.tg_id).first();
        if ((existingCount?.cnt || 0) >= 2) {
          return jsonResponse({ error: "单局最多可下 2 注" }, 400);
        }

        const freshUser = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(user.tg_id).first();
        if (freshUser.balance < amount) {
          return jsonResponse({ error: "余额不足" }, 400);
        }

        let shieldFlag = 0;
        if (useShield) {
          if (freshUser.shield_count <= 0) {
            return jsonResponse({ error: "防爆护盾不足" }, 400);
          }
          shieldFlag = 1;
        }

        const siphon = Number((amount * WELL_SIPHON_RATE).toFixed(2));

        await db.batch([
          db.prepare(
            `UPDATE users
             SET balance = ROUND(balance - ?, 2),
                 shield_count = shield_count - ?
             WHERE tg_id = ?`
          ).bind(amount, shieldFlag, user.tg_id),
          db.prepare(
            `UPDATE siphon_wells
             SET current_pool = ROUND(current_pool + ?, 2),
                 updated_at = ?
             WHERE well_id = 'global'`
          ).bind(siphon, Math.floor(Date.now() / 1000)),
          db.prepare(
            `INSERT INTO bets (round_id, tg_id, bet_amount, well_contribution, auto_cashout, used_shield)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).bind(round.round_id, user.tg_id, amount, siphon, autoCashout, shieldFlag)
        ]);

        const updatedUser = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(user.tg_id).first();
        const updatedWell = await db.prepare("SELECT * FROM siphon_wells WHERE well_id = 'global'").first();
        const myBets = await db.prepare(
          "SELECT * FROM bets WHERE round_id = ? AND tg_id = ? ORDER BY bet_id DESC"
        ).bind(round.round_id, user.tg_id).all();

        return jsonResponse({
          ok: true,
          user: updatedUser,
          well: updatedWell,
          myBets: myBets.results || []
        });
      }

      // 3. 手动逃顶接口
      if (url.pathname === "/api/cashout" && request.method === "POST") {
        if (round.status !== "running") {
          return jsonResponse({ error: "当前不可逃顶" }, 400);
        }
        const body = await request.json();
        const betId = Number(body.betId);

        const bet = await db.prepare(
          "SELECT * FROM bets WHERE bet_id = ? AND tg_id = ? AND round_id = ?"
        ).bind(betId, user.tg_id, round.round_id).first();

        if (!bet) return jsonResponse({ error: "注单不存在" }, 404);
        if (bet.cashout_multiplier !== null) return jsonResponse({ error: "已逃顶" }, 400);

        const checkNow = Date.now();
        const flightDurationMs = getElapsedForMultiplier(round.crash_point);
        if (checkNow >= round.started_at + flightDurationMs) {
          await settleRoundCrash(db, round);
          return jsonResponse({ error: "已插针爆仓，逃顶失败" }, 400);
        }

        const cashoutMult = Math.max(1.01, Math.min(round.crash_point, getMultiplierAtElapsed(checkNow - round.started_at)));
        const payout = Number((bet.bet_amount * cashoutMult).toFixed(2));

        await db.batch([
          db.prepare(
            "UPDATE bets SET cashout_multiplier = ?, payout = ? WHERE bet_id = ? AND cashout_multiplier IS NULL"
          ).bind(cashoutMult, payout, bet.bet_id),
          db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
            .bind(payout, user.tg_id)
        ]);

        const updatedUser = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(user.tg_id).first();
        const myBets = await db.prepare(
          "SELECT * FROM bets WHERE round_id = ? AND tg_id = ? ORDER BY bet_id DESC"
        ).bind(round.round_id, user.tg_id).all();

        return jsonResponse({
          ok: true,
          cashout_multiplier: cashoutMult,
          payout,
          user: updatedUser,
          myBets: myBets.results || []
        });
      }

      // 4. 每日签到接口
      if (url.pathname === "/api/checkin" && request.method === "POST") {
        const today = new Date().toISOString().slice(0, 10);
        if (user.last_checkin_date === today) {
          return jsonResponse({ error: "今日已签到" }, 400);
        }
        const reward = 500;
        await db.prepare(
          "UPDATE users SET balance = ROUND(balance + ?, 2), last_checkin_date = ? WHERE tg_id = ?"
        ).bind(reward, today, user.tg_id).run();

        const updatedUser = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(user.tg_id).first();
        return jsonResponse({ ok: true, reward, user: updatedUser });
      }

      return jsonResponse({ error: "Not Found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
