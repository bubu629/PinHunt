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
    wellTitle: "🌊 深海热泉井 (Siphon Well)",
    accumulating: "蓄水期",
    boiling: "🔥 沸腾预警",
    erupting: "💥 井喷狂欢局",
    wellHint: "每笔下注 5% 注入深海井 · 满井下一局 ≥2.0x 逃顶瓜分 70% 奖池",
    bettingPhase: (sec) => `下潜准备 ${sec}s`,
    runningPhase: "深海寻宝中 · 随时发射浮标逃顶",
    crashedPhase: (mult) => `水压插针爆仓 @ ${Number(mult).toFixed(2)}x`,
    activePosition: (amt, mult) => `艇载 ${Number(amt).toFixed(0)} · 捞取 ${(Number(amt) * mult).toFixed(1)}`,
    eruptionBanner: "💥 井喷局：≥2.0x 逃顶瓜分 70% 热泉奖池",
    betAmount: "下注金额",
    autoCashout: "自动逃顶 (可选)",
    useShield: "用护盾",
    betBtn: "立即下潜",
    cashoutBtn: (mult, est) => `逃顶 @ ${mult.toFixed(2)}x (+${est})`,
    waitingBtn: "等待下一潜...",
    shopTitle: "⭐ Stars 道具补给站",
    skuShield: "🛡️ 护盾 ×3",
    skuRadar: "📡 探测仪 24h",
    skuVip: "👑 VIP 30天",
    myBets: "本局我的注单",
    noBets: "本局暂无注单",
    cashedOut: (m, p) => `已逃顶 ${Number(m).toFixed(2)}x · 得 ${Number(p).toFixed(2)}`,
    waitingOut: "下潜中",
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
    wellTitle: "🌊 Abyssal Siphon Well",
    accumulating: "Accumulating",
    boiling: "🔥 Boiling",
    erupting: "💥 ERUPTION ROUND",
    wellHint: "5% of each bet flows to the abyssal well · Full well splits 70% at ≥2.0x",
    bettingPhase: (sec) => `Dive in ${sec}s`,
    runningPhase: "Deep diving · Launch buoy anytime",
    crashedPhase: (mult) => `Hull implosion @ ${Number(mult).toFixed(2)}x`,
    activePosition: (amt, mult) => `Cargo ${Number(amt).toFixed(0)} · Est ${(Number(amt) * mult).toFixed(1)}`,
    eruptionBanner: "💥 ERUPTION: ≥2.0x splits 70% well!",
    betAmount: "Bet Amount",
    autoCashout: "Auto Cashout (opt)",
    useShield: "Shield",
    betBtn: "Dive Now",
    cashoutBtn: (mult, est) => `Cash Out @ ${mult.toFixed(2)}x (+${est})`,
    waitingBtn: "Next dive soon...",
    shopTitle: "⭐ Stars Item Shop",
    skuShield: "🛡️ Shield x3",
    skuRadar: "📡 Radar 24h",
    skuVip: "👑 VIP 30d",
    myBets: "My Bets This Round",
    noBets: "No bets placed yet",
    cashedOut: (m, p) => `Cashed ${Number(m).toFixed(2)}x · +${Number(p).toFixed(2)}`,
    waitingOut: "Diving",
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
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "cashout") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.setValueAtTime(860, now + 0.07);
      osc.frequency.setValueAtTime(1140, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (type === "milestone") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(1240, now + 0.08);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (type === "crash") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.35);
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

/* ================= PixiJS 深海潜艇与热泉井引擎 ================= */
const pixiContainer = el("pixiContainer");
const STAGE_W = 460;
const STAGE_H = 250;

const appPixi = new PIXI.Application();
let gBg, gWell, gRig, gTrail, gSub, gFx;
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
    backgroundColor: 0x09131e,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true
  });
  pixiContainer.innerHTML = "";
  pixiContainer.appendChild(appPixi.canvas);
  appPixi.canvas.style.width = "100%";
  appPixi.canvas.style.height = "250px";
  appPixi.canvas.style.display = "block";

  gBg = new PIXI.Graphics();
  gWell = new PIXI.Graphics();
  gRig = new PIXI.Graphics();
  gTrail = new PIXI.Graphics();
  gFx = new PIXI.Graphics();

  // 深海潜艇实体：螺旋桨 + 尾舵 + 流线艇身 + 指挥塔 + 发光舷窗 + 聚光灯
  gSub = new PIXI.Container();

  const propBlade = new PIXI.Graphics();
  propBlade.roundRect(-2, -8, 4, 16, 2);
  propBlade.fill(0xfbbf24);
  propBlade.x = -17;
  propBlade.label = "prop";

  const tailFin = new PIXI.Graphics();
  tailFin.poly([-11, -5, -17, -11, -15, 0, -17, 11, -11, 5]);
  tailFin.fill(0x0284c7);

  const conningTower = new PIXI.Graphics();
  conningTower.roundRect(-5, -13, 10, 7, 3);
  conningTower.fill(0xf59e0b);
  conningTower.stroke({ width: 1.2, color: 0xfef08a });

  const hull = new PIXI.Graphics();
  hull.roundRect(-14, -7, 28, 14, 7);
  hull.fill(0x0ea5e9);
  hull.stroke({ width: 1.5, color: 0xe0f2fe });

  const porthole1 = new PIXI.Graphics();
  porthole1.circle(4, 0, 3.3);
  porthole1.fill(0xfef08a);
  porthole1.stroke({ width: 1.2, color: 0x0c4a6e });

  const porthole2 = new PIXI.Graphics();
  porthole2.circle(-4, 0, 2.5);
  porthole2.fill(0x7dd3fc);

  const beam = new PIXI.Graphics();
  beam.poly([14, -3, 38, -11, 38, 11, 14, 3]);
  beam.fill({ color: 0xfef08a, alpha: 0.16 });
  beam.label = "beam";

  gSub.addChild(beam, propBlade, tailFin, conningTower, hull, porthole1, porthole2);
  appPixi.stage.addChild(gBg, gWell, gRig, gTrail, gFx, gSub);

  // 海底浮游微粒与上升气泡
  for (let i = 0; i < 34; i++) {
    particles.push({
      kind: "bubble",
      x: Math.random() * STAGE_W,
      y: Math.random() * (STAGE_H - 32),
      vx: -(0.3 + Math.random() * 0.8),
      vy: -(0.35 + Math.random() * 0.9),
      alpha: 0.16 + Math.random() * 0.45,
      size: 1.3 + Math.random() * 2.2,
      color: i % 5 === 0 ? 0xfbbf24 : 0x67e8f9
    });
  }

  pixiReady = true;
  appPixi.ticker.add(updatePixiScene);
}

function spawnBurst(x, y, color, count = 26) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const speed = 1.8 + Math.random() * 5.0;
    particles.push({
      kind: "spark",
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 30 + Math.random() * 18,
      maxLife: 48,
      size: 2.5 + Math.random() * 2.8,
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
      fontWeight: "900",
      fill: colorHex,
      stroke: { color: "#06101A", width: 3 }
    }
  });
  txt.anchor.set(0.5);
  txt.x = Math.min(STAGE_W - 72, Math.max(72, x));
  txt.y = Math.max(24, y - 16);
  appPixi.stage.addChild(txt);
  floatingTexts.push({ node: txt, vy: -1.15, life: 60 });
}

function updatePixiScene(ticker) {
  if (!pixiReady) return;
  const dt = ticker.deltaTime || 1;
  const timeSec = performance.now() / 1000;

  if (shakeFrames > 0) {
    shakeFrames -= dt;
    appPixi.stage.x = (Math.random() - 0.5) * 10;
    appPixi.stage.y = (Math.random() - 0.5) * 10;
  } else {
    appPixi.stage.x = 0;
    appPixi.stage.y = 0;
  }

  const mult = getClientMultiplier();
  const isCrashed = state && state.round && state.round.status === "crashed";
  const isRunning = state && state.round && state.round.status === "running";
  const isErupt = state && state.round && state.round.is_eruption_round === 1;

  // 1. 深海海水层次与声呐网格
  gBg.clear();
  for (let y = 0; y < STAGE_H; y += 10) {
    const tone = isErupt ? 0x1b170c : 0x091522;
    gBg.rect(0, y, STAGE_W, 10);
    gBg.fill({ color: tone, alpha: 0.72 });
  }

  gBg.stroke({ width: 1, color: 0x38bdf8, alpha: 0.045 });
  for (let x = 0; x <= STAGE_W; x += 52) {
    gBg.moveTo(x, 0);
    gBg.lineTo(x, STAGE_H);
  }
  for (let y = 0; y <= STAGE_H - 36; y += 44) {
    gBg.moveTo(0, y);
    gBg.lineTo(STAGE_W, y);
  }

  // 2. 底部深海热泉抽水池与潜艇坞站
  const pool = state && state.well ? Number(state.well.current_pool || 0) : 5000;
  const goal = state && state.well ? Number(state.well.trigger_threshold || 50000) : 50000;
  const ratio = Math.min(1, Math.max(0.08, pool / goal));
  const wellColor = isErupt ? 0xfbbf24 : (ratio >= 0.8 ? 0xf59e0b : 0x22d3ee);
  const wellTopY = STAGE_H - 14 - ratio * 26;

  gWell.clear();
  gWell.rect(0, STAGE_H - 14, STAGE_W, 14);
  gWell.fill(0x0c1926);

  gWell.moveTo(0, STAGE_H);
  for (let x = 0; x <= STAGE_W; x += 10) {
    const wave = Math.sin(x * 0.032 + timeSec * (2.5 + ratio * 4.5)) * (2.5 + ratio * 3.5);
    gWell.lineTo(x, wellTopY + wave);
  }
  gWell.lineTo(STAGE_W, STAGE_H);
  gWell.closePath();
  gWell.fill({ color: wellColor, alpha: 0.26 });

  for (let x = 0; x <= STAGE_W; x += 10) {
    const wave = Math.sin(x * 0.032 + timeSec * (2.5 + ratio * 4.5)) * (2.5 + ratio * 3.5);
    if (x === 0) gWell.moveTo(x, wellTopY + wave);
    else gWell.lineTo(x, wellTopY + wave);
  }
  gWell.stroke({ width: 2, color: wellColor, alpha: 0.8 });

  // 左侧深海抽水井装置
  gRig.clear();
  gRig.roundRect(16, STAGE_H - 42, 46, 12, 4);
  gRig.fill(0x1e2d42);
  gRig.stroke({ width: 1.5, color: wellColor, alpha: 0.85 });
  gRig.rect(34, STAGE_H - 56, 10, 14);
  gRig.fill(0x334155);

  if (siphonBeamTimer > 0) {
    siphonBeamTimer -= dt;
    const beamAlpha = Math.min(0.9, siphonBeamTimer / 14);
    gRig.moveTo(39, wellTopY);
    gRig.lineTo(39, STAGE_H - 56);
    gRig.lineTo(STAGE_W * 0.55, wellTopY);
    gRig.stroke({ width: 3.5, color: 0xfbbf24, alpha: beamAlpha });
  }

  // 3. 潜艇航迹、里程碑与姿态
  const progress = Math.min(1, Math.max(0, (mult - 1) / 5));
  if (isRunning) {
    for (const m of [1.5, 2.0, 3.0, 5.0]) {
      if (mult >= m && !reachedMilestones.has(m)) {
        reachedMilestones.add(m);
        playTone("milestone");
        spawnFloatingLabel(STAGE_W * 0.72, 48, `🌊 ${m.toFixed(1)}x`, "#FBBF24");
      }
    }
  }

  const startX = 44;
  const startY = STAGE_H - 56;
  const endX = startX + progress * (STAGE_W - 96);
  const endY = startY - Math.pow(progress, 0.82) * (STAGE_H - 104);
  const ctrlX = startX + (endX - startX) * 0.58;
  const ctrlY = startY;

  gTrail.clear();
  if (mult > 1.0 || isCrashed) {
    gTrail.moveTo(startX, startY);
    gTrail.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    gTrail.lineTo(endX, wellTopY);
    gTrail.lineTo(startX, wellTopY);
    gTrail.closePath();
    gTrail.fill({
      color: isCrashed ? 0xef4444 : (isErupt ? 0xfbbf24 : 0x22d3ee),
      alpha: 0.09
    });

    gTrail.moveTo(startX, startY);
    gTrail.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
    gTrail.stroke({
      width: 4,
      color: isCrashed ? 0xef4444 : (isErupt ? 0xfbbf24 : 0x22d3ee)
    });
  }

  gSub.x = endX;
  gSub.y = endY;
  gSub.visible = !isCrashed;
  const pitch = -Math.atan2(Math.max(1, startY - endY), Math.max(1, endX - startX)) * 0.55;
  gSub.rotation = pitch + (isRunning ? Math.sin(timeSec * 8) * 0.04 : 0);

  const prop = gSub.getChildByLabel("prop");
  if (prop) {
    prop.scale.y = isRunning ? (0.35 + Math.abs(Math.sin(timeSec * 36)) * 0.75) : 0.4;
  }
  const beamNode = gSub.getChildByLabel("beam");
  if (beamNode) {
    beamNode.alpha = isRunning ? (0.65 + Math.sin(timeSec * 6) * 0.25) : 0.2;
  }

  // 4. 海底气泡与爆炸火花
  gFx.clear();
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (p.kind === "bubble") {
      const speedBoost = isRunning ? (1.2 + progress * 2.6) : 0.5;
      p.x += p.vx * speedBoost * dt;
      p.y += p.vy * speedBoost * dt;
      if (p.x < 0 || p.y < 10) {
        p.x = Math.random() * STAGE_W;
        p.y = STAGE_H - 18 - Math.random() * 20;
      }
      gFx.circle(p.x, p.y, p.size);
      gFx.stroke({ width: 1, color: p.color, alpha: p.alpha });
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
    ft.node.alpha = Math.max(0, ft.life / 60);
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
        const endX = 44 + progress * (STAGE_W - 96);
        const endY = (STAGE_H - 56) - Math.pow(progress, 0.82) * (STAGE_H - 104);
        spawnBurst(endX, endY, 0xef4444, 28);
        spawnFloatingLabel(endX, endY, `💥 PIN ${mult.toFixed(2)}x`, "#F87171");
        shakeFrames = 12;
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
        if (pixiReady && gSub) {
          spawnBurst(gSub.x, gSub.y, 0x34d399, 24);
          spawnFloatingLabel(gSub.x, gSub.y, `🛟 +${Number(data.payout).toFixed(0)}`, "#34D399");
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
        siphonBeamTimer = 20;
        if (pixiReady) {
          spawnFloatingLabel(STAGE_W * 0.55, STAGE_H - 36, `💧 +${(amount * 0.05).toFixed(1)} WELL`, "#F59E0B");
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
    ? "🌊 来 PinHunt 深海潜艇逃顶，一起灌满热泉井瓜分超级奖池！"
    : "🌊 Join PinHunt Abyssal Sub & fill the Siphon Well for huge jackpot splits!";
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
