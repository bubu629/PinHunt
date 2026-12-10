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
    wellHint: "滑动屏幕控深躲水雷、撞宝箱叠倍率！每注 5% 注入深井，满井 ≥2.0x 瓜分 70%",
    bettingPhase: (sec) => `下潜准备 ${sec}s`,
    runningPhase: "上下滑动躲水雷 · 撞宝箱加倍率",
    crashedPhase: (mult) => `水压插针爆仓 @ ${Number(mult).toFixed(2)}x`,
    activePosition: (amt, mult, bonus) => `艇载 ${Number(amt).toFixed(0)} · 宝藏 +${bonus.toFixed(2)}x · 捞取 ${(Number(amt) * (mult + bonus)).toFixed(1)}`,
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
    wellHint: "Drag vertically to dodge sea mines & grab chests! 5% flows to well; ≥2.0x splits 70%",
    bettingPhase: (sec) => `Dive in ${sec}s`,
    runningPhase: "Drag up/down: dodge mines, grab chests",
    crashedPhase: (mult) => `Hull implosion @ ${Number(mult).toFixed(2)}x`,
    activePosition: (amt, mult, bonus) => `Stake ${Number(amt).toFixed(0)} · Chest +${bonus.toFixed(2)}x · Est ${(Number(amt) * (mult + bonus)).toFixed(1)}`,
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
let phaserSceneRef = null;
let roundTreasureBonus = 0; // 当前局拾取深海宝藏累计的额外倍率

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
    } else if (type === "chest") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(1380, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (type === "mine") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.22);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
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

/* ================= Phaser 3 深海潜艇：躲避水雷 & 拾取宝藏场景 ================= */
const GAME_W = 460;
const GAME_H = 260;

class AbyssalScene extends Phaser.Scene {
  constructor() {
    super("AbyssalScene");
    this.siphonBeamTimer = 0;
    this.spawnTimer = 0;
    this.entities = []; // { kind: 'mine' | 'chest' | 'pearl', container, x, y, vx, vy, radius, value }
    this.targetOffsetY = 0;
    this.currentOffsetY = 0;
    this.invulnTimer = 0;
  }

  create() {
    phaserSceneRef = this;
    this.bgGfx = this.add.graphics();
    this.wellGfx = this.add.graphics();
    this.trailGfx = this.add.graphics();

    const pGfx = this.make.graphics({ x: 0, y: 0, add: false });
    pGfx.fillStyle(0xffffff, 1);
    pGfx.fillCircle(4, 4, 4);
    pGfx.generateTexture("bubbleTex", 8, 8);
    pGfx.clear();
    pGfx.fillStyle(0xfbbf24, 1);
    pGfx.fillCircle(4, 4, 4);
    pGfx.generateTexture("sparkTex", 8, 8);
    pGfx.destroy();

    this.bubbleEmitter = this.add.particles(0, 0, "bubbleTex", {
      x: { min: 20, max: GAME_W - 20 },
      y: GAME_H - 18,
      speedX: { min: -25, max: 10 },
      speedY: { min: -55, max: -20 },
      scale: { start: 0.55, end: 0.1 },
      alpha: { start: 0.45, end: 0 },
      lifespan: 1800,
      frequency: 140,
      tint: 0x67e8f9
    });

    this.sparkEmitter = this.add.particles(0, 0, "sparkTex", {
      emitting: false,
      speed: { min: 40, max: 170 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.9, end: 0 },
      lifespan: 520,
      gravityY: 140
    });

    // 深海潜艇实体
    this.subContainer = this.add.container(46, GAME_H - 58);

    const beam = this.add.polygon(26, 0, [0, -3, 26, -12, 26, 12, 0, 3], 0xfef08a, 0.14);
    const prop = this.add.rectangle(-18, 0, 4, 16, 0xfbbf24);
    const finTop = this.add.triangle(-12, -8, -6, -4, -15, -13, -14, -3, 0x0284c7);
    const finBot = this.add.triangle(-12, 8, -6, 4, -15, 13, -14, 3, 0x0284c7);
    const tower = this.add.graphics();
    tower.fillStyle(0xf59e0b, 1);
    tower.fillRoundedRect(-5, -13, 10, 7, 3);
    tower.lineStyle(1.2, 0xfef08a, 1);
    tower.strokeRoundedRect(-5, -13, 10, 7, 3);

    const hull = this.add.graphics();
    hull.fillStyle(0x0ea5e9, 1);
    hull.fillRoundedRect(-14, -7, 28, 14, 7);
    hull.lineStyle(1.5, 0xe0f2fe, 1);
    hull.strokeRoundedRect(-14, -7, 28, 14, 7);

    const window1 = this.add.circle(4, 0, 3.3, 0xfef08a);
    window1.setStrokeStyle(1.2, 0x0c4a6e);
    const window2 = this.add.circle(-4, 0, 2.4, 0x7dd3fc);

    // 机动方向指示微光环
    const maneuverRing = this.add.circle(0, 0, 18);
    maneuverRing.setStrokeStyle(1, 0x38bdf8, 0.25);

    this.subContainer.add([maneuverRing, beam, prop, finTop, finBot, tower, hull, window1, window2]);
    this.subProp = prop;
    this.subBeam = beam;

    // 触控与鼠标上下机动控制（在画布上按下/拖动上下调整潜艇深度偏移）
    this.input.on("pointerdown", (pointer) => {
      this.adjustDepthByPointer(pointer.y);
    });
    this.input.on("pointermove", (pointer) => {
      if (pointer.isDown) {
        this.adjustDepthByPointer(pointer.y);
      }
    });
  }

  adjustDepthByPointer(pointerY) {
    // 把画布纵向划分为上下机动区，映射到 -58px ~ +58px 的垂直规避偏移
    const norm = Phaser.Math.Clamp((pointerY - GAME_H * 0.45) / (GAME_H * 0.45), -1, 1);
    this.targetOffsetY = norm * 62;
  }

  clearEntities() {
    for (const ent of this.entities) {
      if (ent.container) ent.container.destroy();
    }
    this.entities = [];
    this.targetOffsetY = 0;
    this.currentOffsetY = 0;
  }

  spawnHazardOrTreasure() {
    const roll = Math.random();
    const spawnX = GAME_W + 24;
    const spawnY = Phaser.Math.Between(36, GAME_H - 54);
    const c = this.add.container(spawnX, spawnY);

    if (roll < 0.48) {
      // 深渊带刺水雷（红色闪烁引信）
      const body = this.add.circle(0, 0, 10, 0x1e293b);
      body.setStrokeStyle(2, 0xef4444);
      const spikes = this.add.graphics();
      spikes.lineStyle(2, 0xf87171, 1);
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        spikes.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
        spikes.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
      }
      spikes.strokePath();
      const core = this.add.circle(0, 0, 3.5, 0xef4444);
      c.add([spikes, body, core]);

      this.entities.push({
        kind: "mine",
        container: c,
        x: spawnX,
        y: spawnY,
        vx: -(115 + Math.random() * 55),
        vy: Math.sin(spawnY) * 12,
        radius: 17,
        core
      });
    } else if (roll < 0.78) {
      // 深海黄金宝箱（+0.15x ~ +0.25x 倍率加成）
      const glow = this.add.circle(0, 0, 15, 0xfbbf24, 0.22);
      const box = this.add.graphics();
      box.fillStyle(0xd97706, 1);
      box.fillRoundedRect(-10, -7, 20, 14, 3);
      box.lineStyle(1.5, 0xfef08a, 1);
      box.strokeRoundedRect(-10, -7, 20, 14, 3);
      box.fillStyle(0xfef08a, 1);
      box.fillRect(-10, -2, 20, 3);
      box.fillCircle(0, 0, 2.5);
      c.add([glow, box]);

      const bonus = Number((0.15 + Math.floor(Math.random() * 3) * 0.05).toFixed(2));
      this.entities.push({
        kind: "chest",
        container: c,
        x: spawnX,
        y: spawnY,
        vx: -(95 + Math.random() * 45),
        vy: 0,
        radius: 19,
        value: bonus
      });
    } else {
      // 发光能量珍珠（+0.05x ~ +0.10x 倍率加成）
      const halo = this.add.circle(0, 0, 12, 0x22d3ee, 0.22);
      const pearl = this.add.circle(0, 0, 6.5, 0xe0f2fe);
      pearl.setStrokeStyle(1.5, 0x38bdf8);
      c.add([halo, pearl]);

      const bonus = Math.random() > 0.5 ? 0.1 : 0.05;
      this.entities.push({
        kind: "pearl",
        container: c,
        x: spawnX,
        y: spawnY,
        vx: -(105 + Math.random() * 50),
        vy: 0,
        radius: 17,
        value: bonus
      });
    }
  }

  triggerSiphonBeam() {
    this.siphonBeamTimer = 0.45;
  }

  triggerCashoutFx(payout) {
    this.sparkEmitter.setParticleTint(0x34d399);
    this.sparkEmitter.explode(22, this.subContainer.x, this.subContainer.y);
    this.showFloatingText(this.subContainer.x, this.subContainer.y - 16, `🛟 +${Number(payout).toFixed(0)}`, "#34D399");
  }

  triggerCrashFx(mult) {
    this.sparkEmitter.setParticleTint(0xef4444);
    this.sparkEmitter.explode(28, this.subContainer.x, this.subContainer.y);
    this.showFloatingText(this.subContainer.x, this.subContainer.y - 16, `💥 ${Number(mult).toFixed(2)}x`, "#F87171");
    this.cameras.main.shake(220, 0.008);
  }

  showFloatingText(x, y, label, color) {
    const clampedX = Phaser.Math.Clamp(x, 68, GAME_W - 68);
    const clampedY = Phaser.Math.Clamp(y, 26, GAME_H - 36);
    const txt = this.add.text(clampedX, clampedY, label, {
      fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif",
      fontSize: "13px",
      fontStyle: "bold",
      color,
      stroke: "#06101A",
      strokeThickness: 3
    }).setOrigin(0.5);

    this.tweens.add({
      targets: txt,
      y: clampedY - 26,
      alpha: 0,
      duration: 950,
      ease: "Cubic.easeOut",
      onComplete: () => txt.destroy()
    });
  }

  update(_time, delta) {
    const dtSec = delta / 1000;
    const tSec = this.time.now / 1000;
    const mult = getClientMultiplier();
    const isCrashed = Boolean(state && state.round && state.round.status === "crashed");
    const isRunning = Boolean(state && state.round && state.round.status === "running");
    const isErupt = Boolean(state && state.round && state.round.is_eruption_round === 1);

    // 背景与声呐网格
    this.bgGfx.clear();
    this.bgGfx.fillStyle(isErupt ? 0x1c170c : 0x08131f, 1);
    this.bgGfx.fillRect(0, 0, GAME_W, GAME_H);

    this.bgGfx.lineStyle(1, 0x38bdf8, 0.05);
    for (let x = 0; x <= GAME_W; x += 52) {
      this.bgGfx.moveTo(x, 0);
      this.bgGfx.lineTo(x, GAME_H);
    }
    for (let y = 0; y <= GAME_H - 36; y += 44) {
      this.bgGfx.moveTo(0, y);
      this.bgGfx.lineTo(GAME_W, y);
    }
    this.bgGfx.strokePath();

    // 底部深海热泉井水位
    const pool = state && state.well ? Number(state.well.current_pool || 0) : 5000;
    const goal = state && state.well ? Number(state.well.trigger_threshold || 50000) : 50000;
    const ratio = Phaser.Math.Clamp(pool / goal, 0.08, 1);
    const wellColor = isErupt ? 0xfbbf24 : (ratio >= 0.8 ? 0xf59e0b : 0x22d3ee);
    const wellTopY = GAME_H - 14 - ratio * 26;

    this.wellGfx.clear();
    this.wellGfx.fillStyle(wellColor, 0.24);
    this.wellGfx.beginPath();
    this.wellGfx.moveTo(0, GAME_H);
    for (let x = 0; x <= GAME_W; x += 12) {
      const wave = Math.sin(x * 0.032 + tSec * (2.6 + ratio * 4.5)) * (2.5 + ratio * 3.5);
      this.wellGfx.lineTo(x, wellTopY + wave);
    }
    this.wellGfx.lineTo(GAME_W, GAME_H);
    this.wellGfx.closePath();
    this.wellGfx.fillPath();

    // 井口底座与下注抽水光束
    this.wellGfx.fillStyle(0x1e2d42, 1);
    this.wellGfx.fillRoundedRect(16, GAME_H - 42, 46, 12, 4);
    this.wellGfx.lineStyle(1.5, wellColor, 0.85);
    this.wellGfx.strokeRoundedRect(16, GAME_H - 42, 46, 12, 4);

    if (this.siphonBeamTimer > 0) {
      this.siphonBeamTimer -= dtSec;
      this.wellGfx.lineStyle(3.5, 0xfbbf24, Phaser.Math.Clamp(this.siphonBeamTimer / 0.45, 0, 0.9));
      this.wellGfx.beginPath();
      this.wellGfx.moveTo(39, wellTopY);
      this.wellGfx.lineTo(39, GAME_H - 56);
      this.wellGfx.lineTo(GAME_W * 0.56, wellTopY);
      this.wellGfx.strokePath();
    }

    // 里程碑提示
    if (isRunning) {
      for (const m of [1.5, 2.0, 3.0, 5.0]) {
        if (mult >= m && !reachedMilestones.has(m)) {
          reachedMilestones.add(m);
          playTone("milestone");
          this.showFloatingText(GAME_W * 0.72, 48, `🌊 ${m.toFixed(1)}x`, "#FBBF24");
        }
      }
    }

    // 航迹与潜艇位置（基础轨迹高度 + 玩家上下躲避偏移）
    const progress = Phaser.Math.Clamp((mult - 1) / 5, 0, 1);
    const startX = 46;
    const startY = GAME_H - 58;
    const baseEndX = startX + progress * (GAME_W - 110);
    const baseEndY = startY - Math.pow(progress, 0.82) * (GAME_H - 112);

    this.currentOffsetY = Phaser.Math.Linear(this.currentOffsetY, isRunning ? this.targetOffsetY : 0, 0.14);
    const subX = baseEndX;
    const subY = Phaser.Math.Clamp(baseEndY + this.currentOffsetY, 26, wellTopY - 14);

    this.trailGfx.clear();
    if (mult > 1.0 || isCrashed) {
      const curve = new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(startX, startY),
        new Phaser.Math.Vector2(startX + (subX - startX) * 0.55, startY),
        new Phaser.Math.Vector2(subX, subY)
      );
      const pts = curve.getPoints(28);
      this.trailGfx.lineStyle(4, isCrashed ? 0xef4444 : (isErupt ? 0xfbbf24 : 0x22d3ee), 1);
      this.trailGfx.strokePoints(pts);
    }

    this.subContainer.setVisible(!isCrashed);
    this.subContainer.setPosition(subX, subY);

    if (this.invulnTimer > 0) {
      this.invulnTimer -= dtSec;
      this.subContainer.setAlpha(Math.sin(tSec * 30) > 0 ? 1 : 0.35);
    } else {
      this.subContainer.setAlpha(1);
    }

    const pitch = -Math.atan2(Math.max(1, startY - subY), Math.max(1, subX - startX)) * 0.52;
    this.subContainer.setRotation(pitch + (isRunning ? Math.sin(tSec * 8) * 0.04 : 0));

    if (this.subProp) {
      this.subProp.scaleY = isRunning ? (0.35 + Math.abs(Math.sin(tSec * 36)) * 0.75) : 0.4;
    }
    if (this.subBeam) {
      this.subBeam.setAlpha(isRunning ? (0.65 + Math.sin(tSec * 6) * 0.25) : 0.15);
    }

    // 生成与更新水雷 / 深海宝藏
    if (isRunning) {
      this.spawnTimer -= dtSec;
      if (this.spawnTimer <= 0) {
        this.spawnHazardOrTreasure();
        this.spawnTimer = 0.75 + Math.random() * 0.55;
      }
    }

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const ent = this.entities[i];
      ent.x += ent.vx * dtSec;
      ent.y += Math.sin(tSec * 3 + i) * 14 * dtSec;
      ent.container.setPosition(ent.x, ent.y);

      if (ent.kind === "mine") {
        ent.container.rotation += 1.4 * dtSec;
        if (ent.core) ent.core.setAlpha(0.45 + Math.abs(Math.sin(tSec * 9)) * 0.55);
      }

      // 与潜艇碰撞检测
      if (isRunning && !isCrashed) {
        const dist = Phaser.Math.Distance.Between(subX, subY, ent.x, ent.y);
        if (dist <= ent.radius + 13) {
          if (ent.kind === "mine") {
            if (this.invulnTimer <= 0) {
              this.invulnTimer = 1.1;
              this.sparkEmitter.setParticleTint(0xef4444);
              this.sparkEmitter.explode(18, ent.x, ent.y);
              this.cameras.main.shake(180, 0.007);
              playTone("mine");
              haptic("notify", "error");

              if (roundTreasureBonus > 0) {
                const lost = Number(Math.min(roundTreasureBonus, 0.2).toFixed(2));
                roundTreasureBonus = Number(Math.max(0, roundTreasureBonus - lost).toFixed(2));
                this.showFloatingText(subX, subY - 18, `💣 -${lost.toFixed(2)}x`, "#F87171");
              } else {
                this.showFloatingText(subX, subY - 18, "💣 MINE HIT!", "#F87171");
              }
            }
          } else {
            // 拾取宝箱或珍珠
            roundTreasureBonus = Number(Math.min(1.5, roundTreasureBonus + ent.value).toFixed(2));
            this.sparkEmitter.setParticleTint(ent.kind === "chest" ? 0xfbbf24 : 0x22d3ee);
            this.sparkEmitter.explode(14, ent.x, ent.y);
            playTone("chest");
            haptic("impact", "light");
            const icon = ent.kind === "chest" ? "💎" : "🫧";
            this.showFloatingText(subX, subY - 18, `${icon} +${ent.value.toFixed(2)}x`, "#FDE047");
          }
          ent.container.destroy();
          this.entities.splice(i, 1);
          continue;
        }
      }

      if (ent.x < -30 || !isRunning) {
        ent.container.destroy();
        this.entities.splice(i, 1);
      }
    }

    this.bubbleEmitter.setFrequency(isRunning ? 75 : 180);
    this.bubbleEmitter.setParticleTint(isErupt ? 0xfbbf24 : 0x67e8f9);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "phaserGame",
  width: GAME_W,
  height: GAME_H,
  backgroundColor: "#08131F",
  scene: AbyssalScene
});

/* ================= 游戏状态与接口交互 ================= */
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
        roundTreasureBonus = 0;
        if (phaserSceneRef) phaserSceneRef.clearEntities();
      }

      if (phaserSceneRef && curRoundId === prevRoundId && prevStatus === "running" && curStatus === "crashed") {
        phaserSceneRef.triggerCrashFx(state.round.crash_point || 1);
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
  const baseMult = getClientMultiplier();
  const effectiveMult = Number((baseMult + roundTreasureBonus).toFixed(2));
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
    el("multDisplay").textContent = roundTreasureBonus > 0
      ? `${effectiveMult.toFixed(2)}x`
      : `${baseMult.toFixed(2)}x`;
    if (activeBet) {
      el("subHudDisplay").textContent = d.activePosition(activeBet.bet_amount, baseMult, roundTreasureBonus);
      const est = (Number(activeBet.bet_amount) * effectiveMult).toFixed(2);
      btn.disabled = false;
      btn.classList.add("cashout");
      btn.textContent = d.cashoutBtn(effectiveMult, est);
    } else {
      btn.disabled = true;
      btn.textContent = d.waitingBtn;
    }
  } else {
    el("phaseDisplay").textContent = d.crashedPhase(baseMult);
    el("multDisplay").className = "mult-text crashed";
    el("multDisplay").textContent = `${baseMult.toFixed(2)}x`;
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
        body: JSON.stringify({ betId: activeBet.bet_id, treasureBonus: roundTreasureBonus })
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(data.error || "Cashout failed");
        haptic("notify", "error");
      } else {
        playTone("cashout");
        haptic("notify", "success");
        setToast(t().cashedOut(data.cashout_multiplier, data.payout));
        if (phaserSceneRef) {
          phaserSceneRef.triggerCashoutFx(data.payout);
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
        if (phaserSceneRef) {
          phaserSceneRef.triggerSiphonBeam();
          phaserSceneRef.showFloatingText(GAME_W * 0.55, GAME_H - 36, `💧 +${(amount * 0.05).toFixed(1)} WELL`, "#F59E0B");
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
    ? "🌊 来 PinHunt 深海潜艇逃顶，躲水雷捞宝箱，一起灌满热泉井瓜分超级奖池！"
    : "🌊 Join PinHunt Abyssal Sub! Dodge sea mines, grab chests & split the Siphon Well!";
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
fetchState();
setInterval(fetchState, 1200);
setInterval(updateActionButton, 80);
