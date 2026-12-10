const BETTING_DURATION_MS = 5000;
const CRASH_DISPLAY_MS = 3000;
const GROWTH_RATE = 0.08;
const WELL_SIPHON_RATE = 0.05;

const ALLOWED_PUZZLES = new Set([
  "lights_out",
  "pipe_bridge",
  "detective_case",
  "mastermind",
  "hashi_bridges",
  "kenken_4x4"
]);

const SHOP_ITEMS = {
  shield_3: {
    sku: "shield_3",
    stars: 15,
    title_zh: "防爆护盾 ×3",
    title_en: "Pin Shield x3",
    desc_zh: "1.25x 内秒爆退还 80% 本金，或抵挡深海水雷",
    desc_en: "Refunds 80% bet if crash <= 1.25x or blocks sea mines"
  },
  radar_24h: {
    sku: "radar_24h",
    stars: 50,
    title_zh: "深井探测仪 (24小时)",
    title_en: "Well Radar (24h)",
    desc_zh: "井喷狂欢局瓜分权重 +15%",
    desc_en: "+15% Siphon Well eruption payout weight for 24h"
  },
  vip_30d: {
    sku: "vip_30d",
    stars: 100,
    title_zh: "VIP 铭牌 (30天)",
    title_en: "VIP Pass (30d)",
    desc_zh: "每日签到筹码翻倍 (1000 PTS/天)",
    desc_en: "2x daily check-in rewards (1000 PTS/day)"
  }
};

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
  const intVal = parseInt(hex.slice(0, 8), 16);
  const r = intVal / 0xffffffff;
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
        const inviter = await db.prepare("SELECT tg_id FROM users WHERE tg_id = ?").bind(candidate).first();
        if (inviter) inviterId = candidate;
      }
    }

    const startBalance = inviterId ? 2000.0 : 1000.0;
    const startShield = inviterId ? 1 : 0;

    const stmts = [
      db.prepare(
        `INSERT INTO users (tg_id, username, first_name, balance, shield_count, invited_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        tgId,
        tgUser?.username || "guest",
        tgUser?.first_name || "Player",
        startBalance,
        startShield,
        inviterId
      )
    ];

    if (inviterId) {
      stmts.push(
        db.prepare(
          `UPDATE users
           SET balance = ROUND(balance + 1000.0, 2),
               shield_count = shield_count + 1
           WHERE tg_id = ?`
        ).bind(inviterId)
      );
    }

    await db.batch(stmts);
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

  if (round.status === "betting" && nowMs >= round.started_at) {
    await db.prepare("UPDATE game_rounds SET status = 'running' WHERE round_id = ?")
      .bind(round.round_id).run();
    round.status = "running";
  }

  if (round.status === "running") {
    const flightDurationMs = getElapsedForMultiplier(round.crash_point);
    const crashAtMs = round.started_at + flightDurationMs;
    if (nowMs >= crashAtMs) {
      await settleRoundCrash(db, round);
      round = await db.prepare("SELECT * FROM game_rounds WHERE round_id = ?")
        .bind(round.round_id).first();
    }
  }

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
      const refund = Number((b.bet_amount * 0.8).toFixed(2));
      await db.prepare("UPDATE bets SET payout = ? WHERE bet_id = ?")
        .bind(refund, b.bet_id).run();
      await db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
        .bind(refund, b.tg_id).run();
    }
  }

  if (round.is_eruption_round === 1) {
    const well = await db.prepare("SELECT * FROM siphon_wells WHERE well_id = 'global'").first();
    const winners = await db.prepare(
      `SELECT b.*, u.radar_expire_at
       FROM bets b
       JOIN users u ON b.tg_id = u.tg_id
       WHERE b.round_id = ? AND b.cashout_multiplier >= 2.0`
    ).bind(round.round_id).all();

    const pool = Number(well?.current_pool || 0);
    const distributable = Number((pool * 0.7).toFixed(2));
    const list = winners.results || [];
    const nowSec = Math.floor(Date.now() / 1000);

    const weightedList = list.map((item) => {
      const hasRadar = Number(item.radar_expire_at || 0) > nowSec;
      const weight = Number(item.bet_amount) * (hasRadar ? 1.15 : 1.0);
      return { ...item, weight };
    });

    const totalWeight = weightedList.reduce((sum, item) => sum + item.weight, 0);

    if (distributable > 0 && totalWeight > 0) {
      for (const w of weightedList) {
        const bonus = Number(((w.weight / totalWeight) * distributable).toFixed(2));
        await db.prepare("UPDATE bets SET well_bonus = ? WHERE bet_id = ?")
          .bind(bonus, w.bet_id).run();
        await db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
          .bind(bonus, w.tg_id).run();
      }
      const remainPool = Number((pool - distributable).toFixed(2));
      await db.prepare(
        "UPDATE siphon_wells SET current_pool = ?, status = 'accumulating', last_erupt_at = ?, updated_at = ? WHERE well_id = 'global'"
      ).bind(remainPool, nowSec, nowSec).run();

      await db.prepare("UPDATE game_rounds SET well_payout_total = ? WHERE round_id = ?")
        .bind(distributable, round.round_id).run();
    } else {
      await db.prepare("UPDATE siphon_wells SET status = 'accumulating', updated_at = ? WHERE well_id = 'global'")
        .bind(nowSec).run();
    }
  }
}

async function handleTelegramWebhook(request, env) {
  if (env.WEBHOOK_SECRET) {
    const tokenHeader = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (tokenHeader !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }
  }

  const update = await request.json();
  const botToken = env.BOT_TOKEN;

  if (update.pre_checkout_query && botToken) {
    await fetch(`https://api.telegram.org/bot${botToken}/answerPreCheckoutQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pre_checkout_query_id: update.pre_checkout_query.id,
        ok: true
      })
    });
    return jsonResponse({ ok: true });
  }

  if (update.message && update.message.successful_payment) {
    const sp = update.message.successful_payment;
    const chargeId = sp.telegram_payment_charge_id;
    let payload = {};
    try {
      payload = JSON.parse(sp.invoice_payload || "{}");
    } catch (_) {}

    const tgId = Number(payload.tg_id || update.message.from?.id);
    const sku = payload.sku;
    const item = SHOP_ITEMS[sku];

    if (tgId && item && chargeId) {
      const existing = await env.DB.prepare("SELECT charge_id FROM star_orders WHERE charge_id = ?")
        .bind(chargeId).first();
      if (!existing) {
        const nowSec = Math.floor(Date.now() / 1000);
        const stmts = [
          env.DB.prepare(
            "INSERT INTO star_orders (charge_id, tg_id, sku, stars) VALUES (?, ?, ?, ?)"
          ).bind(chargeId, tgId, sku, sp.total_amount)
        ];

        if (sku === "shield_3") {
          stmts.push(
            env.DB.prepare("UPDATE users SET shield_count = shield_count + 3 WHERE tg_id = ?").bind(tgId)
          );
        } else if (sku === "radar_24h") {
          stmts.push(
            env.DB.prepare(
              "UPDATE users SET radar_expire_at = MAX(radar_expire_at, ?) + 86400 WHERE tg_id = ?"
            ).bind(nowSec, tgId)
          );
        } else if (sku === "vip_30d") {
          stmts.push(
            env.DB.prepare(
              "UPDATE users SET vip_expire_at = MAX(vip_expire_at, ?) + 2592000 WHERE tg_id = ?"
            ).bind(nowSec, tgId)
          );
        }

        await env.DB.batch(stmts);
      }
    }
    return jsonResponse({ ok: true });
  }

  if (update.message && update.message.text === "/start" && botToken) {
    const chatId = update.message.chat.id;
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: "🕹️ Welcome to PinHunt Intelligence & Arcade Hub!\nExplore Detective Case Files, Mastermind Cipher, Hashi Bridges, KenKen Logic & Abyssal Submarine:",
        reply_markup: {
          inline_keyboard: [[
            { text: "🕵️ Open PinHunt Hub", web_app: { url: "https://pinhunt.zhangbanzhuan.workers.dev" } }
          ]]
        }
      })
    });
  }

  return jsonResponse({ ok: true });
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

    if (url.pathname === "/api/webhook" && request.method === "POST") {
      return await handleTelegramWebhook(request, env);
    }

    if (url.pathname.startsWith("/api/")) {
      const initData = request.headers.get("X-TG-Init-Data") || "";
      const tgUser = await verifyTelegramInitData(initData, env.BOT_TOKEN);
      if (env.BOT_TOKEN && !tgUser) {
        return jsonResponse({ error: "Invalid Telegram initData" }, 401);
      }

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

      if (url.pathname === "/api/state" && request.method === "GET") {
        const myBets = await db.prepare(
          "SELECT * FROM bets WHERE round_id = ? AND tg_id = ? ORDER BY bet_id DESC"
        ).bind(round.round_id, user.tg_id).all();

        const recentRounds = await db.prepare(
          "SELECT round_id, crash_point, is_eruption_round, well_payout_total FROM game_rounds WHERE status = 'crashed' ORDER BY round_id DESC LIMIT 12"
        ).all();

        const inviteCountRow = await db.prepare(
          "SELECT COUNT(*) AS cnt FROM users WHERE invited_by = ?"
        ).bind(user.tg_id).first();

        const puzzleStats = await db.prepare(
          "SELECT game_key, MAX(level_num) AS max_level, SUM(clears) AS total_clears FROM puzzle_records WHERE tg_id = ? GROUP BY game_key"
        ).bind(user.tg_id).all();

        return jsonResponse({
          nowMs,
          user,
          inviteCount: inviteCountRow?.cnt || 0,
          puzzleStats: puzzleStats.results || [],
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

      if (url.pathname === "/api/puzzle/claim" && request.method === "POST") {
        const body = await request.json();
        const gameKey = String(body.gameKey || "");
        const levelNum = Math.max(1, Math.min(500, Number(body.levelNum || 1)));
        const moves = Math.max(1, Math.min(999, Number(body.moves || 1)));

        if (!ALLOWED_PUZZLES.has(gameKey)) {
          return jsonResponse({ error: "无效智力关卡" }, 400);
        }

        const prev = await db.prepare(
          "SELECT * FROM puzzle_records WHERE tg_id = ? AND game_key = ? AND level_num = ?"
        ).bind(user.tg_id, gameKey, levelNum).first();

        const baseFirstReward = gameKey === "detective_case" ? 200 : 150;
        const reward = prev ? 35 : baseFirstReward;
        const bestMoves = prev && prev.best_moves > 0 ? Math.min(prev.best_moves, moves) : moves;

        await db.batch([
          db.prepare(
            `INSERT INTO puzzle_records (tg_id, game_key, level_num, clears, best_moves, updated_at)
             VALUES (?, ?, ?, 1, ?, ?)
             ON CONFLICT(tg_id, game_key, level_num) DO UPDATE SET
               clears = clears + 1,
               best_moves = ?,
               updated_at = ?`
          ).bind(
            user.tg_id,
            gameKey,
            levelNum,
            bestMoves,
            Math.floor(Date.now() / 1000),
            bestMoves,
            Math.floor(Date.now() / 1000)
          ),
          db.prepare("UPDATE users SET balance = ROUND(balance + ?, 2) WHERE tg_id = ?")
            .bind(reward, user.tg_id)
        ]);

        const updatedUser = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(user.tg_id).first();
        return jsonResponse({ ok: true, reward, firstClear: !prev, user: updatedUser });
      }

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

      if (url.pathname === "/api/cashout" && request.method === "POST") {
        if (round.status !== "running") {
          return jsonResponse({ error: "当前不可逃顶" }, 400);
        }
        const body = await request.json();
        const betId = Number(body.betId);
        const rawTreasureBonus = Number(body.treasureBonus || 0);
        const safeTreasureBonus = Number.isFinite(rawTreasureBonus)
          ? Math.max(0, Math.min(1.5, Number(rawTreasureBonus.toFixed(2))))
          : 0;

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

        const baseMult = Math.max(1.01, Math.min(round.crash_point, getMultiplierAtElapsed(checkNow - round.started_at)));
        const cashoutMult = Number((baseMult + safeTreasureBonus).toFixed(2));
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
          treasure_bonus: safeTreasureBonus,
          payout,
          user: updatedUser,
          myBets: myBets.results || []
        });
      }

      if (url.pathname === "/api/checkin" && request.method === "POST") {
        const today = new Date().toISOString().slice(0, 10);
        if (user.last_checkin_date === today) {
          return jsonResponse({ error: "今日已签到" }, 400);
        }
        const nowSec = Math.floor(Date.now() / 1000);
        const isVip = Number(user.vip_expire_at || 0) > nowSec;
        const reward = isVip ? 1000 : 500;

        await db.prepare(
          "UPDATE users SET balance = ROUND(balance + ?, 2), last_checkin_date = ? WHERE tg_id = ?"
        ).bind(reward, today, user.tg_id).run();

        const updatedUser = await db.prepare("SELECT * FROM users WHERE tg_id = ?").bind(user.tg_id).first();
        return jsonResponse({ ok: true, reward, user: updatedUser });
      }

      if (url.pathname === "/api/invoice" && request.method === "POST") {
        if (!env.BOT_TOKEN) {
          return jsonResponse({ error: "未配置 BOT_TOKEN" }, 500);
        }
        const body = await request.json();
        const item = SHOP_ITEMS[body.sku];
        if (!item) {
          return jsonResponse({ error: "无效商品" }, 400);
        }
        const isEn = body.lang === "en";
        const tgRes = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/createInvoiceLink`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: isEn ? item.title_en : item.title_zh,
            description: isEn ? item.desc_en : item.desc_zh,
            payload: JSON.stringify({ tg_id: user.tg_id, sku: item.sku }),
            currency: "XTR",
            prices: [{ label: isEn ? item.title_en : item.title_zh, amount: item.stars }]
          })
        });
        const tgData = await tgRes.json();
        if (!tgData.ok) {
          return jsonResponse({ error: tgData.description || "创建订单失败" }, 400);
        }
        return jsonResponse({ ok: true, invoiceLink: tgData.result });
      }

      return jsonResponse({ error: "Not Found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
