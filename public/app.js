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
let clockOffsetMs = 0;
let state = null;

const el = (id) => document.getElementById(id);
const canvas = el("gameCanvas");
const ctx = canvas.getContext("2d");

function t() {
  return I18N[lang] || I18N.zh;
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

async function fetchState() {
  try {
    const q = startParam ? `?startapp=${encodeURIComponent(startParam)}` : "";
    const res = await fetch(`/api/state${q}`, { headers: headersBase });
    const data = await res.json();
    if (data && data.nowMs) {
      clockOffsetMs = data.nowMs - Date.now();
      state = data;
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

function drawCanvas() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 56) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const mult = getClientMultiplier();
  const progress = Math.min(1, Math.max(0, (mult - 1) / 5));
  const endX = 40 + progress * (w - 80);
  const endY = h - 36 - Math.pow(progress, 0.85) * (h - 80);

  const isCrashed = state && state.round && state.round.status === "crashed";
  ctx.beginPath();
  ctx.moveTo(30, h - 36);
  ctx.quadraticCurveTo(30 + (endX - 30) * 0.55, h - 36, endX, endY);
  ctx.strokeStyle = isCrashed ? "#EF4444" : "#22D3EE";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(endX, endY, 7, 0, Math.PI * 2);
  ctx.fillStyle = isCrashed ? "#EF4444" : "#F59E0B";
  ctx.fill();
}

function frameLoop() {
  updateActionButton();
  drawCanvas();
  requestAnimationFrame(frameLoop);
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
        haptic("notify", "success");
        setToast(t().cashedOut(data.cashout_multiplier, data.payout));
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
        haptic("notify", "success");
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
      setToast(t().checkinOk(data.reward));
      haptic("notify", "success");
      await fetchState();
    }
  } catch (_) {
    setToast("Network error");
  }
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
    haptic("impact", "light");
  });
});

applyStaticLang();
fetchState();
setInterval(fetchState, 1200);
requestAnimationFrame(frameLoop);
