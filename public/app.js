const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
  tg.ready();
  tg.expand();
}

const initData = tg ? tg.initData || "" : "";
const startParam = tg && tg.initDataUnsafe ? tg.initDataUnsafe.start_param || "" : "";
const headersBase = initData ? { "Content-Type": "application/json", "X-TG-Init-Data": initData } : { "Content-Type": "application/json" };

const I18N = {
  zh: {
    invite: "邀请 +1000",
    checkin: "签到 +500",
    balance: "可用筹码",
    shield: "护盾 / 好友",
    wellTitle: "🕳️ 深井抽水池 (Siphon Well)",
    accumulating: "蓄水期",
    boiling: "🔥 沸腾预警",
    erupting: "💥 井喷狂欢局",
    wellHint: "每笔下注 5% 注入深井 · 满井下一局 ≥2.0x 逃顶瓜分 70% 奖池",
    bettingPhase: (sec) => `下注倒计时 ${sec}s`,
    runningPhase: "曲线攀升中 · 随时逃顶",
    crashedPhase: (mult) => `插针爆仓 @ ${Number(mult).toFixed(2)}x`,
    activePosition: (amt, mult) => `持仓 ${Number(amt).toFixed(0)} · 当前估值 ${(Number(amt) * mult).toFixed(1)}`,
    eruptionBanner: "💥 井喷局：≥2.0x 逃顶瓜分 70% 深井奖池！",
    betAmount: "下注金额",
    autoCashout: "自动逃顶 (可选)",
    useShield: "用护盾",
    betBtn: "立即下注",
    cashoutBtn: (mult, est) => `逃顶 @ ${mult.toFixed(2)}x (+${est})`,
    waitingBtn: "等待下一局...",
    shopTitle: "⭐ Stars 道具补给站",
    skuShield: "🛡️ 护盾 ×3",
    skuRadar: "📡 探测仪 24h",
    skuVip: "👑 VIP 30天",
    myBets: "本局我的注单",
    noBets: "本局暂无注单",
    cashedOut: (m, p) => `已逃顶 ${Number(m).toFixed(2)}x · 得 ${Number(p).toFixed(2)}`,
    waitingOut: "飞行中",
    busted: "已爆仓",
    checkinOk: (r) => `签到成功 +${r} 筹码！`,
    inviteCopied: "专属邀请链接已复制，转发给好友双方各得 1000 筹码 + 1 护盾！",
    paySuccess: "Stars 支付成功，道具已到账！"
  },
  en: {
    invite: "Invite +1000",
    checkin: "Check-in",
    balance: "Balance",
    shield: "Shields / Refs",
    wellTitle: "🕳️ Siphon Well Pool",
    accumulating: "Accumulating",
    boiling: "🔥 Boiling",
    erupting: "💥 ERUPTION ROUND",
    wellHint: "5% of each bet flows to the well · Full well triggers ≥2.0x cashout split (70%)",
    bettingPhase: (sec) => `Betting closes in ${sec}s`,
    runningPhase: "Climbing · Cash out anytime",
    crashedPhase: (mult) => `Pin Crash @ ${Number(mult).toFixed(2)}x`,
    activePosition: (amt, mult) => `Stake ${Number(amt).toFixed(0)} · Est ${(Number(amt) * mult).toFixed(1)}`,
    eruptionBanner: "💥 ERUPTION: Cash out ≥2.0x to split 70% of well!",
    betAmount: "Bet Amount",
    autoCashout: "Auto Cashout (opt)",
    useShield: "Shield",
    betBtn: "Place Bet",
    cashoutBtn: (mult, est) => `Cash Out @ ${mult.toFixed(2)}x (+${est})`,
    waitingBtn: "Next round soon...",
    shopTitle: "⭐ Stars Item Shop",
    skuShield: "🛡️ Shield x3",
    skuRadar: "📡 Radar 24h",
    skuVip: "👑 VIP 30d",
    myBets: "My Bets This Round",
    noBets: "No bets placed yet",
    cashedOut: (m, p) => `Cashed ${Number(m).toFixed(2)}x · +${Number(p).toFixed(2)}`,
    waitingOut: "In flight",
    busted: "Busted",
    checkinOk: (r) => `Checked in +${r} PTS!`,
    inviteCopied: "Invite link copied! Both get +1000 PTS & 1 Shield.",
    paySuccess: "Stars payment succeeded! Item delivered."
  }
};

let lang = "zh";
let soundEnabled = true;
let audioCtx = null;
let clockOffsetMs = 0;
let state = null;
let lastRoundStatus = null;
let lastRoundId = null;
let reachedMilestones = new Set();

const el = (id) => document.getElementById(id);

function t() {
  return I18N[lang] || I18N.zh;
}

/* ================= Web Audio 合成音效 ================= */
function playTone(type = "bet") {
  if (!soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === "bet") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "cashout") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.07);
      osc.frequency.setValueAtTime(1174, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (type === "milestone") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (type === "crash") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.35);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  } catch (_) {}
}

function haptic(type = "impact", style = "light") {
  if (!tg || !tg.HapticFeedback) return;
  try {
    if (type === "impact") tg.HapticFeedback.impactOccurred(style);
    if (type === "notify") tg.HapticFeedback.notificationOccurred(style);
  } catch (_) {}
}

function setToast(msg) {
  el("statusToast").textContent = msg || "";
}

function applyStaticLang() {
  const d = t();
  el("inviteBtn").textContent = d.invite;
  el("checkinBtn").textContent = d.checkin;
  el("soundBtn").textContent = soundEnabled ? "🔊" : "🔇";
  el("langBtn").textContent = lang === "zh" ? "EN" : "中文";
  el("lblBalance").textContent = d.balance;
  el("lblShield").textContent = d.shield;
  el("wellTitle").textContent = d.wellTitle;
  el("wellHint").textContent = d.wellHint;
  el("lblBetAmount").textContent = d.betAmount;
  el("lblAutoCashout").textContent = d.autoCashout;
  el("lblUseShield").textContent = d.useShield;
  el("lblShop").textContent = d.shopTitle;
  el("skuShieldTitle").textContent = d.skuShield;
  el("skuRadarTitle").textContent = d.skuRadar;
  el("skuVipTitle").textContent = d.skuVip;
  el("lblMyBets").textContent = d.myBets;
}

/* ================= PixiJS 游戏引擎层 ================= */
const pixiContainer = el("pixiContainer");
const STAGE_W = 460;
const STAGE_H = 220;

const appPixi = new PIXI.Application();
let gGrid, gWell, gRig, gTrail, gShip, gFx;
let particles = [];
let floatingTexts = [];
let shakeFrames = 0;
let siphonBeamTimer = 0;
let pixiReady = false;

async function initPixiEngine() {
  if (!window.PIXI) return;
  await appPixi.init({
    width: STAGE_W,
    height: STAGE_H,
    backgroundColor: 0x131824,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true
  });
  pixiContainer.innerHTML = "";
  pixiContainer.appendChild(appPixi.canvas);
  appPixi.canvas.style.width = "100%";
  appPixi.canvas.style.height = "220px";
  appPixi.canvas.style.display = "block";

  gGrid = new PIXI.Graphics();
  gWell = new PIXI.Graphics();
  gRig = new PIXI.Graphics();
  gTrail = new PIXI.Graphics();
  gFx = new PIXI.Graphics();

  gShip = new PIXI.Container();
  const hull = new PIXI.Graphics();
  hull.poly([13, 0, -10, -8, -6, 0, -10, 8]);
  hull.fill(0x22d3ee);
  hull.stroke({ width: 1.5, color: 0xffffff });

  const cockpit = new PIXI.Graphics();
  cockpit.circle(2, 0, 3);
  cockpit.fill(0xfef08a);

  const flame = new PIXI.Graphics();
  flame.poly([-7, -4, -19, 0, -7, 4]);
  flame.fill(0xf59e0b);
  flame.label = "flame";

  gShip.addChild(flame, hull, cockpit);
  appPixi.stage.addChild(gGrid, gWell, gRig, gTrail, gFx, gShip);

  for (let i = 0; i < 26; i++) {
    particles.push({
      kind: "star",
      x: Math.random() * STAGE_W,
      y: Math.random() * STAGE_H,
      vx: -(0.35 + Math.random() * 1.0),
      vy: 0,
      alpha: 0.14 + Math.random() * 0.45,
      size: 1 + Math.random() * 1.6,
      color: 0x94a3b8
    });
  }

  pixiReady = true;
  appPixi.ticker.add(updatePixiScene);
}

function spawnBurst(x, y, color, count = 20) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = 1.6 + Math.random() * 4.4;
    particles.push({
      kind: "spark",
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 28 + Math.random() * 16,
      maxLife: 44,
      size: 2.2 + Math.random() * 2.4,
      color
    });
  }
}

function spawnFloatingLabel(x, y, text, colorHex = "#34D399") {
  const txt = new PIXI.Text({
    text,
    style: {
      fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif",
      fontSize: 13,
      fontWeight: "800",
      fill: colorHex
    }
  });
  txt.anchor.set(0.5);
  txt.x = Math.min(STAGE_W - 65, Math.max(65, x));
  txt.y = Math.max(24, y - 16);
  appPixi.stage.addChild(txt);
  floatingTexts.push({ node: txt, vy: -1.15, life: 56 });
}

function updatePixiScene(ticker) {
  if (!pixiReady) return;
  const dt = ticker.deltaTime || 1;
  const timeSec = performance.now() / 1000;

  if (shakeFrames > 0) {
    shakeFrames -= dt;
    appPixi.stage.x = (Math.random() - 0.5) * 9;
    appPixi.stage.y = (Math.random() - 0.5) * 9;
  } else {
    appPixi.stage.x = 0;
    appPixi.stage.y = 0;
  }

  // 1. 网格与倍率刻度参考线
  gGrid.clear();
  gGrid.stroke({ width: 1, color: 0xffffff, alpha: 0.04 });
  for (let x = 0; x <= STAGE_W; x += 46) {
    gGrid.moveTo(x, 0);
    gGrid.lineTo(x, STAGE_H);
  }
  for (let y = 0; y <= STAGE_H; y += 44) {
    gGrid.moveTo(0, y);
    gGrid.lineTo(STAGE_W, y);
  }

  // 2. 底部深井波浪与抽水井口装置
  const pool = state && state.well ? Number(state.well.current_pool || 0) : 5000;
  const goal = state && state.well ? Number(state.well.trigger_threshold || 50000) : 50000;
  const ratio = Math.min(1, Math.max(0.05, pool / goal));
  const isErupt = state && state.round && state.round.is_eruption_round === 1;
  const wellColor = isErupt ? 0xfbbf24 : (ratio >= 0.8 ? 0xf59e0b : 0x06b6d4);
  const wellBaseY = STAGE_H - 12 - ratio * 22;

  gWell.clear();
  gWell.moveTo(0, STAGE_H);
  for (let x = 0; x <= STAGE_W; x += 12) {
    const wave = Math.sin(x * 0.035 + timeSec * (2.5 + ratio * 4)) * (2.5 + ratio * 3);
    gWell.lineTo(x, wellBaseY + wave);
  }
  gWell.lineTo(STAGE_W, STAGE_H);
  gWell.closePath();
  gWell.fill({ color: wellColor, alpha: 0.2 });

  // 左侧抽水井台座
  gRig.clear();
  gRig.rect(14, STAGE_H - 28, 36, 10);
  gRig.fill({ color: 0x263044, alpha: 0.95 });
  gRig.stroke({ width: 1, color: wellColor, alpha: 0.55 });

  if (siphonBeamTimer > 0) {
    siphonBeamTimer -= dt;
    gRig.moveTo(32, STAGE_H - 28);
    gRig.lineTo(STAGE_W * 0.5, wellBaseY);
    gRig.stroke({ width: 3, color: 0xf59e0b, alpha: Math.min(0.85, siphonBeamTimer / 12) });
  }

  // 3. 飞行轨迹、里程碑与飞船
  const mult = getClientMultiplier();
  const isCrashed = state && state.round && state.round.status === "crashed";
  const isRunning = state && state.round && state.round.status === "running";
  const progress = Math.min(1, Math.max(0, (mult - 1) / 5));

  if (isRunning) {
    for (const m of [1.5, 2.0, 3.0, 5.0]) {
      if (mult >= m && !reachedMilestones.has(m)) {
        reachedMilestones.add(m);
        playTone("milestone");
        spawnFloatingLabel(STAGE_W * 0.72, 42, `⚡ ${m.toFixed(1)}x`, "#FBBF24");
      }
    }
  }

  const startX = 36;
  const startY = STAGE_H - 36;
  const endX = startX + progress * (STAGE_W - 84);
  const endY = startY - Math.pow(progress, 0.82) * (STAGE_H - 86);
  const ctrlX = startX + (endX - startX) * 0.58;
  const ctrlY = startY;

  gTrail.clear();
  if (mult > 1.0 || isCrashed) {
    gTrail.moveTo(startX, startY);
    gTrail.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    gTrail.stroke({
      width: 3.5,
      color: isCrashed ? 0xef4444 : (isErupt ? 0xfbbf24 : 0x22d3ee)
    });
  }

  gShip.x = endX;
  gShip.y = endY;
  gShip.visible = !isCrashed;
  const angle = -Math.atan2(Math.max(1, startY - endY), Math.max(1, endX - startX)) * 0.65;
  gShip.rotation = angle;

  const flameNode = gShip.getChildByLabel("flame");
  if (flameNode) {
    const pulse = isRunning ? (0.85 + Math.sin(timeSec * 30) * 0.38) : 0.4;
    flameNode.scale.set(pulse, 1);
  }

  // 4. 粒子系统
  gFx.clear();
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (p.kind === "star") {
      const speedBoost = isRunning ? (1 + progress * 2.5) : 0.4;
      p.x += p.vx * speedBoost * dt;
      if (p.x < 0) {
        p.x = STAGE_W;
        p.y = Math.random() * STAGE_H;
      }
      gFx.circle(p.x, p.y, p.size);
      gFx.fill({ color: p.color, alpha: p.alpha });
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      } else {
        const a = Math.max(0, p.life / p.maxLife);
        gFx.circle(p.x, p.y, p.size);
        gFx.fill({ color: p.color, alpha: a });
      }
    }
  }

  // 5. 浮动字样
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.node.y += ft.vy * dt;
    ft.life -= dt;
    ft.node.alpha = Math.max(0, ft.life / 56);
    if (ft.life <= 0) {
      appPixi.stage.removeChild(ft.node);
      ft.node.destroy();
      floatingTexts.splice(i, 1);
    }
  }
}

/* ================= 游戏状态与交互层 ================= */
async function fetchState() {
  try {
    const q = startParam ? `?startapp=${encodeURIComponent(startParam)}` : "";
    const res = await fetch(`/api/state${q}`, { headers: headersBase });
    const data = await res.json();
    if (data && data.nowMs) {
      clockOffsetMs = data.nowMs - Date.now();
      const prevStatus = lastRoundStatus;
      const prevRoundId = lastRoundId;
      state = data;
      const curStatus = state.round.status;
      const curRoundId = state.round.round_id;

      if (curRoundId !== prevRoundId) {
        reachedMilestones = new Set();
      }

      if (pixiReady && curRoundId === prevRoundId && prevStatus === "running" && curStatus === "crashed") {
        const mult = Number(state.round.crash_point || 1);
        const progress = Math.min(1, Math.max(0, (mult - 1) / 5));
        const endX = 36 + progress * (STAGE_W - 84);
        const endY = STAGE_H - 36 - Math.pow(progress, 0.82) * (STAGE_H - 86);
        spawnBurst(endX, endY, 0xef4444, 24);
        shakeFrames = 11;
        playTone("crash");
        haptic("notify", "error");
      }

      lastRoundStatus = curStatus;
      lastRoundId = curRoundId;
      renderAll();
    }
  } catch (err) {
    console.error("state sync err:", err);
  }
}

function getServerNowMs() {
  return Date.now() + clockOffsetMs;
}

function getClientMultiplier() {
  if (!state || !state.round) return 1.0;
  const r = state.round;
  if (r.status === "betting") return 1.0;
  if (r.status === "crashed") return Number(r.crash_point || r.current_multiplier || 1.0);
  const elapsedSec = Math.max(0, (getServerNowMs() - Number(r.started_at)) / 1000);
  return Number(Math.exp(0.08 * elapsedSec).toFixed(2));
}

function renderAll() {
  if (!state) return;
  const d = t();
  const { user, well, round, myBets, recentRounds, inviteCount } = state;

  el("balanceVal").textContent = Number(user.balance).toFixed(2);
  el("shieldVal").textContent = user.shield_count;
  el("inviteVal").textContent = inviteCount || 0;
  el("roundBadge").textContent = `ROUND #${round.round_id}`;
  el("seedHashText").textContent = round.server_seed_hash || "--";

  const pool = Number(well.current_pool || 0);
  const goal = Number(well.trigger_threshold || 50000);
  const pct = Math.min(100, Math.max(2, (pool / goal) * 100));
  el("wellPoolVal").textContent = pool.toFixed(2);
  el("wellGoalVal").textContent = goal.toFixed(0);
  el("wellProgressBar").style.width = `${pct}%`;

  const wellCard = el("wellCard");
  wellCard.classList.remove("boiling", "erupting");
  if (round.is_eruption_round === 1 || well.status === "erupting") {
    wellCard.classList.add("erupting");
    el("wellStatusTag").textContent = d.erupting;
  } else if (pct >= 80 || well.status === "boiling") {
    wellCard.classList.add("boiling");
    el("wellStatusTag").textContent = d.boiling;
  } else {
    el("wellStatusTag").textContent = d.accumulating;
  }

  el("historyStrip").innerHTML = (recentRounds || []).map((item) => {
    const val = Number(item.crash_point).toFixed(2);
    const cls = item.is_eruption_round ? "history-pill erupt" : (Number(val) >= 2 ? "history-pill hi" : "history-pill");
    return `<span class="${cls}">${val}x</span>`;
  }).join("");

  const listEl = el("myBetsList");
  if (!myBets || myBets.length === 0) {
    listEl.innerHTML = `<div class="muted-sm">${d.noBets}</div>`;
  } else {
    listEl.innerHTML = myBets.map((b) => {
      let badge = `<span class="muted-sm">${d.waitingOut}</span>`;
      if (b.cashout_multiplier !== null) {
        const totalGot = Number(b.payout || 0) + Number(b.well_bonus || 0);
        badge = `<span class="win-txt">${d.cashedOut(b.cashout_multiplier, totalGot)}</span>`;
      } else if (round.status === "crashed") {
        if (Number(b.payout) > 0) {
          badge = `<span class="win-txt">Shield +${Number(b.payout).toFixed(2)}</span>`;
        } else {
          badge = `<span class="lose-txt">${d.busted}</span>`;
        }
      }
      return `<div class="bet-item"><span>#${b.bet_id} · ${Number(b.bet_amount).toFixed(0)}</span>${badge}</div>`;
    }).join("");
  }

  updateActionButton();
}

function updateActionButton() {
  if (!state || !state.round) return;
  const d = t();
  const r = state.round;
  const mult = getClientMultiplier();
  const btn = el("actionBtn");
  const activeBet = (state.myBets || []).find((b) => b.cashout_multiplier === null);

  btn.classList.remove("cashout");
  el("subHudDisplay").textContent = r.is_eruption_round === 1 ? d.eruptionBanner : "";

  if (r.status === "betting") {
    const remSec = Math.max(0.1, ((Number(r.started_at) - getServerNowMs()) / 1000)).toFixed(1);
    el("phaseDisplay").textContent = d.bettingPhase(remSec);
    el("multDisplay").className = "mult-text";
    el("multDisplay").textContent = "1.00x";
    btn.disabled = (state.myBets || []).length >= 2;
    btn.textContent = d.betBtn;
  } else if (r.status === "running") {
    el("phaseDisplay").textContent = d.runningPhase;
    el("multDisplay").className = "mult-text";
    el("multDisplay").textContent = `${mult.toFixed(2)}x`;
    if (activeBet) {
      el("subHudDisplay").textContent = d.activePosition(activeBet.bet_amount, mult);
      const est = (Number(activeBet.bet_amount) * mult).toFixed(2);
      btn.disabled = false;
      btn.classList.add("cashout");
      btn.textContent = d.cashoutBtn(mult, est);
    } else {
      btn.disabled = true;
      btn.textContent = d.waitingBtn;
    }
  } else {
    el("phaseDisplay").textContent = d.crashedPhase(mult);
    el("multDisplay").className = "mult-text crashed";
    el("multDisplay").textContent = `${mult.toFixed(2)}x`;
    btn.disabled = true;
    btn.textContent = d.waitingBtn;
  }
}

el("actionBtn").addEventListener("click", async () => {
  if (!state || !state.round) return;
  const r = state.round;
  const activeBet = (state.myBets || []).find((b) => b.cashout_multiplier === null);

  if (r.status === "running" && activeBet) {
    haptic("impact", "medium");
    try {
      const res = await fetch("/api/cashout", {
        method: "POST",
        headers: headersBase,
        body: JSON.stringify({ betId: activeBet.bet_id })
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(data.error || "Cashout failed");
        haptic("notify", "error");
      } else {
        playTone("cashout");
        haptic("notify", "success");
        setToast(t().cashedOut(data.cashout_multiplier, data.payout));
        if (pixiReady && gShip) {
          spawnBurst(gShip.x, gShip.y, 0x34d399, 22);
          spawnFloatingLabel(gShip.x, gShip.y, `🪂 +${Number(data.payout).toFixed(0)}`, "#34D399");
        }
        await fetchState();
      }
    } catch (_) {
      setToast("Network error");
    }
    return;
  }

  if (r.status === "betting") {
    const amount = Number(el("betAmount").value);
    const autoCashout = el("autoCashout").value ? Number(el("autoCashout").value) : null;
    const useShield = el("useShield").checked;
    haptic("impact", "light");
    try {
      const res = await fetch("/api/bet", {
        method: "POST",
        headers: headersBase,
        body: JSON.stringify({ amount, autoCashout, useShield })
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(data.error || "Bet failed");
        haptic("notify", "error");
      } else {
        setToast("");
        playTone("bet");
        haptic("notify", "success");
        siphonBeamTimer = 18;
        if (pixiReady) {
          spawnFloatingLabel(STAGE_W / 2, STAGE_H - 28, `💧 +${(amount * 0.05).toFixed(1)} WELL`, "#F59E0B");
        }
        await fetchState();
      }
    } catch (_) {
      setToast("Network error");
    }
  }
});

el("checkinBtn").addEventListener("click", async () => {
  haptic("impact", "light");
  try {
    const res = await fetch("/api/checkin", { method: "POST", headers: headersBase });
    const data = await res.json();
    if (!res.ok) {
      setToast(data.error || "Check-in failed");
    } else {
      playTone("cashout");
      setToast(t().checkinOk(data.reward));
      haptic("notify", "success");
      await fetchState();
    }
  } catch (_) {
    setToast("Network error");
  }
});

el("soundBtn").addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  el("soundBtn").textContent = soundEnabled ? "🔊" : "🔇";
  if (soundEnabled) playTone("bet");
});

el("inviteBtn").addEventListener("click", () => {
  const tgId = state && state.user ? state.user.tg_id : 100001;
  const link = `https://t.me/Pinhuntbot/app?startapp=ref_${tgId}`;
  const shareText = lang === "zh"
    ? "🕳️ 来 PinHunt 插针逃顶，一起灌满深井瓜分超级奖池！"
    : "🕳️ Join PinHunt & fill the Siphon Well for huge jackpot splits!";
  if (tg && tg.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}`);
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(link);
    setToast(t().inviteCopied);
  }
});

document.querySelectorAll(".shop-item[data-sku]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const sku = btn.getAttribute("data-sku");
    haptic("impact", "light");
    try {
      const res = await fetch("/api/invoice", {
        method: "POST",
        headers: headersBase,
        body: JSON.stringify({ sku, lang })
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(data.error || "Invoice failed");
        return;
      }
      if (tg && tg.openInvoice) {
        tg.openInvoice(data.invoiceLink, async (status) => {
          if (status === "paid") {
            playTone("cashout");
            haptic("notify", "success");
            setToast(t().paySuccess);
            await fetchState();
          }
        });
      }
    } catch (_) {
      setToast("Network error");
    }
  });
});

el("langBtn").addEventListener("click", () => {
  lang = lang === "zh" ? "en" : "zh";
  applyStaticLang();
  renderAll();
});

document.querySelectorAll(".btn-mini[data-amt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    el("betAmount").value = btn.getAttribute("data-amt");
    playTone("bet");
    haptic("impact", "light");
  });
});

applyStaticLang();
initPixiEngine().then(() => {
  fetchState();
  setInterval(fetchState, 1200);
  setInterval(updateActionButton, 80);
});
