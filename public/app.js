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
    hubBtn: "🕹️ 大厅",
    invite: "邀请 +1000",
    checkin: "签到 +500",
    balance: "可用筹码",
    shield: "护盾 / 好友",
    hubTitle: "侦探推理 · 高阶逻辑 · 深海博弈",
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
    paySuccess: "Stars 支付成功，道具已到账！",
    puzzleWin: (lvl, reward) => `🎉 第 ${lvl} 关通关！获得 +${reward} 筹码，自动进入下一关！`,
    puzzleOutOfMoves: "步数用尽，已自动重置本关！"
  },
  en: {
    hubBtn: "🕹️ Hub",
    invite: "Invite +1000",
    checkin: "Check-in",
    balance: "Balance",
    shield: "Shields / Refs",
    hubTitle: "Detective · Math & Logic · Abyssal Crash",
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
    paySuccess: "Stars payment succeeded! Item delivered.",
    puzzleWin: (lvl, reward) => `🎉 Level ${lvl} cleared! +${reward} PTS earned, next level loaded!`,
    puzzleOutOfMoves: "Out of moves — level reset!"
  }
};

let lang = "zh";
let currentView = "hub";
let soundEnabled = true;
let audioCtx = null;
let clockOffsetMs = 0;
let state = null;
let lastRoundStatus = null;
let lastRoundId = null;
let reachedMilestones = new Set();
let phaserGameInstance = null;
let phaserSceneRef = null;
let phaserDetInstance = null;
let phaserDetScene = null;
let phaserCipherInstance = null;
let phaserCipherScene = null;
let roundTreasureBonus = 0;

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

    if (type === "bet" || type === "tap") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (type === "cashout" || type === "win") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.07);
      osc.frequency.setValueAtTime(1174, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (type === "chest") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(1380, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (type === "mine" || type === "crash") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.3);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now);
      osc.stop(now + 0.32);
    } else if (type === "milestone") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(1240, now + 0.08);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.09);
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
  el("globalToast").textContent = msg || "";
}

function switchView(viewName) {
  currentView = viewName;
  el("viewHub").classList.toggle("hidden", viewName !== "hub");
  el("viewDetective").classList.toggle("hidden", viewName !== "detective_case");
  el("viewLogicLab").classList.toggle("hidden", viewName !== "logic_lab");
  el("viewPinhunt").classList.toggle("hidden", viewName !== "pinhunt");
  el("viewLightsOut").classList.toggle("hidden", viewName !== "lights_out");
  el("viewPipeBridge").classList.toggle("hidden", viewName !== "pipe_bridge");

  if (viewName === "detective_case") {
    mountDetectiveStage();
    renderDetectiveCase(detCaseIdx);
  }
  if (viewName === "logic_lab") {
    switchLabTab(currentLabTab);
  }
  if (viewName === "pinhunt" && !phaserGameInstance) {
    mountPhaserGame();
  }
  if (viewName === "lights_out") {
    initLightsOutLevel(loLevel);
  }
  if (viewName === "pipe_bridge") {
    initPipeBridgeLevel(pbLevel);
  }
  playTone("tap");
  haptic("impact", "light");
}

function applyStaticLang() {
  const d = t();
  el("hubTabBtn").textContent = d.hubBtn;
  el("inviteBtn").textContent = d.invite;
  el("checkinBtn").textContent = d.checkin;
  el("soundBtn").textContent = soundEnabled ? "🔊" : "🔇";
  el("langBtn").textContent = lang === "zh" ? "EN" : "中文";
  el("lblBalance").textContent = d.balance;
  el("lblShield").textContent = d.shield;
  el("lblHubTitle").textContent = d.hubTitle;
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

/* ================= Phaser 侦探雷达舞台 ================= */
class DetectiveRadarScene extends Phaser.Scene {
  constructor() {
    super("DetectiveRadarScene");
    this.activeSlot = 0;
  }

  create() {
    phaserDetScene = this;
    this.gfx = this.add.graphics();
    const pGfx = this.make.graphics({ x: 0, y: 0, add: false });
    pGfx.fillStyle(0xfbbf24, 1);
    pGfx.fillCircle(4, 4, 4);
    pGfx.generateTexture("detSpark", 8, 8);
    pGfx.destroy();

    this.sparks = this.add.particles(0, 0, "detSpark", {
      emitting: false,
      speed: { min: 30, max: 140 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.85, end: 0 },
      lifespan: 480
    });

    this.slots = [];
    for (let i = 0; i < 4; i++) {
      const x = 72 + i * 105;
      const y = 66;
      const ring = this.add.circle(x, y, 22, 0x1e293b);
      ring.setStrokeStyle(2, 0x38bdf8, 0.7);
      const label = this.add.text(x, y, `#${i + 1}`, {
        fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: "13px",
        fontStyle: "bold",
        color: "#E2E8F0"
      }).setOrigin(0.5);
      this.slots.push({ ring, label, x, y });
    }
  }

  highlightSuspect(idx) {
    this.activeSlot = idx;
    this.sparks.explode(10, 72 + idx * 105, 66);
  }

  triggerSolveFx(ok) {
    const slot = this.slots[this.activeSlot] || this.slots[0];
    this.sparks.setParticleTint(ok ? 0x34d399 : 0xef4444);
    this.sparks.explode(ok ? 28 : 18, slot.x, slot.y);
    if (!ok) this.cameras.main.shake(180, 0.007);
  }

  update() {
    const tSec = this.time.now / 1000;
    this.gfx.clear();
    this.gfx.fillStyle(0x0b111e, 1);
    this.gfx.fillRect(0, 0, 460, 132);

    // 雷达扫掠光束
    const sweepX = ((tSec * 150) % 480) - 10;
    this.gfx.fillStyle(0x22d3ee, 0.08);
    this.gfx.fillRect(sweepX, 0, 28, 132);

    this.slots.forEach((s, idx) => {
      const isSelected = idx === this.activeSlot;
      const pulse = isSelected ? 1 + Math.sin(tSec * 7) * 0.08 : 1;
      s.ring.setScale(pulse);
      s.ring.setStrokeStyle(isSelected ? 3 : 1.5, isSelected ? 0xfbbf24 : 0x38bdf8, isSelected ? 1 : 0.45);
      s.ring.setFillStyle(isSelected ? 0x292211 : 0x162033, 1);
    });
  }
}

function mountDetectiveStage() {
  if (phaserDetInstance) return;
  phaserDetInstance = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "phaserDetective",
    width: 460,
    height: 132,
    backgroundColor: "#0B111E",
    scene: DetectiveRadarScene
  });
}

/* ================= Phaser 密码锁盘舞台 ================= */
class CipherWheelScene extends Phaser.Scene {
  constructor() {
    super("CipherWheelScene");
    this.spinBoost = 0;
  }

  create() {
    phaserCipherScene = this;
    this.gfx = this.add.graphics();
    const pGfx = this.make.graphics({ x: 0, y: 0, add: false });
    pGfx.fillStyle(0x34d399, 1);
    pGfx.fillCircle(4, 4, 4);
    pGfx.generateTexture("cSpark", 8, 8);
    pGfx.destroy();

    this.sparks = this.add.particles(0, 0, "cSpark", {
      emitting: false,
      speed: { min: 35, max: 150 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.9, end: 0 },
      lifespan: 500
    });

    this.wheels = [];
    for (let i = 0; i < 4; i++) {
      const x = 95 + i * 90;
      const y = 66;
      const dial = this.add.circle(x, y, 24, 0x151e30);
      dial.setStrokeStyle(2.5, 0x22d3ee, 0.8);
      const glyph = this.add.text(x, y, "?", {
        fontFamily: "-apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: "20px"
      }).setOrigin(0.5);
      this.wheels.push({ dial, glyph, x, y });
    }
  }

  syncWheels(slotsArr, symList) {
    this.spinBoost = 1;
    this.wheels.forEach((w, idx) => {
      const symIdx = slotsArr[idx];
      w.glyph.setText(symIdx !== undefined ? symList[symIdx] : "?");
      this.sparks.explode(8, w.x, w.y);
    });
  }

  triggerVerifyFx(solved) {
    this.spinBoost = 1.6;
    this.sparks.setParticleTint(solved ? 0x34d399 : 0xfbbf24);
    for (const w of this.wheels) {
      this.sparks.explode(solved ? 16 : 9, w.x, w.y);
    }
  }

  update(_t, delta) {
    const dt = delta / 1000;
    const tSec = this.time.now / 1000;
    if (this.spinBoost > 0) this.spinBoost = Math.max(0, this.spinBoost - dt * 2.2);

    this.gfx.clear();
    this.gfx.fillStyle(0x0b101b, 1);
    this.gfx.fillRect(0, 0, 460, 132);

    this.wheels.forEach((w, idx) => {
      const rot = tSec * (0.6 + this.spinBoost * 6) * (idx % 2 === 0 ? 1 : -1);
      w.gfxAngle = rot;
      this.gfx.lineStyle(2, 0x38bdf8, 0.35);
      this.gfx.beginPath();
      this.gfx.arc(w.x, w.y, 29, rot, rot + Math.PI * 0.75);
      this.gfx.strokePath();
    });
  }
}

function mountCipherStage() {
  if (phaserCipherInstance) return;
  phaserCipherInstance = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "phaserCipher",
    width: 460,
    height: 132,
    backgroundColor: "#0B101B",
    scene: CipherWheelScene
  });
}

/* ================= 板块 B：侦探档案 · 现场推理 ================= */
const DETECTIVE_CASES = [
  {
    id: 1,
    title: "档案 #01 · 深海科研站核心密钥失窃案",
    brief: "22:30 科研站主控室断电 4 分钟，存储在钛合金保险柜中的冷核密钥失窃。现场未发现强行破门痕迹，门禁仅在断电前 2 分钟被内部工卡刷开过一次。",
    clues: [
      "【门禁日志】22:28 主控室门禁被刷开，系统记录当时刷卡人佩戴了抗静电手套，但门口测到海水盐分骤升。",
      "【监控盲区】22:15~22:35 东侧潜水减压舱封闭，仅有刚结束海底维修的潜水员能从减压舱直通主控室走廊。",
      "【现场物证】保险柜密码盘 UV 荧光扫描显示，按键留有微弱深海荧光藻粉末（仅存在于热泉采样区）。"
    ],
    statements: [
      { who: "陈博士", suspectIdx: 0, text: "22:00 起我一直在 3 楼数据分析室整理热泉样本，22:30 停电时我的电脑还蓝屏了。" },
      { who: "林工", suspectIdx: 1, text: "我 21:50 就从热泉区返航进减压舱了，22:20 出来后直接回宿舍睡觉，没去过主控室。" },
      { who: "周秘书", suspectIdx: 2, text: "22:25 我端咖啡路过主控室门口，看见陈博士正往 3 楼楼梯跑，当时他手里没拿东西。" },
      { who: "赵警卫", suspectIdx: 3, text: "22:20 我在 1 楼宿舍区查房时，林工的房门反锁着，敲门没人应，直到 22:33 停电恢复后他才气喘吁吁回来。" }
    ],
    suspects: ["陈博士", "林工", "周秘书", "赵警卫"],
    times: ["22:15 减压舱开启", "22:28 门禁刷卡瞬间", "22:32 停电恢复前", "22:40 巡逻交接班"],
    evidences: ["3楼电脑蓝屏日志", "海水盐分与荧光藻", "后勤咖啡杯指纹", "宿舍反锁门栓"],
    ans: { suspect: 1, time: 1, evidence: 1 }
  },
  {
    id: 2,
    title: "档案 #02 · 午夜伯爵古堡红酒毒杀谜局",
    brief: "23:10 富商维克多在书房饮下陈年红酒后中毒身亡。法医确认毒药为遇热迅速挥发、仅在冰镇液体中生效的“寒霜碱”，且从入口到发作固定需要 15 分钟。",
    clues: [
      "【尸检与酒杯】维克多 23:10 毒发；书房壁炉 22:30 起烧着旺火，室温 28℃，未加冰红酒 5 分钟内升温使毒素失效。",
      "【冰桶记录】22:50 管家刚从酒窖取出一桶黑冰块送入书房，此后直到 23:10 只有数人进出。",
      "【通讯账单】22:45 书房座机拨出一通 1 分钟加密外线，通话结束后听筒被倒扣在底座上。"
    ],
    statements: [
      { who: "艾琳", suspectIdx: 0, text: "22:48 我进书房让维克多签遗嘱补充协议，他当时只喝了一口加冰红酒，22:52 我离开时他很好。" },
      { who: "马库斯", suspectIdx: 1, text: "22:55 我去找他核对账目，他正在接电话没理我，桌上酒杯是空的，我待了 2 分钟就走了。" },
      { who: "管家老亨利", suspectIdx: 2, text: "22:50 我送完冰块顺便帮老爷倒满一杯加冰红酒，23:02 我再次路过门缝时，看见老爷刚举杯喝光。" },
      { who: "索菲亚", suspectIdx: 3, text: "23:05 我端着热红茶敲门，老爷说胃不舒服让我把茶放门口，我根本没进过书房。" }
    ],
    suspects: ["艾琳", "马库斯", "管家老亨利", "索菲亚"],
    times: ["22:48 签署遗嘱时", "22:50 送冰倒酒时", "22:55 核对账目时", "23:05 送热红茶时"],
    evidences: ["壁炉高温与寒霜碱特性", "22:45 座机通话记录", "门口的热红茶杯", "遗嘱补充协议"],
    ans: { suspect: 2, time: 1, evidence: 0 }
  },
  {
    id: 3,
    title: "档案 #03 · 跨国拍卖行名画调包事件",
    brief: "01:00 闭馆巡检发现《星夜手稿》被替换成高仿赝品。展柜玻璃完好，但展柜底部重量感应器在 00:42 出现过 0.8 秒归零波动。",
    clues: [
      "【重量传感器】真迹画框 4.20 kg，赝品 4.18 kg；00:42 传感器归零后恢复为 4.18 kg，调包即发生在 00:42。",
      "【消防通道】00:40 展厅西侧消防门报警器被磁铁短路，但磁铁上残留一根蓝色羊绒纤维。",
      "【电梯刷卡】00:35~00:50 之间，只有保安队长和修复师的卡刷开过通往展厅的专用电梯。"
    ],
    statements: [
      { who: "陆修复师", suspectIdx: 0, text: "00:36 我坐电梯去展厅取放大镜，00:39 就坐同一部电梯下楼了，我穿白色防尘实验服。" },
      { who: "王队长", suspectIdx: 1, text: "00:41 我坐电梯上来巡逻，看到西侧消防门虚掩着，检查后 00:46 离开。" },
      { who: "苏小姐", suspectIdx: 2, text: "我 00:10 就下班回家了，不过布展时我确实穿了一件蓝色羊绒大衣，00:20 挂在 1 楼衣帽间。" },
      { who: "小李", suspectIdx: 3, text: "00:40 监控画面突然雪花屏 3 分钟，重启后已经 00:44 了。" }
    ],
    suspects: ["陆修复师", "王队长", "苏小姐", "小李"],
    times: ["00:20 衣帽间挂大衣", "00:36 取放大镜时", "00:42 传感器归零瞬间", "00:44 监控重启后"],
    evidences: ["白色防尘实验服", "4.18kg 重量差与00:42电梯记录", "1楼蓝色羊绒大衣", "监控室重启日志"],
    ans: { suspect: 1, time: 2, evidence: 1 }
  },
  {
    id: 4,
    title: "档案 #04 · 极地科考船无线电静默之谜",
    brief: "03:20 破冰船“极光号”主发报机被人拆走核心晶振，求救信号中断。03:00 暴风雪封锁甲板，全船仅剩内部通道可通行。",
    clues: [
      "【发报机拆解】晶振是用专业六角微雕起子无损卸下的，普通船员工具箱里没有这种工具。",
      "【走廊地毯】03:15 发报室门口地毯上印有半枚沾着机油的 42 码防滑靴印。",
      "【能耗峰值】03:12 船尾轮机舱辅助熔炉短时启动，将一块金属零件彻底熔毁。"
    ],
    statements: [
      { who: "老周", suspectIdx: 0, text: "我穿 44 码大号工装靴，03:00 以后一直在轮机舱值班，03:12 启动熔炉是为了防冻。" },
      { who: "孙报务员", suspectIdx: 1, text: "03:05 我去餐厅泡面，03:20 回来发报机就坏了；我穿 42 码鞋，但精密起子锁在抽屉里。" },
      { who: "韩工程师", suspectIdx: 2, text: "我自带精密工具箱修气象仪，但我穿 40 码鞋，03:10 去轮机舱借电焊机，看见老周往熔炉扔东西。" },
      { who: "大副", suspectIdx: 3, text: "03:00~03:30 我都在驾驶台掌舵，鞋码登记表最清楚：孙报务员 42 码，老周 44 码。" }
    ],
    suspects: ["老周", "孙报务员", "韩工程师", "大副"],
    times: ["03:05 离开去泡面", "03:12 熔炉启动前夕", "03:20 发现故障时", "03:30 交接班时"],
    evidences: ["42码机油靴印与熔炉销毁记录", "44码大号工装靴", "气象仪维修单", "驾驶台航行日志"],
    ans: { suspect: 1, time: 1, evidence: 0 }
  }
];

let detCaseIdx = 0;
let detPicked = { suspect: 0, time: 0, evidence: 0 };
let detCheckedClues = new Set();
let detActiveSpeaker = 0;

function renderDetectiveCase(idx) {
  detCaseIdx = (idx + DETECTIVE_CASES.length) % DETECTIVE_CASES.length;
  detPicked = { suspect: 0, time: 0, evidence: 0 };
  detCheckedClues = new Set();
  detActiveSpeaker = 0;

  const c = DETECTIVE_CASES[detCaseIdx];
  el("detCaseTitle").textContent = c.title;
  el("detIndexBadge").textContent = `${detCaseIdx + 1} / ${DETECTIVE_CASES.length}`;
  el("detBrief").textContent = c.brief;
  el("detMsg").textContent = "";

  renderDetectiveClues();
  renderDetectiveStatements();
  renderDetectiveChoices();
  if (phaserDetScene) phaserDetScene.highlightSuspect(detPicked.suspect);
}

function renderDetectiveClues() {
  const c = DETECTIVE_CASES[detCaseIdx];
  el("detCluesList").innerHTML = c.clues.map((item, i) => (
    `<div class="clue-card ${detCheckedClues.has(i) ? "checked" : ""}" data-clue-idx="${i}">${detCheckedClues.has(i) ? "✅ " : "🔍 "}${item}</div>`
  )).join("");

  el("detCluesList").querySelectorAll("[data-clue-idx]").forEach((node) => {
    node.addEventListener("click", () => {
      const i = Number(node.getAttribute("data-clue-idx"));
      if (detCheckedClues.has(i)) detCheckedClues.delete(i);
      else detCheckedClues.add(i);
      playTone("tap");
      haptic("impact", "light");
      renderDetectiveClues();
    });
  });
}

function renderDetectiveStatements() {
  const c = DETECTIVE_CASES[detCaseIdx];
  el("detStatementsList").innerHTML = c.statements.map((st, idx) => (
    `<div class="statement-item ${detActiveSpeaker === idx ? "active-speaker" : ""}" data-st-idx="${idx}"><b>${st.who}：</b>${st.text}</div>`
  )).join("");

  el("detStatementsList").querySelectorAll("[data-st-idx]").forEach((node) => {
    node.addEventListener("click", () => {
      const idx = Number(node.getAttribute("data-st-idx"));
      detActiveSpeaker = idx;
      const spIdx = c.statements[idx]?.suspectIdx ?? 0;
      detPicked.suspect = spIdx;
      playTone("tap");
      haptic("impact", "light");
      renderDetectiveStatements();
      renderDetectiveChoices();
      if (phaserDetScene) phaserDetScene.highlightSuspect(spIdx);
      el("detStageHud").textContent = `已聚焦嫌疑人：${c.suspects[spIdx]}`;
    });
  });
}

function renderDetectiveChoices() {
  const c = DETECTIVE_CASES[detCaseIdx];
  const buildGroup = (containerId, arr, key) => {
    el(containerId).innerHTML = arr.map((label, i) => (
      `<button class="choice-card ${detPicked[key] === i ? "picked" : ""}" data-pick-key="${key}" data-pick-val="${i}">${label}</button>`
    )).join("");

    el(containerId).querySelectorAll("[data-pick-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.getAttribute("data-pick-key");
        const v = Number(btn.getAttribute("data-pick-val"));
        detPicked[k] = v;
        playTone("tap");
        haptic("impact", "light");
        renderDetectiveChoices();
        if (k === "suspect" && phaserDetScene) {
          phaserDetScene.highlightSuspect(v);
          el("detStageHud").textContent = `已锁定嫌疑人：${c.suspects[v]}`;
        }
      });
    });
  };

  buildGroup("detSuspectCards", c.suspects, "suspect");
  buildGroup("detTimeCards", c.times, "time");
  buildGroup("detEvidenceCards", c.evidences, "evidence");
}

el("detPrevBtn").addEventListener("click", () => renderDetectiveCase(detCaseIdx - 1));
el("detNextBtn").addEventListener("click", () => renderDetectiveCase(detCaseIdx + 1));

el("detSubmitBtn").addEventListener("click", async () => {
  const c = DETECTIVE_CASES[detCaseIdx];
  const ok = detPicked.suspect === c.ans.suspect && detPicked.time === c.ans.time && detPicked.evidence === c.ans.evidence;

  if (ok) {
    playTone("win");
    haptic("notify", "success");
    if (phaserDetScene) phaserDetScene.triggerSolveFx(true);
    const res = await claimPuzzleReward("detective_case", c.id, 1);
    const reward = res?.reward || 200;
    el("detMsg").textContent = `🎉 推理完全正确！成功结案并获得 +${reward} 筹码！`;
    el("detStageHud").textContent = "案件已侦破 · 档案归档";
    setTimeout(() => renderDetectiveCase(detCaseIdx + 1), 1200);
  } else {
    playTone("mine");
    haptic("notify", "error");
    if (phaserDetScene) phaserDetScene.triggerSolveFx(false);
    const hits = Number(detPicked.suspect === c.ans.suspect) + Number(detPicked.time === c.ans.time) + Number(detPicked.evidence === c.ans.evidence);
    el("detMsg").textContent = `❌ 证据链存在漏洞（三项中仅命中 ${hits} 项），点击线索/口供重新交叉验证！`;
    el("detStageHud").textContent = `推演偏差（命中 ${hits}/3）`;
  }
});

/* ================= 板块 C：密码与高阶逻辑实验室 ================= */
let currentLabTab = "mastermind";

function switchLabTab(tab) {
  currentLabTab = tab;
  document.querySelectorAll("[data-lab-tab]").forEach((b) => {
    b.classList.toggle("active", b.getAttribute("data-lab-tab") === tab);
  });
  el("labMastermind").classList.toggle("hidden", tab !== "mastermind");
  el("labHashi").classList.toggle("hidden", tab !== "hashi");
  el("labKenken").classList.toggle("hidden", tab !== "kenken");

  if (tab === "mastermind") {
    mountCipherStage();
    initMastermind(mmLevel);
  }
  if (tab === "hashi") initHashiLevel(haLevel);
  if (tab === "kenken") initKenkenLevel(kkLevel);
}

document.querySelectorAll("[data-lab-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    playTone("tap");
    switchLabTab(btn.getAttribute("data-lab-tab"));
  });
});

/* --- C1: Mastermind 密码破译 --- */
const MM_SYMBOLS = ["🔴", "🔵", "🟢", "🟡", "🟣", "🟠"];
let mmLevel = 1;
let mmSecret = [];
let mmCurrent = [];
let mmRows = [];

function seededRand(seed) {
  let x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

function initMastermind(lvl) {
  mmLevel = Math.max(1, lvl);
  mmSecret = Array.from({ length: 4 }, (_, i) => Math.floor(seededRand(mmLevel * 31 + i * 17) * MM_SYMBOLS.length));
  mmCurrent = [];
  mmRows = [];
  el("mmMsg").textContent = "";
  el("mmStageHud").textContent = "密码锁轮盘待机 · 装填 4 枚符文后验证";
  renderMastermind();
}

function evaluateMastermind(secret, guess) {
  let exact = 0;
  const sCounts = Array(MM_SYMBOLS.length).fill(0);
  const gCounts = Array(MM_SYMBOLS.length).fill(0);
  for (let i = 0; i < 4; i++) {
    if (secret[i] === guess[i]) {
      exact++;
    } else {
      sCounts[secret[i]]++;
      gCounts[guess[i]]++;
    }
  }
  let partial = 0;
  for (let c = 0; c < MM_SYMBOLS.length; c++) {
    partial += Math.min(sCounts[c], gCounts[c]);
  }
  return { exact, partial };
}

function renderMastermind() {
  el("mmLevelTxt").textContent = `第 ${mmLevel} 关 (${mmRows.length}/7 次)`;
  el("mmHistory").innerHTML = mmRows.map((row, idx) => (
    `<div class="mm-row"><span>#${idx + 1} ${row.guess.map((g) => MM_SYMBOLS[g]).join(" ")}</span><span>🟢×${row.exact} &nbsp;🟡×${row.partial}</span></div>`
  )).join("");

  el("mmSlots").innerHTML = [0, 1, 2, 3].map((idx) => (
    `<div class="mm-slot">${mmCurrent[idx] !== undefined ? MM_SYMBOLS[mmCurrent[idx]] : "?"}</div>`
  )).join("");

  el("mmPalette").innerHTML = MM_SYMBOLS.map((sym, idx) => (
    `<button class="mm-key" data-mm-sym="${idx}">${sym}</button>`
  )).join("");

  if (phaserCipherScene) {
    phaserCipherScene.syncWheels(mmCurrent, MM_SYMBOLS);
  }

  document.querySelectorAll("[data-mm-sym]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (mmCurrent.length < 4) {
        mmCurrent.push(Number(btn.getAttribute("data-mm-sym")));
        playTone("tap");
        renderMastermind();
      }
    });
  });
}

el("mmHintBtn").addEventListener("click", async () => {
  if (!state || !state.user || Number(state.user.balance) < 50) {
    setToast("筹码不足 50，无法购买密码提示");
    return;
  }
  const idx = mmCurrent.length < 4 ? mmCurrent.length : 0;
  const targetSym = mmSecret[idx];
  mmCurrent[idx] = targetSym;
  playTone("chest");
  setToast(`💡 已揭示第 ${idx + 1} 位符文：${MM_SYMBOLS[targetSym]}`);
  renderMastermind();
});

el("mmClearBtn").addEventListener("click", () => {
  mmCurrent = [];
  renderMastermind();
});

el("mmResetBtn").addEventListener("click", () => initMastermind(mmLevel));

el("mmCheckBtn").addEventListener("click", async () => {
  if (mmCurrent.length < 4) return;
  const res = evaluateMastermind(mmSecret, mmCurrent);
  mmRows.push({ guess: [...mmCurrent], ...res });
  mmCurrent = [];
  renderMastermind();

  if (res.exact === 4) {
    playTone("win");
    haptic("notify", "success");
    if (phaserCipherScene) phaserCipherScene.triggerVerifyFx(true);
    el("mmStageHud").textContent = "🔓 密码锁已破解！";
    const claim = await claimPuzzleReward("mastermind", mmLevel, mmRows.length);
    el("mmMsg").textContent = t().puzzleWin(mmLevel, claim?.reward || 150);
    setTimeout(() => initMastermind(mmLevel + 1), 1000);
  } else if (mmRows.length >= 7) {
    playTone("mine");
    if (phaserCipherScene) phaserCipherScene.triggerVerifyFx(false);
    el("mmMsg").textContent = `密码破译失败（正解：${mmSecret.map((i) => MM_SYMBOLS[i]).join("")}），已重置！`;
    setTimeout(() => initMastermind(mmLevel), 1200);
  } else {
    playTone("tap");
    if (phaserCipherScene) phaserCipherScene.triggerVerifyFx(false);
    el("mmStageHud").textContent = `第 ${mmRows.length} 次验证：🟢×${res.exact} · 🟡×${res.partial}`;
  }
});

/* --- C2: Hashi 桥梁网络拓扑 --- */
const HASHI_LEVELS = [
  {
    nodes: [
      { id: 0, r: 0, c: 0, req: 2 },
      { id: 1, r: 0, c: 2, req: 4 },
      { id: 2, r: 0, c: 4, req: 2 },
      { id: 3, r: 2, c: 0, req: 3 },
      { id: 4, r: 2, c: 2, req: 4 },
      { id: 5, r: 2, c: 4, req: 3 },
      { id: 6, r: 4, c: 2, req: 2 }
    ]
  },
  {
    nodes: [
      { id: 0, r: 0, c: 1, req: 3 },
      { id: 1, r: 0, c: 3, req: 2 },
      { id: 2, r: 2, c: 1, req: 4 },
      { id: 3, r: 2, c: 3, req: 4 },
      { id: 4, r: 4, c: 1, req: 2 },
      { id: 5, r: 4, c: 3, req: 3 }
    ]
  },
  {
    nodes: [
      { id: 0, r: 0, c: 0, req: 3 },
      { id: 1, r: 0, c: 3, req: 3 },
      { id: 2, r: 1, c: 2, req: 2 },
      { id: 3, r: 3, c: 0, req: 3 },
      { id: 4, r: 3, c: 2, req: 3 },
      { id: 5, r: 3, c: 3, req: 2 }
    ]
  }
];

let haLevel = 1;
let haSelected = null;
let haBridges = {};
let haMoves = 0;

function getHashiData() {
  return HASHI_LEVELS[(haLevel - 1) % HASHI_LEVELS.length];
}

function initHashiLevel(lvl) {
  haLevel = Math.max(1, lvl);
  haSelected = null;
  haBridges = {};
  haMoves = 0;
  el("haMsg").textContent = "";
  renderHashi();
}

function canConnectHashi(n1, n2, nodes) {
  if (n1.id === n2.id) return false;
  if (n1.r !== n2.r && n1.c !== n2.c) return false;
  for (const other of nodes) {
    if (other.id === n1.id || other.id === n2.id) continue;
    if (n1.r === n2.r && other.r === n1.r) {
      if (other.c > Math.min(n1.c, n2.c) && other.c < Math.max(n1.c, n2.c)) return false;
    }
    if (n1.c === n2.c && other.c === n1.c) {
      if (other.r > Math.min(n1.r, n2.r) && other.r < Math.max(n1.r, n2.r)) return false;
    }
  }
  return true;
}

function nodeCoord(rc) {
  return 34 + rc * 58;
}

function renderHashi() {
  const { nodes } = getHashiData();
  el("haLevelTxt").textContent = `第 ${haLevel} 关`;

  const deg = {};
  nodes.forEach((n) => (deg[n.id] = 0));
  let svgLines = "";

  for (const [key, cnt] of Object.entries(haBridges)) {
    if (!cnt) continue;
    const [aId, bId] = key.split("-").map(Number);
    deg[aId] += cnt;
    deg[bId] += cnt;
    const a = nodes[aId];
    const b = nodes[bId];
    const x1 = nodeCoord(a.c);
    const y1 = nodeCoord(a.r);
    const x2 = nodeCoord(b.c);
    const y2 = nodeCoord(b.r);

    if (cnt === 1) {
      svgLines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#22D3EE" stroke-width="4" />`;
    } else {
      const dx = a.r === b.r ? 0 : 4;
      const dy = a.r === b.r ? 4 : 0;
      svgLines += `<line x1="${x1 - dx}" y1="${y1 - dy}" x2="${x2 - dx}" y2="${y2 - dy}" stroke="#34D399" stroke-width="3" />`;
      svgLines += `<line x1="${x1 + dx}" y1="${y1 + dy}" x2="${x2 + dx}" y2="${y2 + dy}" stroke="#34D399" stroke-width="3" />`;
    }
  }

  el("haSvg").innerHTML = svgLines;
  el("haNodes").innerHTML = nodes.map((n) => {
    const leftPct = (nodeCoord(n.c) / 300) * 100;
    const topPct = (nodeCoord(n.r) / 300) * 100;
    const cls = [
      "ha-node",
      haSelected === n.id ? "selected" : "",
      deg[n.id] === n.req ? "done" : ""
    ].filter(Boolean).join(" ");
    return `<button class="${cls}" data-ha-id="${n.id}" style="left:${leftPct}%;top:${topPct}%">${n.req}</button>`;
  }).join("");

  document.querySelectorAll("[data-ha-id]").forEach((btn) => {
    btn.addEventListener("click", () => handleHashiClick(Number(btn.getAttribute("data-ha-id"))));
  });
}

async function handleHashiClick(id) {
  const { nodes } = getHashiData();
  if (haSelected === null) {
    haSelected = id;
    playTone("tap");
    renderHashi();
    return;
  }
  if (haSelected === id) {
    haSelected = null;
    renderHashi();
    return;
  }

  const n1 = nodes[haSelected];
  const n2 = nodes[id];
  if (canConnectHashi(n1, n2, nodes)) {
    const key = `${Math.min(n1.id, n2.id)}-${Math.max(n1.id, n2.id)}`;
    haBridges[key] = ((haBridges[key] || 0) + 1) % 3;
    haMoves += 1;
    playTone("tap");
  }
  haSelected = null;
  renderHashi();
  await checkHashiWin();
}

async function checkHashiWin() {
  const { nodes } = getHashiData();
  const deg = {};
  const adj = {};
  nodes.forEach((n) => {
    deg[n.id] = 0;
    adj[n.id] = [];
  });

  for (const [key, cnt] of Object.entries(haBridges)) {
    if (!cnt) continue;
    const [a, b] = key.split("-").map(Number);
    deg[a] += cnt;
    deg[b] += cnt;
    adj[a].push(b);
    adj[b].push(a);
  }

  if (!nodes.every((n) => deg[n.id] === n.req)) return;

  const visited = new Set([0]);
  const q = [0];
  while (q.length > 0) {
    const cur = q.shift();
    for (const nxt of adj[cur]) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        q.push(nxt);
      }
    }
  }

  if (visited.size === nodes.length) {
    playTone("win");
    haptic("notify", "success");
    const claim = await claimPuzzleReward("hashi_bridges", haLevel, haMoves);
    el("haMsg").textContent = t().puzzleWin(haLevel, claim?.reward || 150);
    setTimeout(() => initHashiLevel(haLevel + 1), 1000);
  }
}

el("haResetBtn").addEventListener("click", () => initHashiLevel(haLevel));

/* --- C3: KenKen 4x4 算术约束数独 --- */
const KENKEN_LEVELS = [
  {
    cages: [
      { cells: [0, 1], label: "3+", color: "#22D3EE", check: (v) => v[0] + v[1] === 3 },
      { cells: [2, 6], label: "7+", color: "#F59E0B", check: (v) => v[2] + v[6] === 7 },
      { cells: [3, 7], label: "2÷", color: "#34D399", check: (v) => v[3] / v[7] === 2 || v[7] / v[3] === 2 },
      { cells: [4, 5], label: "1-", color: "#A78BFA", check: (v) => Math.abs(v[4] - v[5]) === 1 },
      { cells: [8, 12], label: "6×", color: "#F472B6", check: (v) => v[8] * v[12] === 6 },
      { cells: [9, 10], label: "5+", color: "#38BDF8", check: (v) => v[9] + v[10] === 5 },
      { cells: [11, 15], label: "3-", color: "#FBBF24", check: (v) => Math.abs(v[11] - v[15]) === 3 },
      { cells: [13, 14], label: "4×", color: "#4ADE80", check: (v) => v[13] * v[14] === 4 }
    ]
  },
  {
    cages: [
      { cells: [0, 4], label: "4×", color: "#22D3EE", check: (v) => v[0] * v[4] === 4 },
      { cells: [1, 2], label: "5+", color: "#F59E0B", check: (v) => v[1] + v[2] === 5 },
      { cells: [3, 7], label: "1-", color: "#34D399", check: (v) => Math.abs(v[3] - v[7]) === 1 },
      { cells: [5, 6], label: "2÷", color: "#A78BFA", check: (v) => v[5] / v[6] === 2 || v[6] / v[5] === 2 },
      { cells: [8, 9], label: "7+", color: "#F472B6", check: (v) => v[8] + v[9] === 7 },
      { cells: [10, 14], label: "3×", color: "#38BDF8", check: (v) => v[10] * v[14] === 3 },
      { cells: [11, 15], label: "6+", color: "#FBBF24", check: (v) => v[11] + v[15] === 6 },
      { cells: [12, 13], label: "1-", color: "#4ADE80", check: (v) => Math.abs(v[12] - v[13]) === 1 }
    ]
  }
];

let kkLevel = 1;
let kkValues = Array(16).fill(0);
let kkMoves = 0;

function getKenkenData() {
  return KENKEN_LEVELS[(kkLevel - 1) % KENKEN_LEVELS.length];
}

function initKenkenLevel(lvl) {
  kkLevel = Math.max(1, lvl);
  kkValues = Array(16).fill(0);
  kkMoves = 0;
  el("kkMsg").textContent = "";
  renderKenken();
}

function renderKenken() {
  const { cages } = getKenkenData();
  el("kkLevelTxt").textContent = `第 ${kkLevel} 关`;
  const cellMeta = {};
  cages.forEach((cg) => {
    cg.cells.forEach((cIdx, pos) => {
      cellMeta[cIdx] = { color: cg.color, clue: pos === 0 ? cg.label : "" };
    });
  });

  el("kkGrid").innerHTML = kkValues.map((val, idx) => {
    const meta = cellMeta[idx] || { color: "#475569", clue: "" };
    return `<button class="kk-cell" data-kk="${idx}" style="border-color:${meta.color}">${meta.clue ? `<span class="kk-clue">${meta.clue}</span>` : ""}${val || ""}</button>`;
  }).join("");

  document.querySelectorAll("[data-kk]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.getAttribute("data-kk"));
      kkValues[idx] = (kkValues[idx] + 1) % 5;
      kkMoves += 1;
      playTone("tap");
      renderKenken();
      await checkKenkenWin();
    });
  });
}

async function checkKenkenWin() {
  if (kkValues.some((v) => v === 0)) return;
  for (let i = 0; i < 4; i++) {
    const rowSet = new Set([kkValues[i * 4], kkValues[i * 4 + 1], kkValues[i * 4 + 2], kkValues[i * 4 + 3]]);
    const colSet = new Set([kkValues[i], kkValues[i + 4], kkValues[i + 8], kkValues[i + 12]]);
    if (rowSet.size !== 4 || colSet.size !== 4) return;
  }
  const { cages } = getKenkenData();
  if (!cages.every((cg) => cg.check(kkValues))) return;

  playTone("win");
  haptic("notify", "success");
  const claim = await claimPuzzleReward("kenken_4x4", kkLevel, kkMoves);
  el("kkMsg").textContent = t().puzzleWin(kkLevel, claim?.reward || 150);
  setTimeout(() => initKenkenLevel(kkLevel + 1), 1000);
}

el("kkResetBtn").addEventListener("click", () => initKenkenLevel(kkLevel));

/* ================= 游戏 1：Phaser 3 PinHunt 深海潜艇 ================= */
const GAME_W = 460;
const GAME_H = 250;

class AbyssalScene extends Phaser.Scene {
  constructor() {
    super("AbyssalScene");
    this.siphonBeamTimer = 0;
    this.spawnTimer = 0;
    this.entities = [];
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

    this.subContainer = this.add.container(46, GAME_H - 56);
    const beam = this.add.polygon(26, 0, [0, -3, 26, -12, 26, 12, 0, 3], 0xfef08a, 0.14);
    const prop = this.add.rectangle(-18, 0, 4, 16, 0xfbbf24);
    const finTop = this.add.triangle(-12, -8, -6, -4, -15, -13, -14, -3, 0x0284c7);
    const finBot = this.add.triangle(-12, 8, -6, 4, -15, 13, -14, 3, 0x0284c7);
    const tower = this.add.graphics();
    tower.fillStyle(0xf59e0b, 1);
    tower.fillRoundedRect(-5, -13, 10, 7, 3);
    const hull = this.add.graphics();
    hull.fillStyle(0x0ea5e9, 1);
    hull.fillRoundedRect(-14, -7, 28, 14, 7);
    hull.lineStyle(1.5, 0xe0f2fe, 1);
    hull.strokeRoundedRect(-14, -7, 28, 14, 7);
    const window1 = this.add.circle(4, 0, 3.3, 0xfef08a);
    const window2 = this.add.circle(-4, 0, 2.4, 0x7dd3fc);

    this.subContainer.add([beam, prop, finTop, finBot, tower, hull, window1, window2]);
    this.subProp = prop;
    this.subBeam = beam;

    this.input.on("pointerdown", (pointer) => this.adjustDepthByPointer(pointer.y));
    this.input.on("pointermove", (pointer) => {
      if (pointer.isDown) this.adjustDepthByPointer(pointer.y);
    });
  }

  adjustDepthByPointer(pointerY) {
    const norm = Phaser.Math.Clamp((pointerY - GAME_H * 0.45) / (GAME_H * 0.45), -1, 1);
    this.targetOffsetY = norm * 58;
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
    const spawnY = Phaser.Math.Between(34, GAME_H - 52);
    const c = this.add.container(spawnX, spawnY);

    if (roll < 0.48) {
      const body = this.add.circle(0, 0, 10, 0x1e293b);
      body.setStrokeStyle(2, 0xef4444);
      const core = this.add.circle(0, 0, 3.5, 0xef4444);
      c.add([body, core]);
      this.entities.push({
        kind: "mine",
        container: c,
        x: spawnX,
        y: spawnY,
        vx: -(115 + Math.random() * 55),
        radius: 16,
        core
      });
    } else if (roll < 0.78) {
      const box = this.add.graphics();
      box.fillStyle(0xd97706, 1);
      box.fillRoundedRect(-10, -7, 20, 14, 3);
      box.lineStyle(1.5, 0xfef08a, 1);
      box.strokeRoundedRect(-10, -7, 20, 14, 3);
      c.add([box]);
      const bonus = Number((0.15 + Math.floor(Math.random() * 3) * 0.05).toFixed(2));
      this.entities.push({
        kind: "chest",
        container: c,
        x: spawnX,
        y: spawnY,
        vx: -(95 + Math.random() * 45),
        radius: 18,
        value: bonus
      });
    } else {
      const pearl = this.add.circle(0, 0, 6.5, 0xe0f2fe);
      pearl.setStrokeStyle(1.5, 0x38bdf8);
      c.add([pearl]);
      const bonus = Math.random() > 0.5 ? 0.1 : 0.05;
      this.entities.push({
        kind: "pearl",
        container: c,
        x: spawnX,
        y: spawnY,
        vx: -(105 + Math.random() * 50),
        radius: 16,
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

    const pool = state && state.well ? Number(state.well.current_pool || 0) : 5000;
    const goal = state && state.well ? Number(state.well.trigger_threshold || 50000) : 50000;
    const ratio = Phaser.Math.Clamp(pool / goal, 0.08, 1);
    const wellColor = isErupt ? 0xfbbf24 : (ratio >= 0.8 ? 0xf59e0b : 0x22d3ee);
    const wellTopY = GAME_H - 14 - ratio * 24;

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

    if (this.siphonBeamTimer > 0) {
      this.siphonBeamTimer -= dtSec;
      this.wellGfx.lineStyle(3.5, 0xfbbf24, Phaser.Math.Clamp(this.siphonBeamTimer / 0.45, 0, 0.9));
      this.wellGfx.beginPath();
      this.wellGfx.moveTo(46, wellTopY);
      this.wellGfx.lineTo(GAME_W * 0.56, wellTopY);
      this.wellGfx.strokePath();
    }

    if (isRunning) {
      for (const m of [1.5, 2.0, 3.0, 5.0]) {
        if (mult >= m && !reachedMilestones.has(m)) {
          reachedMilestones.add(m);
          playTone("milestone");
          this.showFloatingText(GAME_W * 0.72, 46, `🌊 ${m.toFixed(1)}x`, "#FBBF24");
        }
      }
    }

    const progress = Phaser.Math.Clamp((mult - 1) / 5, 0, 1);
    const startX = 46;
    const startY = GAME_H - 56;
    const baseEndX = startX + progress * (GAME_W - 110);
    const baseEndY = startY - Math.pow(progress, 0.82) * (GAME_H - 108);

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
      this.trailGfx.lineStyle(4, isCrashed ? 0xef4444 : (isErupt ? 0xfbbf24 : 0x22d3ee), 1);
      this.trailGfx.strokePoints(curve.getPoints(28));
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

      if (ent.kind === "mine" && ent.core) {
        ent.core.setAlpha(0.45 + Math.abs(Math.sin(tSec * 9)) * 0.55);
      }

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

function mountPhaserGame() {
  if (phaserGameInstance) return;
  phaserGameInstance = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "phaserGame",
    width: GAME_W,
    height: GAME_H,
    backgroundColor: "#08131F",
    scene: AbyssalScene
  });
}

/* ================= 破解锁阵 & 星桥管线 ================= */
let loLevel = 1;
let loBoard = [];
let loMoves = 0;
let loMaxMoves = 14;

function initLightsOutLevel(lvl) {
  loLevel = Math.max(1, lvl);
  loMoves = 0;
  loMaxMoves = Math.max(8, 16 - Math.floor(loLevel / 3));
  loBoard = Array.from({ length: 25 }, () => 1);
  const clicks = Math.min(8, 2 + loLevel);
  for (let k = 0; k < clicks; k++) {
    const idx = Math.floor(seededRand(loLevel * 100 + k * 7) * 25);
    toggleLightsCross(idx, false);
  }
  if (loBoard.every((v) => v === 1)) toggleLightsCross(12, false);
  el("loMsg").textContent = "";
  renderLightsOut();
}

function toggleLightsCross(idx, countMove = true) {
  const r = Math.floor(idx / 5);
  const c = idx % 5;
  const targets = [idx];
  if (r > 0) targets.push((r - 1) * 5 + c);
  if (r < 4) targets.push((r + 1) * 5 + c);
  if (c > 0) targets.push(r * 5 + (c - 1));
  if (c < 4) targets.push(r * 5 + (c + 1));

  for (const tIdx of targets) loBoard[tIdx] = loBoard[tIdx] ? 0 : 1;
  if (countMove) {
    loMoves += 1;
    playTone("tap");
    haptic("impact", "light");
    renderLightsOut();
    checkLightsOutWin();
  }
}

async function checkLightsOutWin() {
  if (loBoard.every((v) => v === 1)) {
    playTone("win");
    haptic("notify", "success");
    const res = await claimPuzzleReward("lights_out", loLevel, loMoves);
    el("loMsg").textContent = t().puzzleWin(loLevel, res?.reward || 150);
    setTimeout(() => initLightsOutLevel(loLevel + 1), 900);
  } else if (loMoves >= loMaxMoves) {
    playTone("mine");
    el("loMsg").textContent = t().puzzleOutOfMoves;
    setTimeout(() => initLightsOutLevel(loLevel), 700);
  }
}

function renderLightsOut() {
  el("loLevelTxt").textContent = `第 ${loLevel} 关`;
  el("loMovesTxt").textContent = `步数: ${loMoves}/${loMaxMoves}`;
  const grid = el("loGrid");
  grid.innerHTML = loBoard.map((on, idx) => (
    `<button class="lo-cell ${on ? "on" : ""}" data-lo="${idx}">${on ? "⚡" : "●"}</button>`
  )).join("");
  grid.querySelectorAll(".lo-cell").forEach((btn) => {
    btn.addEventListener("click", () => toggleLightsCross(Number(btn.getAttribute("data-lo")), true));
  });
}

let pbLevel = 1;
let pbGridData = [];
let pbMoves = 0;

function initPipeBridgeLevel(lvl) {
  pbLevel = Math.max(1, lvl);
  pbMoves = 0;
  const pathSet = new Set([0, 1, 2, 7, 12, 17, 22, 23, 24]);
  pbGridData = Array.from({ length: 25 }, (_v, idx) => {
    const isPath = pathSet.has(idx);
    const type = isPath ? (idx === 0 || idx === 24 ? 0 : (idx === 2 || idx === 12 || idx === 22 ? 1 : 0)) : (idx % 2);
    const randRot = Math.floor(seededRand(pbLevel * 50 + idx * 13) * 4);
    const dir = isPath ? (randRot === 0 ? 1 : randRot) : randRot;
    return { type, dir };
  });
  pbGridData[0].dir = 1;
  pbGridData[24].dir = 1;
  el("pbMsg").textContent = "";
  renderPipeBridge();
}

function getPipePorts(cell) {
  const base = cell.type === 0 ? [1, 3] : [0, 1];
  return new Set(base.map((d) => (d + cell.dir) % 4));
}

function getConnectedSet() {
  const visited = new Set([0]);
  const queue = [0];
  const opposite = [2, 3, 0, 1];
  const delta = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  while (queue.length > 0) {
    const cur = queue.shift();
    const r = Math.floor(cur / 5);
    const c = cur % 5;
    const ports = getPipePorts(pbGridData[cur]);
    for (const d of ports) {
      const nr = r + delta[d][0];
      const nc = c + delta[d][1];
      if (nr < 0 || nr > 4 || nc < 0 || nc > 4) continue;
      const nIdx = nr * 5 + nc;
      if (visited.has(nIdx)) continue;
      if (getPipePorts(pbGridData[nIdx]).has(opposite[d])) {
        visited.add(nIdx);
        queue.push(nIdx);
      }
    }
  }
  return visited;
}

async function rotatePipe(idx) {
  pbGridData[idx].dir = (pbGridData[idx].dir + 1) % 4;
  pbMoves += 1;
  playTone("tap");
  haptic("impact", "light");
  renderPipeBridge();

  if (getConnectedSet().has(24)) {
    playTone("win");
    haptic("notify", "success");
    const res = await claimPuzzleReward("pipe_bridge", pbLevel, pbMoves);
    el("pbMsg").textContent = t().puzzleWin(pbLevel, res?.reward || 150);
    setTimeout(() => initPipeBridgeLevel(pbLevel + 1), 900);
  }
}

function renderPipeBridge() {
  el("pbLevelTxt").textContent = `第 ${pbLevel} 关`;
  el("pbMovesTxt").textContent = `旋转: ${pbMoves}`;
  const litSet = getConnectedSet();
  const grid = el("pbGrid");
  grid.innerHTML = pbGridData.map((cell, idx) => {
    const symbol = cell.type === 0 ? "━" : "┗";
    const deg = cell.dir * 90;
    const isStart = idx === 0;
    const isEnd = idx === 24;
    const cls = ["pb-cell", litSet.has(idx) ? "lit" : "", isStart ? "start-node" : "", isEnd ? "end-node" : ""].filter(Boolean).join(" ");
    const tag = isStart ? "起" : (isEnd ? "终" : "");
    return `<button class="${cls}" data-pb="${idx}"><span style="display:inline-block;transform:rotate(${deg}deg)">${symbol}</span>${tag ? `<small style="position:absolute;top:2px;right:4px;font-size:9px;color:#FBBF24">${tag}</small>` : ""}</button>`;
  }).join("");
  grid.querySelectorAll(".pb-cell").forEach((btn) => {
    btn.addEventListener("click", () => rotatePipe(Number(btn.getAttribute("data-pb"))));
  });
}

async function claimPuzzleReward(gameKey, levelNum, moves) {
  try {
    const res = await fetch("/api/puzzle/claim", {
      method: "POST",
      headers: headersBase,
      body: JSON.stringify({ gameKey, levelNum, moves })
    });
    const data = await res.json();
    if (res.ok && data.user) {
      el("balanceVal").textContent = Number(data.user.balance).toFixed(2);
      await fetchState();
    }
    return data;
  } catch (_) {
    return null;
  }
}

/* ================= 全局状态同步与 PinHunt 交互 ================= */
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
  const { user, well, round, myBets, recentRounds, inviteCount, puzzleStats } = state;

  el("balanceVal").textContent = Number(user.balance).toFixed(2);
  el("shieldVal").textContent = user.shield_count;
  el("inviteVal").textContent = inviteCount || 0;
  el("roundBadge").textContent = `ROUND #${round.round_id}`;
  el("seedHashText").textContent = round.server_seed_hash || "--";

  const detStat = (puzzleStats || []).find((p) => p.game_key === "detective_case");
  const loStat = (puzzleStats || []).find((p) => p.game_key === "lights_out");
  const pbStat = (puzzleStats || []).find((p) => p.game_key === "pipe_bridge");
  el("statDetective").textContent = detStat ? `已破 ${detStat.total_clears} 案` : "首破 +200";
  el("statLightsOut").textContent = loStat ? `最高 Lv.${loStat.max_level}` : "首通 +150";
  el("statPipeBridge").textContent = pbStat ? `最高 Lv.${pbStat.max_level}` : "首通 +150";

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

el("hubTabBtn").addEventListener("click", () => switchView("hub"));
document.querySelectorAll("[data-open-game]").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.getAttribute("data-open-game")));
});

el("loResetBtn").addEventListener("click", () => initLightsOutLevel(loLevel));
el("pbResetBtn").addEventListener("click", () => initPipeBridgeLevel(pbLevel));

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
        if (phaserSceneRef) phaserSceneRef.triggerCashoutFx(data.payout);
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
  if (soundEnabled) playTone("tap");
});

el("inviteBtn").addEventListener("click", () => {
  const tgId = state && state.user ? state.user.tg_id : 100001;
  const link = `https://t.me/Pinhuntbot/app?startapp=ref_${tgId}`;
  const shareText = lang === "zh"
    ? "🕵️ 来 PinHunt 侦探与高阶逻辑大厅破案、破译密码、开深海潜艇赚筹码！"
    : "🕵️ Join PinHunt Detective & Logic Hub: solve cases, crack ciphers & dive for jackpots!";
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
  if (currentView === "lights_out") renderLightsOut();
  if (currentView === "pipe_bridge") renderPipeBridge();
});

document.querySelectorAll(".btn-mini[data-amt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    el("betAmount").value = btn.getAttribute("data-amt");
    playTone("tap");
    haptic("impact", "light");
  });
});

applyStaticLang();
switchView("hub");
fetchState();
setInterval(fetchState, 1200);
setInterval(updateActionButton, 80);

/* ================= Phaser 破解锁阵 & 星桥管线动画舞台 ================= */
let phaserLightsInstance = null;
let phaserLightsScene = null;
let phaserPipeInstance = null;
let phaserPipeScene = null;

class LightsPulseScene extends Phaser.Scene {
  constructor() {
    super("LightsPulseScene");
  }

  create() {
    phaserLightsScene = this;
    this.gfx = this.add.graphics();
    const pGfx = this.make.graphics({ x: 0, y: 0, add: false });
    pGfx.fillStyle(0x34d399, 1);
    pGfx.fillCircle(4, 4, 4);
    pGfx.generateTexture("lSpark", 8, 8);
    pGfx.destroy();

    this.sparks = this.add.particles(0, 0, "lSpark", {
      emitting: false,
      speed: { min: 30, max: 140 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.85, end: 0 },
      lifespan: 460
    });
  }

  triggerToggleFx(idx, solved = false) {
    const col = idx % 5;
    const x = 60 + col * 85;
    const y = 56;
    this.sparks.setParticleTint(solved ? 0x34d399 : 0x22d3ee);
    this.sparks.explode(solved ? 24 : 12, x, y);
  }

  update() {
    const tSec = this.time.now / 1000;
    const litCount = loBoard.filter(Boolean).length;
    const ratio = litCount / 25;

    this.gfx.clear();
    this.gfx.fillStyle(0x0b111e, 1);
    this.gfx.fillRect(0, 0, 460, 112);

    // 能量进度光条
    this.gfx.fillStyle(0x1e293b, 1);
    this.gfx.fillRoundedRect(36, 46, 388, 18, 9);
    this.gfx.fillStyle(ratio >= 1 ? 0x34d399 : 0x22d3ee, 0.85);
    this.gfx.fillRoundedRect(36, 46, Math.max(18, 388 * ratio), 18, 9);

    // 流动脉冲节点
    const pulseX = 36 + ((tSec * 180) % 388);
    this.gfx.fillStyle(0xfef08a, 0.9);
    this.gfx.fillCircle(pulseX, 55, 5);
  }
}

class PipeFlowScene extends Phaser.Scene {
  constructor() {
    super("PipeFlowScene");
  }

  create() {
    phaserPipeScene = this;
    this.gfx = this.add.graphics();
    const pGfx = this.make.graphics({ x: 0, y: 0, add: false });
    pGfx.fillStyle(0xfbbf24, 1);
    pGfx.fillCircle(4, 4, 4);
    pGfx.generateTexture("pSpark", 8, 8);
    pGfx.destroy();

    this.sparks = this.add.particles(0, 0, "pSpark", {
      emitting: false,
      speed: { min: 35, max: 145 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.9, end: 0 },
      lifespan: 480
    });
  }

  triggerRotateFx(connected = false) {
    this.sparks.setParticleTint(connected ? 0x34d399 : 0xfbbf24);
    this.sparks.explode(connected ? 26 : 10, 230, 56);
  }

  update() {
    const tSec = this.time.now / 1000;
    const solved = typeof getConnectedSet === "function" && getConnectedSet().has(24);

    this.gfx.clear();
    this.gfx.fillStyle(0x0b111e, 1);
    this.gfx.fillRect(0, 0, 460, 112);

    // 输能主光缆
    this.gfx.lineStyle(4, solved ? 0x34d399 : 0x334155, 0.85);
    this.gfx.beginPath();
    this.gfx.moveTo(40, 56);
    this.gfx.lineTo(420, 56);
    this.gfx.strokePath();

    // 流动能量球
    const speed = solved ? 260 : 90;
    const bx = 40 + ((tSec * speed) % 380);
    this.gfx.fillStyle(solved ? 0x6ee7b7 : 0xfbbf24, 1);
    this.gfx.fillCircle(bx, 56, solved ? 7 : 5);
  }
}

function mountLightsStage() {
  if (phaserLightsInstance) return;
  phaserLightsInstance = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "phaserLights",
    width: 460,
    height: 112,
    backgroundColor: "#0B111E",
    scene: LightsPulseScene
  });
}

function mountPipeStage() {
  if (phaserPipeInstance) return;
  phaserPipeInstance = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "phaserPipe",
    width: 460,
    height: 112,
    backgroundColor: "#0B111E",
    scene: PipeFlowScene
  });
}

const origSwitchView = switchView;
switchView = function(viewName) {
  origSwitchView(viewName);
  if (viewName === "lights_out") mountLightsStage();
  if (viewName === "pipe_bridge") mountPipeStage();
};

const origToggleLights = toggleLightsCross;
toggleLightsCross = function(idx, countMove = true) {
  origToggleLights(idx, countMove);
  if (countMove && phaserLightsScene) {
    const allOn = loBoard.every((v) => v === 1);
    phaserLightsScene.triggerToggleFx(idx, allOn);
    el("loStageHud").textContent = allOn
      ? "⚡ 全盘灯阵已点亮！"
      : `已点亮 ${loBoard.filter(Boolean).length} / 25 节点`;
  }
};

const origRotatePipe = rotatePipe;
rotatePipe = async function(idx) {
  await origRotatePipe(idx);
  const connected = getConnectedSet().has(24);
  if (phaserPipeScene) phaserPipeScene.triggerRotateFx(connected);
  el("pbStageHud").textContent = connected
    ? "🌉 星桥已贯通 [起] → [终]！"
    : `已点亮 ${getConnectedSet().size} 段管线 · 继续旋转接通终点`;
};
