(() => {
  'use strict';

  // ==================== EXACT TAIWAN MARKET MATH ====================
  function getTwseTickSize(price) {
    const p = Number(price) || 0;
    if (p < 10) return 0.01;
    if (p < 50) return 0.05;
    if (p < 100) return 0.1;
    if (p < 500) return 0.5;
    if (p < 1000) return 1.0;
    return 5.0;
  }

  function alignTwseTick(price, mode = 'round') {
    const p = Math.max(0.01, Number(price) || 0.01);
    const tick = getTwseTickSize(p);
    let aligned;
    if (mode === 'floor') aligned = Math.floor(p / tick) * tick;
    else if (mode === 'ceil') aligned = Math.ceil(p / tick) * tick;
    else aligned = Math.round(p / tick) * tick;
    return Number(aligned.toFixed(2));
  }

  function calcTwseTradeCost(entryPrice, exitPrice, shares, feeDiscount = 0.28, taxRate = 0.003) {
    const buyVal = entryPrice * shares;
    const sellVal = exitPrice * shares;
    const buyFee = Math.max(20, Math.floor(buyVal * 0.001425 * feeDiscount));
    const sellFee = Math.max(20, Math.floor(sellVal * 0.001425 * feeDiscount));
    const sellTax = Math.floor(sellVal * taxRate);
    const totalCost = buyFee + sellFee + sellTax;
    const grossPnl = sellVal - buyVal;
    const netPnl = grossPnl - totalCost;
    const netRetPct = buyVal > 0 ? (netPnl / buyVal) * 100 : 0;
    return { buyVal, sellVal, buyFee, sellFee, sellTax, totalCost, grossPnl, netPnl, netRetPct };
  }

  function fmtNT(v) {
    if (!Number.isFinite(v)) return '--';
    const sign = v < 0 ? '-' : '';
    return `${sign}NT$${Math.round(Math.abs(v)).toLocaleString('en-US')}`;
  }

  function percentile(arr, p) {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return sorted[idx];
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function showToast(msg, type = 'info') {
    const box = document.getElementById('toast-box');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'ok' : type === 'warn' ? 'warn' : type === 'error' ? 'err' : ''}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3200);
  }

  function updateExecTime(ms) {
    const el = document.getElementById('hdr-exec-ms');
    if (el) el.textContent = `${ms.toFixed(2)} ms`;
  }

  // ==================== ZERO-DEPENDENCY HIDPI NATIVE CANVAS CHARTS ====================
  function setupCanvas(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, rect.width || canvas.parentElement?.clientWidth || 360);
    const h = Math.max(140, rect.height || canvas.parentElement?.clientHeight || 200);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawDoughnutChart(canvasId, segments) {
    const c = setupCanvas(canvasId);
    if (!c) return;
    const { ctx, w, h } = c;
    const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
    const cx = w * 0.36, cy = h * 0.5, r = Math.min(cx - 14, cy - 14);
    let angle = -Math.PI / 2;
    segments.forEach(seg => {
      const slice = (Math.max(0, seg.value) / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, angle, angle + slice);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();
      angle += slice;
    });
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = '#0e1525';
    ctx.fill();

    // Legend
    const lx = w * 0.66;
    ctx.font = '11px -apple-system, sans-serif';
    segments.forEach((seg, i) => {
      const ly = h * 0.3 + i * 26;
      const pct = ((Math.max(0, seg.value) / total) * 100).toFixed(1);
      ctx.fillStyle = seg.color;
      ctx.fillRect(lx, ly - 9, 10, 10);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(`${seg.label} (${pct}%)`, lx + 15, ly);
    });
  }

  function drawDualLineChart(canvasId, labels, seriesA, seriesB) {
    const c = setupCanvas(canvasId);
    if (!c || !seriesA.length) return;
    const { ctx, w, h } = c;
    const pad = { l: 52, r: 14, t: 18, b: 24 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const all = [...seriesA, ...seriesB];
    const minV = Math.min(...all), maxV = Math.max(...all);
    const span = Math.max(1, maxV - minV);

    // Grid
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    for (let g = 0; g <= 4; g++) {
      const y = pad.t + (ph * g) / 4;
      const val = maxV - (span * g) / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillText(`${(val / 10000).toFixed(0)}萬`, 4, y + 3);
    }

    const toX = i => pad.l + (i / Math.max(1, seriesA.length - 1)) * pw;
    const toY = v => pad.t + ((maxV - v) / span) * ph;

    // Benchmark dashed
    ctx.save();
    ctx.strokeStyle = '#64748b';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    seriesB.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
    ctx.stroke();
    ctx.restore();

    // Strategy fill & line
    ctx.beginPath();
    seriesA.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.lineTo(toX(seriesA.length - 1), h - pad.b);
    ctx.lineTo(toX(0), h - pad.b);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56,189,248,0.12)';
    ctx.fill();

    // X labels
    ctx.fillStyle = '#64748b';
    [0, Math.floor(labels.length / 2), labels.length - 1].forEach(idx => {
      if (labels[idx]) ctx.fillText(labels[idx], Math.min(w - 66, toX(idx)), h - 6);
    });
  }

  function drawBarChart(canvasId, labels, datasets, isHorizontal = false) {
    const c = setupCanvas(canvasId);
    if (!c || !labels.length) return;
    const { ctx, w, h } = c;

    if (isHorizontal) {
      const pad = { l: 128, r: 36, t: 10, b: 18 };
      const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
      const rowH = ph / labels.length;
      ctx.font = '11px -apple-system, sans-serif';
      labels.forEach((lbl, i) => {
        const val = datasets[0].data[i] || 0;
        const y = pad.t + i * rowH + rowH * 0.2;
        const bh = Math.max(10, rowH * 0.58);
        const bw = (Math.min(100, Math.max(0, val)) / 100) * pw;
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(lbl, 4, y + bh * 0.72);
        ctx.fillStyle = 'rgba(148,163,184,0.1)';
        ctx.fillRect(pad.l, y, pw, bh);
        ctx.fillStyle = datasets[0].colors[i] || '#38bdf8';
        ctx.fillRect(pad.l, y, bw, bh);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(`${val.toFixed(1)}%`, pad.l + bw + 5, y + bh * 0.72);
      });
      // 45% threshold line
      const tx = pad.l + 0.45 * pw;
      ctx.strokeStyle = 'rgba(244,63,94,0.7)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(tx, pad.t); ctx.lineTo(tx, h - pad.b); ctx.stroke();
      ctx.setLineDash([]);
      return;
    }

    const pad = { l: 50, r: 12, t: 14, b: 24 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const all = datasets.flatMap(d => d.data);
    const minV = Math.min(0, ...all), maxV = Math.max(1, ...all);
    const span = Math.max(1, maxV - minV);
    const zeroY = pad.t + ((maxV - 0) / span) * ph;

    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.beginPath(); ctx.moveTo(pad.l, zeroY); ctx.lineTo(w - pad.r, zeroY); ctx.stroke();

    const groupW = pw / labels.length;
    const barW = Math.max(6, (groupW * 0.76) / datasets.length);

    ctx.font = '10px monospace';
    labels.forEach((lbl, i) => {
      const gx = pad.l + i * groupW + groupW * 0.12;
      datasets.forEach((ds, dIdx) => {
        const v = ds.data[i] || 0;
        const y = pad.t + ((maxV - v) / span) * ph;
        const bh = Math.abs(zeroY - y);
        ctx.fillStyle = Array.isArray(ds.colors) ? ds.colors[i] : ds.color;
        ctx.fillRect(gx + dIdx * barW, Math.min(zeroY, y), barW - 2, Math.max(2, bh));
      });
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(lbl, gx, h - 6);
    });
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(maxV >= 10000 ? `${(maxV / 10000).toFixed(0)}萬` : `${Math.round(maxV)}`, 4, pad.t + 10);
    if (minV < 0) ctx.fillText(`${(minV / 10000).toFixed(0)}萬`, 4, h - pad.b);
  }

  function drawScatterChart(canvasId, seriesList, xLabel) {
    const c = setupCanvas(canvasId);
    if (!c) return;
    const { ctx, w, h } = c;
    const pad = { l: 44, r: 16, t: 14, b: 26 };
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    const pts = seriesList.flatMap(s => s.points);
    if (!pts.length) return;
    const maxX = Math.max(1, ...pts.map(p => p.x));
    const minY = Math.min(-2, ...pts.map(p => p.y));
    const maxY = Math.max(2, ...pts.map(p => p.y));
    const spanY = Math.max(1, maxY - minY);

    const toX = x => pad.l + (x / maxX) * pw;
    const toY = y => pad.t + ((maxY - y) / spanY) * ph;

    // Zero Y axis
    const zy = toY(0);
    ctx.strokeStyle = 'rgba(148,163,184,0.25)';
    ctx.beginPath(); ctx.moveTo(pad.l, zy); ctx.lineTo(w - pad.r, zy); ctx.stroke();

    seriesList.forEach(s => {
      ctx.fillStyle = s.color;
      s.points.forEach(p => {
        ctx.beginPath();
        ctx.arc(toX(p.x), toY(p.y), 4, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`${maxY.toFixed(0)}%`, 4, pad.t + 8);
    ctx.fillText('0%', 12, zy + 3);
    ctx.fillText(`${minY.toFixed(0)}%`, 4, h - pad.b);
    ctx.fillText(`${xLabel} (0 ~ ${maxX.toFixed(1)} ATR)`, pad.l + pw * 0.25, h - 6);
  }

  // ==================== GLOBAL STATE ====================
  const state = {
    activeTab: 'tab-radar',
    colorMode: 'tw',
    finmindToken: '',
    blacklist: ['凱基-台北', '凱基-松山', '富邦-建國', '元大-土城永寧', '美林', '摩根大通', '虎尾', '嘉義'],
    preOpenList: [
      { code: '2330', name: '台積電', t856: 1.4, t858: 1.9, bidChg: 38 },
      { code: '2382', name: '廣達', t856: 2.1, t858: 2.4, bidChg: 29 },
      { code: '3017', name: '奇鋐', t856: 4.1, t858: 1.8, bidChg: -42 },
      { code: '3661', name: '世芯-KY', t856: 5.2, t858: 5.4, bidChg: 15 }
    ],
    radarCandidates: [
      { code: '2330', name: '台積電', sector: '先進製程半導體', sectorCount: 4, rsRank: 1, purity: 92, price: 1065, vwap: 1060, atr: 24, turnoverYi: 320, volRatio: 0.62, ma10: 1058, ma20: 1045, isGoldenPullback: true, isTrustLocked: true, big400Diff: 0.45 },
      { code: '2382', name: '廣達', sector: 'AI 伺服器代工', sectorCount: 3, rsRank: 1, purity: 86, price: 298, vwap: 296, atr: 8.5, turnoverYi: 48, volRatio: 0.58, ma10: 296, ma20: 292, isGoldenPullback: true, isForeignTrustSync: true, big400Diff: 0.32 },
      { code: '3231', name: '緯創', sector: 'AI 伺服器代工', sectorCount: 3, rsRank: 1, purity: 84, price: 118, vwap: 116.5, atr: 3.6, turnoverYi: 36, volRatio: 2.1, revYoY: 38, revMoM: 12, openPrice: 116, lowPrice: 115, prevClose: 112, big400Diff: 0.18 },
      { code: '3017', name: '奇鋐', sector: 'AI 散熱模組', sectorCount: 2, rsRank: 1, purity: 44, price: 642, vwap: 615, atr: 22, turnoverYi: 18, volRatio: 2.4, big400Diff: -0.75 },
      { code: '3533', name: '嘉澤', sector: '高速連接器', sectorCount: 2, rsRank: 1, purity: 85, price: 1620, vwap: 1612, atr: 38, turnoverYi: 2.2, volRatio: 0.60, ma10: 1610, ma20: 1590, isGoldenPullback: true, isTrustLocked: true, big400Diff: 0.38 },
      { code: '3324', name: '雙鴻', sector: 'AI 散熱模組', sectorCount: 2, rsRank: 1, purity: 83, price: 688, vwap: 679, atr: 20, turnoverYi: 2.4, volRatio: 2.2, revYoY: 28, revMoM: 9, openPrice: 680, lowPrice: 675, prevClose: 660, big400Diff: 0.22 },
      { code: '6223', name: '旺矽', sector: '半導體測試', sectorCount: 2, rsRank: 1, purity: 84, price: 790, vwap: 786, atr: 22, turnoverYi: 1.1, volRatio: 0.61, ma10: 785, ma20: 772, isGoldenPullback: true, isTrustLocked: true, big400Diff: 0.42 },
      { code: '4979', name: '華星光', sector: '光通訊 CPO', sectorCount: 2, rsRank: 1, purity: 82, price: 175, vwap: 172.5, atr: 5.5, turnoverYi: 1.2, volRatio: 2.5, revYoY: 45, revMoM: 14, openPrice: 172, lowPrice: 170, prevClose: 166, big400Diff: 0.25 }
    ],
    factorStats: [
      { name: '金牌主力分點指紋', winRate: 71.4 },
      { name: 'VCP 賣壓枯竭壓縮', winRate: 66.7 },
      { name: '族群 RS #1 龍頭共振', winRate: 63.6 },
      { name: '純投信連買(無指紋)', winRate: 41.7 }
    ],
    chipPresets: {
      '2330': {
        name: '台積電', price: 1065, atr: 28, totalVolume: 28400, vcpRatio: 0.58, volDry: 46, cbLock: false,
        branches: [
          { name: '台灣摩根士丹利', buy: 4120, sell: 890, streak: 5, isKey: true, churnRate: 18, winRate5d: 74 },
          { name: '美商高盛', buy: 3450, sell: 620, streak: 4, isKey: true, churnRate: 22, winRate5d: 71 },
          { name: '元大-竹科(地緣)', buy: 1980, sell: 240, streak: 6, isKey: true, churnRate: 11, winRate5d: 79 },
          { name: '富邦-新竹', buy: 1420, sell: 310, streak: 3, isKey: true, churnRate: 24, winRate5d: 68 },
          { name: '凱基-台北', buy: 1150, sell: 1090, streak: 1, isKey: false, churnRate: 86, winRate5d: 41 },
          { name: '瑞銀', buy: 1860, sell: 920, streak: 2, isKey: false, churnRate: 38, winRate5d: 58 }
        ]
      },
      '3017': {
        name: '奇鋐', price: 642, atr: 24, totalVolume: 14200, vcpRatio: 1.24, volDry: 145, cbLock: true,
        branches: [
          { name: '凱基-台北', buy: 2680, sell: 120, streak: 1, isKey: false, churnRate: 89, winRate5d: 39 },
          { name: '富邦-建國', buy: 1490, sell: 90, streak: 1, isKey: false, churnRate: 84, winRate5d: 42 },
          { name: '元大-土城永寧', buy: 1120, sell: 80, streak: 1, isKey: false, churnRate: 82, winRate5d: 44 },
          { name: '統一-板橋(隱藏隔日沖)', buy: 640, sell: 50, streak: 1, isKey: false, churnRate: 76, winRate5d: 40 },
          { name: '群益-大安', buy: 520, sell: 190, streak: 2, isKey: true, churnRate: 28, winRate5d: 64 }
        ]
      },
      '2382': {
        name: '廣達', price: 298, atr: 9.5, totalVolume: 21600, vcpRatio: 0.61, volDry: 51, cbLock: false,
        branches: [
          { name: '元大-林口(地緣)', buy: 2450, sell: 180, streak: 7, isKey: true, churnRate: 14, winRate5d: 77 },
          { name: '新加坡商瑞銀', buy: 3120, sell: 740, streak: 4, isKey: true, churnRate: 21, winRate5d: 72 },
          { name: '花旗環球', buy: 2180, sell: 610, streak: 3, isKey: true, churnRate: 25, winRate5d: 69 },
          { name: '凱基-台北', buy: 890, sell: 710, streak: 1, isKey: false, churnRate: 85, winRate5d: 43 }
        ]
      }
    },
    currentChipCode: '2330',
    currentChipData: null,
    realBtBars: null,
    realBtCode: '',
    holdingMeta: {},
    tdccMap: { '2330': { big400Pct: 86.4, big400Diff: 0.62 }, '2382': { big400Pct: 74.2, big400Diff: 0.45 }, '3017': { big400Pct: 62.1, big400Diff: -0.78 } },
    uiMode: 'weekday',
    horizon: 'swing',
    liquidityTier: 'all',
    tierScanCache: {},
    activePlaybookFilter: 'ALL',
    marketRegimeLive: { marketBreadthPct: 48, taiexChangePct: 0, nightTxChangePct: 0 },
    selectedQuickCode: '2330',
    visibleFunnelCodes: [],
    positionEntriesMap: {},
    branchCache: {},
    lastHeatPct: 0,
    lastQuickPlan: null,
    lastHedgeSummary: { tmf: 0, callTxt: '--' },
    lastOvernightDanger: false,
    lastBtTrades: [],
    maeTrades: [],
    maeSource: '回測樣本',
    recommendedStopAtr: 1.4,
    holdings: [
      { id: 1, code: '2330', name: '台積電', lots: 2, price: 1065, beta: 1.18 },
      { id: 2, code: '2382', name: '廣達', lots: 4, price: 298, beta: 1.32 },
      { id: 3, code: '3017', name: '奇鋐', lots: 1, price: 642, beta: 1.48 }
    ]
  };

  // ==================== CHROME EXTENSION LIVE SYNC (TWStock-3Light-Radar v8.4) ====================
  function hasChromeExt() {
    return typeof chrome !== 'undefined' && Boolean(chrome.storage && chrome.storage.local);
  }

  function saveHoldingMetaToStorage() {
    state.holdings.forEach(h => {
      if (h.code) {
        state.holdingMeta[h.code] = {
          lots: Number(h.lots) || 1,
          beta: Number(h.beta) || 1.25,
          name: h.name || h.code
        };
      }
    });
    if (hasChromeExt()) {
      chrome.storage.local.set({ warroomHoldingMeta: state.holdingMeta }).catch(() => {});
    }
  }

  async function syncFromRadarExtension(silent = false) {
    if (!hasChromeExt()) {
      document.getElementById('radar-bridge-pill').textContent = '獨立本機模式';
      document.getElementById('radar-sync-title').textContent = '目前為獨立瀏覽器模式（載入為 Chrome 擴充後自動連線即時掃描）';
      return;
    }

    try {
      const data = await chrome.storage.local.get([
        'finmindToken', 'latestDailyMarketScan', 'defensePositions', 'positionEntries', 'pickHistorySnapshots', 'warroomHoldingMeta',
        'tdcc_curr_snapshot', 'tdcc_prev_snapshot', 'warroomBranchCache'
      ]);

      // 0. Sync TDCC 400-lot weekly diff map from sidepanel snapshots
      if (data.tdcc_curr_snapshot && data.tdcc_curr_snapshot.map) {
        const currMap = data.tdcc_curr_snapshot.map;
        const prevMap = data.tdcc_prev_snapshot?.map || {};
        for (const [code, rec] of Object.entries(currMap)) {
          const prev = prevMap[code];
          const diff = (prev && typeof prev.big400Pct === 'number' && typeof rec.big400Pct === 'number')
            ? Number((rec.big400Pct - prev.big400Pct).toFixed(2))
            : null;
          state.tdccMap[code] = { big400Pct: rec.big400Pct ?? null, big400Diff: diff };
        }
      }

      if (data.finmindToken) state.finmindToken = data.finmindToken;
      if (data.warroomHoldingMeta && typeof data.warroomHoldingMeta === 'object') {
        state.holdingMeta = { ...state.holdingMeta, ...data.warroomHoldingMeta };
      }
      if (data.warroomBranchCache && typeof data.warroomBranchCache === 'object') {
        state.branchCache = { ...state.branchCache, ...data.warroomBranchCache };
      }
      if (data.positionEntries && typeof data.positionEntries === 'object') {
        state.positionEntriesMap = { ...data.positionEntries };
      }

      // 1. Sync latestDailyMarketScan -> Stage-2 Sector Resonance Funnel
      const scan = data.latestDailyMarketScan;
      const scanMap = {};
      if (scan && Array.isArray(scan.results) && scan.results.length > 0) {
        const sectorCounts = {};
        scan.results.forEach(r => {
          scanMap[r.stockId] = r;
          const sec = r.sector || '未分類';
          sectorCounts[sec] = (sectorCounts[sec] || 0) + 1;
        });
        const sectorRankTracker = {};
        state.radarCandidates = scan.results.slice(0, 20).map(r => {
          const sec = r.sector || '未分類';
          sectorRankTracker[sec] = (sectorRankTracker[sec] || 0) + 1;
          const price = Number(r.price || r.close || 100);
          const stop = Number(r.stopAtr15 || r.swingStop || price * 0.94);
          const estAtr = Math.max(0.5, Number(((price - stop) / 1.5).toFixed(2)));
          return {
            code: String(r.stockId || ''),
            name: String(r.name || r.stockId || ''),
            sector: sec,
            sectorCount: sectorCounts[sec] || 1,
            rsRank: sectorRankTracker[sec],
            purity: Math.round(Number(r.totalScore || 70)),
            big400Diff: typeof r.big400Diff === 'number' ? r.big400Diff : (state.tdccMap[String(r.stockId)]?.big400Diff ?? null),
            price,
            atr: Number.isFinite(Number(r.atr14)) && Number(r.atr14) > 0 ? Number(r.atr14) : estAtr,
            ma10: Number.isFinite(Number(r.ma10)) ? Number(r.ma10) : null,
            ma20: Number.isFinite(Number(r.ma20)) ? Number(r.ma20) : null,
            rsi14: Number.isFinite(Number(r.rsi14)) ? Number(r.rsi14) : null,
            volRatio: Number.isFinite(Number(r.volRatio)) ? Number(r.volRatio) : null,
            revYoY: Number.isFinite(Number(r.revYoY)) ? Number(r.revYoY) : null,
            revMoM: Number.isFinite(Number(r.revMoM)) ? Number(r.revMoM) : null,
            is12mRevHigh: Boolean(r.is12mRevHigh),
            openPrice: Number.isFinite(Number(r.openPrice)) ? Number(r.openPrice) : null,
            lowPrice: Number.isFinite(Number(r.lowPrice)) ? Number(r.lowPrice) : null,
            prevClose: Number.isFinite(Number(r.prevClose)) ? Number(r.prevClose) : null,
            isGoldenPullback: Boolean(r.isGoldenPullback),
            isMarginCleanse: Boolean(r.isMarginCleanse),
            isTrustLocked: Boolean(r.isTrustLocked),
            isForeignTrustSync: Boolean(r.isForeignTrustSync),
            trustStreak: Number(r.trustStreak || 0),
            dayTradeRatioPct: Number.isFinite(Number(r.dayTradeRatioPct)) ? Number(r.dayTradeRatioPct) : null,
            turnoverYi: Number.isFinite(Number(r.turnoverYi)) ? Number(r.turnoverYi) : null,
            vwap: Number.isFinite(Number(r.vwap)) && Number(r.vwap) > 0 ? Number(r.vwap) : null
          };
        });

        state.preOpenList = state.radarCandidates.slice(0, 6).map(c => ({
          code: c.code, name: c.name, t856: 1.2, t858: 1.6, bidChg: 20
        }));

        state.tierScanCache.all = [...state.radarCandidates];
        document.getElementById('radar-sync-title').textContent =
          `已同步三燈雷達最新掃描（${scan.scannedAt || '今日'}・共篩出 ${scan.results.length} 檔）`;
      } else {
        document.getElementById('radar-sync-title').textContent =
          'Chrome 擴充已連線（尚未執行今日掃描，請在側邊欄點「一鍵掃描」後自動同步）';
      }

      // 2. Sync UNION of defensePositions & positionEntries, PRESERVING user-edited lots & beta, + live MIS prices!
      const defList = Array.isArray(data.defensePositions) ? data.defensePositions : [];
      const entries = data.positionEntries && typeof data.positionEntries === 'object' ? data.positionEntries : {};
      const unionCodes = Array.from(new Set([...defList, ...Object.keys(entries)])).filter(Boolean);

      if (unionCodes.length > 0) {
        let liveQuotesMap = {};
        if (chrome.runtime && chrome.runtime.sendMessage) {
          try {
            const qRes = await chrome.runtime.sendMessage({ type: 'REFRESH_BATCH_QUOTES', stockIds: unionCodes });
            const qPayload = qRes?.ok ? qRes.data : qRes;
            liveQuotesMap = qPayload?.quotes || {};
          } catch {}
        }

        const existingByCode = {};
        state.holdings.forEach(h => { existingByCode[h.code] = h; });

        state.holdings = unionCodes.map((code, i) => {
          const rec = scanMap[code];
          const ent = entries[code];
          const liveQ = liveQuotesMap[code];
          const savedMeta = state.holdingMeta[code];
          const livePrice = Number(liveQ?.price) > 0
            ? Number(liveQ.price)
            : (Number(rec?.price) > 0 ? Number(rec.price) : (Number(ent?.entryPrice) > 0 ? Number(ent.entryPrice) : 100));
          return {
            id: i + 1,
            code,
            name: liveQ?.name || rec?.name || savedMeta?.name || code,
            lots: Number(savedMeta?.lots) > 0 ? Number(savedMeta.lots) : 1,
            price: livePrice,
            beta: Number(savedMeta?.beta) > 0 ? Number(savedMeta.beta) : 1.25
          };
        });
        renderHoldingsTable();
      }

      // 3. Query background.js with EXACT { ok, data } unwrapping!
      if (chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'GET_MARKET_REGIME' }).then(res => {
          const r = res?.ok ? res.data : (res?.data || res);
          if (!r) return;
          if (Number(r.taiexPrice) > 1000) {
            const idx = Number(r.taiexPrice);
            document.getElementById('hdr-taiex').textContent = idx.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            document.getElementById('hedge-index').value = Math.round(idx);
          }
          if (Number.isFinite(Number(r.taiexChangePct))) {
            const chg = Number(r.taiexChangePct);
            const elC = document.getElementById('hdr-taiex-chg');
            elC.textContent = `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%`;
            elC.className = `mono ${chg >= 0 ? 'text-up' : 'text-down'}`;
          }
          if (Number.isFinite(Number(r.marketBreadthPct))) {
            document.getElementById('hedge-breadth-slider').value = Math.round(Number(r.marketBreadthPct));
          } else if (r.isNarrowBreadthTrap) {
            document.getElementById('hedge-breadth-slider').value = 28;
          }
          if (Number.isFinite(Number(r.nightTxChangePct))) {
            document.getElementById('tw-night').value = Number(r.nightTxChangePct).toFixed(2);
          }
          if (Number.isFinite(Number(r.soxChangePct))) {
            document.getElementById('us-sox').value = Number(r.soxChangePct).toFixed(2);
          }
          if (Number.isFinite(Number(r.tsmChangePct))) {
            document.getElementById('us-tsm').value = Number(r.tsmChangePct).toFixed(2);
          }
          if (Number.isFinite(Number(r.marketBreadthPct))) state.marketRegimeLive.marketBreadthPct = Number(r.marketBreadthPct);
          if (Number.isFinite(Number(r.taiexChangePct))) state.marketRegimeLive.taiexChangePct = Number(r.taiexChangePct);
          if (Number.isFinite(Number(r.nightTxChangePct))) state.marketRegimeLive.nightTxChangePct = Number(r.nightTxChangePct);
          computeOvernightGate();
          computeHedge();
          renderSectorFunnel();
        }).catch(() => {});

        chrome.runtime.sendMessage({ type: 'GET_US_LEADS' }).then(res => {
          const d = res?.ok ? res.data : (res?.data || res);
          const leads = d?.leads || [];
          if (!Array.isArray(leads) || !leads.length) return;
          leads.forEach(item => {
            const sym = String(item.key || item.label || '').toUpperCase();
            const pct = Number(item.pct);
            if (!Number.isFinite(pct)) return;
            if (sym.includes('SOX') || sym.includes('費半')) document.getElementById('us-sox').value = pct.toFixed(2);
            if (sym.includes('TSM')) document.getElementById('us-tsm').value = pct.toFixed(2);
            if (sym.includes('NVDA')) document.getElementById('us-nvda').value = pct.toFixed(2);
          });
          computeOvernightGate();
        }).catch(() => {});

        chrome.runtime.sendMessage({ type: 'VERIFY_PICK_SCORECARD' }).then(res => {
          const sc = res?.ok ? res.data : (res?.data || res);
          if (!sc || !Array.isArray(sc.rows) || !sc.rows.length) return;
          const mapped = sc.rows.filter(r => Number(r.entryPrice) > 0 && Number(r.currentPrice) > 0).map(r => {
            const entry = Number(r.entryPrice), exit = Number(r.currentPrice);
            const retPct = Number.isFinite(Number(r.retPct)) ? Number(r.retPct) : ((exit - entry) / entry) * 100;
            return {
              date: r.date || '', symbol: r.stockId || '', entry, exit,
              lowDuringHold: Math.min(entry, exit),
              highDuringHold: Math.max(entry, exit),
              atr: entry * 0.025, shares: 1000, pnl: (exit - entry) * 1000, retPct
            };
          });
          if (mapped.length >= 3) {
            renderMaeMfe(mapped, `三燈雷達 5 日記分板 (${mapped.length} 筆・收盤價基準)`);
            document.getElementById('factor-sample-lbl').textContent = `已同步 ${mapped.length} 筆實戰追蹤`;
          }
          if (Array.isArray(sc.factorStats) && sc.factorStats.length > 0) {
            state.factorStats = sc.factorStats.slice(0, 5).map(f => ({
              name: f.label || f.key || '因子',
              winRate: Number(f.winRatePct) || 0
            }));
            renderFactorAttribution();
          }
        }).catch(() => {});
      }

      renderSectorFunnel();
      const topCode = (state.visibleFunnelCodes && state.visibleFunnelCodes[0]) || state.radarCandidates[0]?.code;
      if (topCode) renderQuickOrderCard(topCode);
      renderSectorFunnel();
      renderPreOpenAuction();
      computeHedge();
      if (!silent) showToast('已與三燈雷達完成全欄位精準同步！', 'success');
    } catch (err) {
      if (!silent) showToast(`同步發生錯誤：${err.message}`, 'error');
    }
  }

  async function refreshLivePreOpenQuotes() {
    if (!hasChromeExt() || !chrome.runtime?.sendMessage) {
      showToast('需於 Chrome 擴充環境內才能即時抓取 TWSE MIS 試撮報價', 'warn');
      return;
    }
    const ids = state.preOpenList.map(r => r.code).filter(Boolean);
    if (!ids.length) return;
    showToast(`正在抓 ${ids.length} 檔即時 MIS 報價...`, 'info');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'REFRESH_BATCH_QUOTES', stockIds: ids });
      const payload = res?.ok ? res.data : res;
      const quotes = payload?.quotes || {};
      let updated = 0;
      state.preOpenList.forEach(row => {
        const q = quotes[row.code];
        const pct = Number(q?.changePct);
        if (q && Number.isFinite(pct)) {
          row.t858 = Number(pct.toFixed(2));
          updated++;
        }
      });
      renderPreOpenAuction();
      showToast(updated > 0 ? `已更新 ${updated} 檔即時 MIS 報價！` : '目前非盤中或無即時報價變動', updated > 0 ? 'success' : 'warn');
    } catch (e) {
      showToast('即時報價查詢逾時', 'warn');
    }
  }

  // ==================== MODULE #0 RENDERERS ====================
  function computeOvernightGate() {
    const sox = Number(document.getElementById('us-sox').value) || 0;
    const night = Number(document.getElementById('tw-night').value) || 0;
    const tsm = Number(document.getElementById('us-tsm').value) || 0;
    const nvda = Number(document.getElementById('us-nvda').value) || 0;
    const isDanger = night <= -1.2 || sox <= -2.0;
    state.lastOvernightDanger = isDanger;
    const isBull = night >= 0.8 && sox >= 1.2;

    const badge = document.getElementById('overnight-gate-badge');
    const hdrBadge = document.getElementById('badge-radar-gate');
    const title = document.getElementById('overnight-dir-title');
    const desc = document.getElementById('overnight-dir-desc');
    const btn = document.getElementById('btn-apply-overnight-defense');

    if (isDanger) {
      badge.textContent = '⚠ 紅燈防禦閘門'; badge.className = 'wr-pill danger';
      hdrBadge.textContent = '防禦';
      title.textContent = `夜盤重挫警戒（台指夜盤 ${night.toFixed(1)}% / 費半 ${sox.toFixed(1)}%）`;
      title.className = 'font-bold text-up';
      desc.textContent = `TSM ADR ${tsm.toFixed(1)}%、NVDA ${nvda.toFixed(1)}%。建議拉高進場純度門檻至 ≥ 85 分，並預先在 #8 準備 75% Downside Beta 微台對沖單。`;
      btn.classList.remove('hidden');
    } else if (isBull) {
      badge.textContent = '✓ 多頭順風綠燈'; badge.className = 'wr-pill ok';
      hdrBadge.textContent = '順風';
      title.textContent = `美股科技股強勢（台指夜盤 +${night.toFixed(1)}% / 費半 +${sox.toFixed(1)}%）`;
      title.className = 'font-bold text-down';
      desc.textContent = '外部環境順風，可正常執行高純度波段單；開盤仍須留意 08:58 試撮若跳空 > +4.5% 嚴禁追高。';
      btn.classList.add('hidden');
    } else {
      badge.textContent = '● 中性震盪觀察'; badge.className = 'wr-pill warn';
      hdrBadge.textContent = '中性';
      title.textContent = `美股夜盤中性分化（台指夜盤 ${night >= 0 ? '+' : ''}${night.toFixed(1)}%）`;
      title.className = 'font-bold text-amber';
      desc.textContent = '無系統性跳空風險，依個股分點行為指紋、VCP 壓縮狀態與族群 RS #1 龍頭照表操課。';
      btn.classList.add('hidden');
    }
    updateDailyCommandBanner();
  }

  function renderPreOpenAuction() {
    const tbody = document.getElementById('preopen-table-body');
    tbody.innerHTML = state.preOpenList.map((row, idx) => {
      const drop = row.t856 - row.t858;
      let pill = '<span class="wr-pill">觀察 09:05 換手</span>';
      if (row.t856 >= 3.5 && drop >= 1.5 && row.bidChg < 0) pill = '<span class="wr-pill danger">✕ 誘多抽單（取消掛單）</span>';
      else if (row.t858 >= 4.5) pill = '<span class="wr-pill warn">⚠ 跳空過頭 R:R 坍塌</span>';
      else if (row.t858 >= 0.8 && row.t858 <= 2.8 && row.bidChg >= 15) pill = '<span class="wr-pill ok">★ 真大戶墊價（可執行）</span>';
      return `
        <tr>
          <td><strong>${row.code}</strong> ${row.name}</td>
          <td class="text-right"><input data-po-idx="${idx}" data-po-f="t856" type="number" step="0.1" value="${row.t856}" class="input input-sm input-w16 mono" /></td>
          <td class="text-right"><input data-po-idx="${idx}" data-po-f="t858" type="number" step="0.1" value="${row.t858}" class="input input-sm input-w16 mono" /></td>
          <td class="text-right"><input data-po-idx="${idx}" data-po-f="bidChg" type="number" step="5" value="${row.bidChg}" class="input input-sm input-w16 mono" /></td>
          <td class="text-center">${pill}</td>
        </tr>
      `;
    }).join('');
  }

  function isPanicRegimeUnlocked() {
    const breadth = Number(document.getElementById('hedge-breadth-slider')?.value);
    const liveBreadth = Number.isFinite(breadth) ? breadth : state.marketRegimeLive.marketBreadthPct;
    const taiexChg = Number(state.marketRegimeLive.taiexChangePct || 0);
    const nightChg = Number(document.getElementById('tw-night')?.value || state.marketRegimeLive.nightTxChangePct || 0);
    return liveBreadth <= 25 || taiexChg <= -1.5 || nightChg <= -1.2;
  }

  function evaluateCandidatePlaybooks(cand) {
    const tdccDiff = typeof cand.big400Diff === 'number' ? cand.big400Diff : (state.tdccMap[cand.code]?.big400Diff ?? null);
    const notDumping = tdccDiff === null || tdccDiff > -0.5;
    const dtOk = cand.dayTradeRatioPct === null || cand.dayTradeRatioPct === undefined || cand.dayTradeRatioPct < 25;
    const minPurity = state.lastOvernightDanger ? 85 : 72;
    const price = Number(cand.price) || 100;
    const atr = Math.max(0.5, Number(cand.atr) || price * 0.03);
    const ma10 = Number.isFinite(Number(cand.ma10)) ? Number(cand.ma10) : null;
    const ma20 = Number.isFinite(Number(cand.ma20)) ? Number(cand.ma20) : null;
    const volRatio = Number.isFinite(Number(cand.volRatio)) ? Number(cand.volRatio) : null;
    const rsi14 = Number.isFinite(Number(cand.rsi14)) ? Number(cand.rsi14) : null;
    const revYoY = Number.isFinite(Number(cand.revYoY)) ? Number(cand.revYoY) : null;
    const revMoM = Number.isFinite(Number(cand.revMoM)) ? Number(cand.revMoM) : null;
    const openP = Number.isFinite(Number(cand.openPrice)) ? Number(cand.openPrice) : null;
    const lowP = Number.isFinite(Number(cand.lowPrice)) ? Number(cand.lowPrice) : null;
    const prevC = Number.isFinite(Number(cand.prevClose)) && Number(cand.prevClose) > 0 ? Number(cand.prevClose) : null;
    const gapPct = (openP && prevC) ? ((openP - prevC) / prevC) * 100 : null;
    const distMa20Pct = (ma20 && ma20 > 0) ? ((price - ma20) / ma20) * 100 : null;

    const tags = [];
    const reasons = [];

    // 1. BO: Right-side momentum breakout
    const isBO = cand.purity >= minPurity && cand.sectorCount >= 2 && cand.rsRank <= 2 && notDumping && dtOk;
    if (isBO) {
      tags.push('BO');
      reasons.push(`突破共振(RS#${cand.rsRank}｜純度${cand.purity})`);
    }

    // 2. PB: Pullback to 10MA-20MA with volume dry-up & intact chips
    const inPbZone = (ma10 && ma20)
      ? (ma10 >= ma20 * 0.995 && price >= ma20 * 0.985 && price <= ma10 * 1.025)
      : false;
    const volDryOk = volRatio !== null ? volRatio <= 0.65 : Boolean(cand.isGoldenPullback);
    const isPB = (inPbZone || Boolean(cand.isGoldenPullback)) && volDryOk && notDumping && dtOk && cand.purity >= 60;
    if (isPB) {
      tags.push('PB');
      reasons.push(`回踩縮量(${volRatio !== null ? volRatio.toFixed(2) + 'x均量' : '黃金回踩'}｜貼近10~20MA)`);
    }

    // 3. PEAD: Monthly revenue surprise + opening gap hold + volume expansion
    const revCatalyst = (revYoY !== null && revMoM !== null && revYoY >= 20 && revMoM >= 5)
      || (revYoY !== null && revYoY >= 15 && Boolean(cand.is12mRevHigh));
    const gapHold = gapPct !== null && gapPct >= 2.0 && openP !== null && price >= openP * 0.995;
    const peadVolOk = volRatio === null || volRatio >= 1.3;
    const isPEAD = revCatalyst && gapHold && peadVolOk && notDumping && dtOk;
    if (isPEAD) {
      tags.push('PEAD');
      reasons.push(`業績缺口(YoY${revYoY >= 0 ? '+' : ''}${revYoY.toFixed(1)}%｜跳空+${gapPct.toFixed(1)}%不補)`);
    }

    // 4. MR: Panic oversold + margin flush + institutional dip-buy
    const oversold = (rsi14 !== null && rsi14 <= 32) || (distMa20Pct !== null && distMa20Pct <= -6.0);
    const instCatch = Boolean(cand.isTrustLocked) || Boolean(cand.isForeignTrustSync) || (cand.trustStreak >= 1) || cand.purity >= 65;
    const mrTdccOk = tdccDiff === null || tdccDiff > -1.0;
    const isMR = oversold && Boolean(cand.isMarginCleanse) && instCatch && mrTdccOk;
    if (isMR) {
      tags.push('MR');
      reasons.push(`急殺反轉(${rsi14 !== null ? 'RSI ' + rsi14.toFixed(1) : '乖離' + distMa20Pct.toFixed(1) + '%'}｜融資斷頭＋法人承接)`);
    }

    // Priority order when selecting primary playbook for Quick Order Card
    const filter = state.activePlaybookFilter;
    let primary = 'BO';
    if (filter !== 'ALL' && tags.includes(filter)) primary = filter;
    else if (tags.includes('PEAD')) primary = 'PEAD';
    else if (tags.includes('PB')) primary = 'PB';
    else if (tags.includes('BO')) primary = 'BO';
    else if (tags.includes('MR')) primary = 'MR';

    return { tags, primary, reasons, tdccDiff, ma10, ma20, atr, openP, lowP, gapPct, rsi14, revYoY, revMoM };
  }

  // ==================== v8.7 PORTFOLIO HEAT, VWAP/SLIPPAGE, BRANCH CACHE, COMMIT & ALERTS ====================
  function computePortfolioHeatAndSector(equity, newCand = null, newNotional = 0) {
    let openRiskNT = 0;
    let totalPortVal = 0;
    const sectorValMap = {};
    const sectorLookup = {};
    state.radarCandidates.forEach(c => { sectorLookup[c.code] = c.sector || '未分類'; });

    state.holdings.forEach(h => {
      const lots = Number(h.lots) || 0;
      const price = Number(h.price) || 0;
      const val = lots * 1000 * price;
      totalPortVal += val;
      const sec = h.sector || sectorLookup[h.code] || '其他';
      sectorValMap[sec] = (sectorValMap[sec] || 0) + val;
      const entryObj = state.positionEntriesMap[h.code];
      const stopP = (entryObj && Number(entryObj.stopPrice) > 0) ? Number(entryObj.stopPrice) : price * 0.94;
      const riskPerShare = Math.max(0, price - stopP);
      openRiskNT += riskPerShare * lots * 1000;
    });

    const heatPct = equity > 0 ? (openRiskNT / equity) * 100 : 0;
    const maxHeatPct = 6.0;
    const remainingHeatPct = Math.max(0, maxHeatPct - heatPct);

    let sectorPctAfter = 0;
    let isSectorOverweight = false;
    if (newCand) {
      const sec = newCand.sector || '未分類';
      const curSecVal = sectorValMap[sec] || 0;
      const denom = Math.max(equity * 0.5, totalPortVal + newNotional);
      sectorPctAfter = denom > 0 ? ((curSecVal + newNotional) / denom) * 100 : 0;
      isSectorOverweight = curSecVal > 0 && sectorPctAfter > 35;
    }

    state.lastHeatPct = heatPct;
    return { openRiskNT, heatPct, maxHeatPct, remainingHeatPct, sectorPctAfter, isSectorOverweight };
  }

  function estimateLiquiditySlippageTicks(turnoverYi) {
    if (!Number.isFinite(Number(turnoverYi)) || Number(turnoverYi) <= 0) return 1;
    const tv = Number(turnoverYi);
    if (tv < 1.5) return 3;
    if (tv < 3.0) return 2;
    return 1;
  }

  function evaluatePositionAlerts() {
    const banner = document.getElementById('position-alert-banner');
    const txt = document.getElementById('position-alert-text');
    if (!banner || !txt) return [];
    const alerts = [];
    state.holdings.forEach(h => {
      const ent = state.positionEntriesMap[h.code];
      const price = Number(h.price) || 0;
      if (!ent || price <= 0) return;
      const entryP = Number(ent.entryPrice) || 0;
      const stopP = Number(ent.stopPrice) || 0;
      const tp2R = Number(ent.tp2R) || 0;
      const bePrice = entryP > 0 ? alignTwseTick(entryP * 1.004, 'ceil') : 0;
      const tp1R = (entryP > 0 && stopP > 0 && entryP > stopP) ? alignTwseTick(entryP + (entryP - stopP), 'ceil') : 0;
      if (stopP > 0 && price <= stopP) {
        alerts.push({ type: 'stop', code: h.code, msg: `🚨 觸及停損：${h.code} ${h.name} 現價 ${price} ≤ 停損 ${stopP}，請立即出場！` });
      } else if (tp2R > 0 && price >= tp2R) {
        alerts.push({ type: 'tp', code: h.code, msg: `🟢 達標先賣一半：${h.code} ${h.name} 現價 ${price} ≥ ${tp2R}，剩餘停損改掛保本價 ${bePrice}` });
      } else if (tp1R > 0 && price >= tp1R) {
        alerts.push({ type: 'tp', code: h.code, msg: `🛡️ 已賺超過 1R：${h.code} ${h.name} 建議把停損移到保本價 ${bePrice}（確保不賠錢）` });
      }
    });
    if (!alerts.length) {
      banner.classList.add('hidden');
      txt.textContent = '';
      return alerts;
    }
    const hasStop = alerts.some(a => a.type === 'stop');
    banner.className = hasStop ? 'pos-alert-banner' : 'pos-alert-banner tp';
    banner.classList.remove('hidden');
    txt.textContent = alerts.map(a => a.msg).join(' ｜ ');
    return alerts;
  }

  async function autoFetchBranchPurityForQuickOrder(code) {
    const pillB = document.getElementById('qo-branch-pill');
    if (!pillB || !code) return;
    const now = Date.now();
    const cached = state.branchCache[code];
    const syncPsDtBox = (purity, dtPct) => {
      const box = document.getElementById('ps-chk-dt');
      const txt = document.getElementById('ps-chk-dt-txt');
      if (!box || !txt) return;
      const dtLimit = state.horizon === 'short' ? 22 : 25;
      if (dtPct >= dtLimit) {
        box.className = 'ps-pill-item danger';
        txt.textContent = `❌ 隔日沖過重 (${dtPct.toFixed(0)}%)`;
      } else if (purity >= 72) {
        box.className = 'ps-pill-item ok';
        txt.textContent = `✅ 無隔日沖 (${dtPct.toFixed(0)}%)`;
      } else {
        box.className = 'ps-pill-item warn';
        txt.textContent = `🟡 隔日沖普通 (${dtPct.toFixed(0)}%)`;
      }
    };
    if (cached && (now - (cached.ts || 0)) < 86400000) {
      pillB.textContent = `分點純度 ${cached.purity}｜隔日沖 ${cached.dtPct.toFixed(0)}%`;
      pillB.className = cached.dtPct >= 25 ? 'wr-pill danger' : cached.purity >= 72 ? 'wr-pill ok' : 'wr-pill warn';
      syncPsDtBox(cached.purity, cached.dtPct);
      return;
    }
    if (!state.finmindToken) {
      pillB.textContent = '分點：未設Token(用官方當沖)';
      pillB.className = 'wr-pill';
      return;
    }
    pillB.textContent = '分點快取抓取中...';
    pillB.className = 'wr-pill';
    try {
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
      const url = `https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockTradingDailyReport&data_id=${encodeURIComponent(code)}&start_date=${start}&end_date=${end}&token=${encodeURIComponent(state.finmindToken)}`;
      const res = await fetch(url);
      const json = await res.json();
      if (!json.data || !json.data.length) { pillB.textContent = '分點：無近10日資料'; return; }
      const agg = {};
      json.data.forEach(r => {
        const b = r.securities_trader || '未知';
        if (!agg[b]) agg[b] = { buy: 0, sell: 0 };
        agg[b].buy += Number(r.buy) || 0;
        agg[b].sell += Number(r.sell) || 0;
      });
      const rows = Object.entries(agg).map(([name, v]) => ({ name, buy: v.buy, sell: v.sell })).sort((a, b) => b.buy - a.buy).slice(0, 15);
      const totBuy = rows.reduce((s, r) => s + r.buy, 0);
      const dtBuy = rows.filter(r => isDayTraderBranch(r.name) || (r.buy > 0 && (r.sell / r.buy) >= 0.7)).reduce((s, r) => s + r.buy, 0);
      const dtPct = totBuy > 0 ? (dtBuy / totBuy) * 100 : 0;
      const purity = Math.max(0, Math.min(100, Math.round(82 - dtPct * 1.15)));
      state.branchCache[code] = { purity, dtPct, ts: now };
      if (hasChromeExt()) chrome.storage.local.set({ warroomBranchCache: state.branchCache }).catch(() => {});
      if (state.selectedQuickCode === code) {
        pillB.textContent = `分點純度 ${purity}｜隔日沖 ${dtPct.toFixed(0)}%`;
        pillB.className = dtPct >= 25 ? 'wr-pill danger' : purity >= 72 ? 'wr-pill ok' : 'wr-pill warn';
        syncPsDtBox(purity, dtPct);
      }
    } catch {
      if (state.selectedQuickCode === code) pillB.textContent = '分點：快取暫無法取得';
    }
  }

  async function commitQuickOrderFill() {
    const plan = state.lastQuickPlan;
    if (!plan) return;
    const fillPrice = Number(document.getElementById('qo-fill-price').value) || plan.entry;
    const fillLots = Math.max(1, Math.round(Number(document.getElementById('qo-fill-lots').value) || 1));
    const code = plan.code;

    // 1. Update in-memory holdings (merge or insert)
    const existing = state.holdings.find(h => h.code === code);
    if (existing) {
      existing.lots = (Number(existing.lots) || 0) + fillLots;
      existing.price = fillPrice;
    } else {
      const nextId = state.holdings.length ? Math.max(...state.holdings.map(h => h.id)) + 1 : 1;
      state.holdings.push({ id: nextId, code, name: plan.name, lots: fillLots, price: fillPrice, beta: 1.25, sector: plan.sector });
    }
    state.positionEntriesMap[code] = {
      entryPrice: fillPrice,
      stopPrice: plan.stop,
      tp2R: plan.tpTarget,
      addedAt: new Date().toISOString()
    };

    // 2. Persist to chrome.storage.local (positionEntries + defensePositions + warroomHoldingMeta)
    saveHoldingMetaToStorage();
    if (hasChromeExt()) {
      try {
        const cur = await chrome.storage.local.get(['defensePositions', 'positionEntries']);
        const defSet = new Set(Array.isArray(cur.defensePositions) ? cur.defensePositions : []);
        defSet.add(code);
        const entries = (cur.positionEntries && typeof cur.positionEntries === 'object') ? { ...cur.positionEntries } : {};
        entries[code] = state.positionEntriesMap[code];
        await chrome.storage.local.set({ defensePositions: Array.from(defSet), positionEntries: entries });
      } catch {}
    }

    // 3. Recompute #8 hedge, Portfolio Heat, Quick Order, and Alerts immediately
    renderHoldingsTable();
    computeHedge();
    renderQuickOrderCard(code);
    evaluatePositionAlerts();
    updateDailyCommandBanner();
    const fd = document.getElementById('qo-fill-drawer');
    if (fd) fd.classList.add('hidden');
    showToast(`✅ 已入庫 ${code} ${plan.name} ${fillLots}張 @${fillPrice}，並同步防守價與微台避險口數！`, 'success');
  }

  function matchesLiquidityTier(cand, tier) {
    if (!tier || tier === 'all') return true;
    const tv = Number.isFinite(Number(cand.turnoverYi)) && Number(cand.turnoverYi) > 0 ? Number(cand.turnoverYi) : null;
    const p = Number(cand.price) || 0;
    if (tier === 'large') return (tv === null || tv >= 3.0) && p >= 15;
    if (tier === 'standard') return (tv === null || tv >= 1.5) && p >= 15;
    if (tier === 'active') return (tv === null ? p >= 10 : (tv >= 0.5 && tv < 3.0 && p >= 10));
    return true;
  }

  function belongsToHorizon(cand, evalInfo, horizon) {
    const vwapDevPct = (cand.vwap && cand.vwap > 0) ? ((cand.price - cand.vwap) / cand.vwap) * 100 : 0;
    if (horizon === 'short') {
      // Short-term (1-5d): ONLY fast movers — revenue gap (PEAD), panic bounce (MR), volume surge (>=1.25x), or intraday momentum (>=1%)
      return evalInfo.tags.includes('PEAD')
        || evalInfo.tags.includes('MR')
        || (cand.volRatio !== null && cand.volRatio >= 1.25)
        || vwapDevPct >= 1.0;
    }
    // Swing (1-4w): Pullback to 10-20MA, golden pullback, institutional lock, big-holder accumulation, or steady (non-climax) breakout
    const isClimaxOnly = cand.volRatio !== null && cand.volRatio >= 2.0 && !evalInfo.tags.includes('PB') && !cand.isGoldenPullback && !cand.isTrustLocked;
    if (isClimaxOnly) return false;
    return evalInfo.tags.includes('PB')
      || Boolean(cand.isGoldenPullback)
      || Boolean(cand.isTrustLocked)
      || Boolean(cand.isForeignTrustSync)
      || (evalInfo.tdccDiff !== null && evalInfo.tdccDiff >= 0.1)
      || evalInfo.tags.includes('BO');
  }

  function setHorizon(h) {
    state.horizon = h === 'short' ? 'short' : 'swing';
    const bSwing = document.getElementById('btn-horizon-swing');
    const bShort = document.getElementById('btn-horizon-short');
    if (bSwing) bSwing.classList.toggle('active', state.horizon === 'swing');
    if (bShort) bShort.classList.toggle('active', state.horizon === 'short');
    state.activePlaybookFilter = 'ALL';
    renderSectorFunnel();
    const topCode = state.visibleFunnelCodes && state.visibleFunnelCodes[0];
    if (topCode) renderQuickOrderCard(topCode);
    else if (state.selectedQuickCode) renderQuickOrderCard(state.selectedQuickCode);
    renderSectorFunnel();
  }

  function setLiquidityTier(tier) {
    const valid = ['all', 'large', 'standard', 'active'].includes(tier) ? tier : 'all';
    state.liquidityTier = valid;
    document.querySelectorAll('#wr-tier-bar .wr-tier-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-wr-tier') === valid);
    });
    if (valid !== 'all' && hasChromeExt()) {
      chrome.storage.local.set({ liquidityTier: valid }).catch(() => {});
    }
    if (valid !== 'all' && Array.isArray(state.tierScanCache[valid]) && state.tierScanCache[valid].length > 0) {
      state.radarCandidates = state.tierScanCache[valid];
    } else if (Array.isArray(state.tierScanCache.all) && state.tierScanCache.all.length > 0) {
      state.radarCandidates = state.tierScanCache.all;
    }
    renderSectorFunnel();
    const topCode = state.visibleFunnelCodes && state.visibleFunnelCodes[0];
    if (topCode) renderQuickOrderCard(topCode);
    renderSectorFunnel();
  }

  function classifyStockLight(cand, evalInfo, horizonOverride) {
    const hz = horizonOverride || state.horizon;
    const isShort = hz === 'short';
    const tdccDiff = evalInfo.tdccDiff;
    const isBadTdcc = tdccDiff !== null && tdccDiff <= -0.5;
    const cachedBranch = state.branchCache[cand.code];
    const dtLimit = isShort ? 22 : 25;
    const isBadBranch = Boolean(cachedBranch && cachedBranch.dtPct >= dtLimit);
    const vwapLimitPct = isShort ? 2.5 : 3.0;
    const vwapDevPct = (cand.vwap && cand.vwap > 0) ? ((cand.price - cand.vwap) / cand.vwap) * 100 : null;
    const isOverChased = vwapDevPct !== null && vwapDevPct > vwapLimitPct;
    const minPurity = state.lastOvernightDanger ? 85 : 72;

    // Distinct horizon-adjusted score
    let hzScore = Number(cand.purity) || 0;
    if (isShort) {
      if (evalInfo.tags.includes('PEAD')) hzScore += 8;
      if (cand.volRatio !== null && cand.volRatio >= 1.5) hzScore += 6;
      if (cand.rsRank === 1) hzScore += 4;
      if (cand.volRatio !== null && cand.volRatio < 0.85) hzScore -= 8;
    } else {
      if (evalInfo.tags.includes('PB') || cand.isGoldenPullback) hzScore += 6;
      if (tdccDiff !== null && tdccDiff >= 0.1) hzScore += 5;
      if (cand.isTrustLocked || cand.isForeignTrustSync) hzScore += 4;
      if (cand.volRatio !== null && cand.volRatio >= 2.2) hzScore -= 6;
    }
    hzScore = Math.max(0, Math.min(100, Math.round(hzScore)));

    if (cand.purity < 50 || isBadTdcc || isBadBranch || isOverChased) {
      const reasons = [];
      if (isBadTdcc) reasons.push('大戶正在偷賣');
      if (isBadBranch || cand.purity < 50) reasons.push('隔日沖籌碼太亂');
      if (isOverChased) reasons.push('今天漲太多別追高');
      return {
        tier: 2,
        cls: 'danger',
        displayScore: Math.min(hzScore, 49),
        shortBadge: '🔴 不要追',
        shortReason: reasons[0] || '籌碼風險偏高',
        reasons
      };
    }

    const mrLocked = evalInfo.primary === 'MR' && !isPanicRegimeUnlocked();
    const horizonOk = belongsToHorizon(cand, evalInfo, hz);

    if (horizonOk && hzScore >= minPurity && !mrLocked) {
      const mapReason = isShort
        ? { BO: '短線放量攻擊', PB: '短線反彈點', PEAD: '跳空業績快打', MR: '超跌搶反彈' }
        : { BO: '波段剛起漲', PB: '月線拉回買點', PEAD: '業績波段起漲', MR: '超跌低接點' };
      const primaryKey = isShort && evalInfo.tags.includes('PEAD') ? 'PEAD'
        : !isShort && (evalInfo.tags.includes('PB') || cand.isGoldenPullback) ? 'PB'
        : evalInfo.primary;
      return {
        tier: 0,
        cls: 'ok',
        displayScore: hzScore,
        shortBadge: '🟢 可以買',
        shortReason: mapReason[primaryKey] || (isShort ? '短線條件達標' : '波段條件達標'),
        reasons: []
      };
    }

    const waitReason = mrLocked
      ? '等大盤急跌再買'
      : `分數未滿 ${minPurity} 分`;
    return {
      tier: 1,
      cls: 'warn',
      displayScore: hzScore,
      shortBadge: '🟡 先觀察',
      shortReason: waitReason,
      reasons: [waitReason]
    };
  }

  function renderSectorFunnel() {
    const leaderOnly = document.getElementById('filter-leader-only')?.checked ?? true;
    const greenOnly = document.getElementById('filter-green-only')?.checked ?? false;
    const tier = state.liquidityTier || 'all';
    const mrUnlocked = isPanicRegimeUnlocked();
    const mrPill = document.getElementById('mr-regime-pill');
    if (mrPill) {
      mrPill.textContent = mrUnlocked ? '🛡️ 大盤急跌！超跌撿便宜已開放' : '🛡️ 超跌撿便宜待機中（大盤大跌才開）';
      mrPill.className = mrUnlocked ? 'wr-pill danger' : 'wr-pill';
    }

    const tierPool = state.radarCandidates.filter(c => matchesLiquidityTier(c, tier));
    const evaluated = tierPool.map(c => {
      const evalInfo = evaluateCandidatePlaybooks(c);
      const light = classifyStockLight(c, evalInfo, state.horizon);
      const inSwing = belongsToHorizon(c, evalInfo, 'swing');
      const inShort = belongsToHorizon(c, evalInfo, 'short');
      return { cand: c, evalInfo, light, inSwing, inShort };
    });

    const swingCount = evaluated.filter(e => e.inSwing).length;
    const shortCount = evaluated.filter(e => e.inShort).length;
    const setCnt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
    setCnt('cnt-horizon-swing', swingCount);
    setCnt('cnt-horizon-short', shortCount);

    const counts = { ALL: 0, BO: 0, PB: 0, PEAD: 0, MR: 0 };
    evaluated.forEach(({ cand, evalInfo }) => {
      const passLeader = !leaderOnly || (cand.sectorCount >= 2 && cand.rsRank <= 2) || evalInfo.tags.includes('PEAD') || evalInfo.tags.includes('MR');
      if (passLeader) counts.ALL++;
      if (evalInfo.tags.includes('BO')) counts.BO++;
      if (evalInfo.tags.includes('PB')) counts.PB++;
      if (evalInfo.tags.includes('PEAD')) counts.PEAD++;
      if (evalInfo.tags.includes('MR')) counts.MR++;
    });
    setCnt('pb-cnt-all', counts.ALL);
    setCnt('pb-cnt-bo', counts.BO);
    setCnt('pb-cnt-pb', counts.PB);
    setCnt('pb-cnt-pead', counts.PEAD);
    setCnt('pb-cnt-mr', counts.MR);

    const activeF = state.activePlaybookFilter || 'ALL';
    const isShort = state.horizon === 'short';
    let rows = evaluated.filter(({ cand, evalInfo, light, inSwing, inShort }) => {
      if (activeF !== 'ALL') {
        if (!evalInfo.tags.includes(activeF)) return false;
      } else {
        if (isShort ? !inShort : !inSwing) return false;
      }
      if (greenOnly && light.tier !== 0) return false;
      return true;
    });

    rows.sort((a, b) => a.light.tier - b.light.tier || b.light.displayScore - a.light.displayScore);
    const greenCount = rows.filter(r => r.light.tier === 0).length;

    const tierLabelMap = { all: '全部資金', large: '🐋 大資金 ≥3億', standard: '⚖️ 標準 ≥1.5億', active: '⚡ 中小 0.5~3億' };
    state.visibleFunnelCodes = rows.map(({ cand }) => cand.code);
    document.getElementById('sector-funnel-body').innerHTML = rows.length
      ? rows.map(({ cand: c, light }) => {
          const isSel = c.code === state.selectedQuickCode;
          const scoreCls = light.cls === 'ok' ? 'text-up' : light.cls === 'danger' ? 'text-down' : 'text-amber';
          const tvTxt = Number.isFinite(Number(c.turnoverYi)) && Number(c.turnoverYi) > 0 ? `・${Number(c.turnoverYi).toFixed(1)}億` : '';
          return `
            <tr data-funnel-code="${c.code}" data-row-code="${c.code}" class="zen-row-click ${isSel ? 'row-selected' : ''}">
              <td><strong>${c.code}</strong> ${c.name}<div style="font-size:10px;color:#94a3b8;">${c.sector}${tvTxt}</div></td>
              <td><span class="ps-light-dot ${light.cls}">${light.shortBadge}</span><div style="font-size:10px;color:#cbd5e1;margin-top:3px;">${light.shortReason}</div></td>
              <td class="text-right font-bold ${scoreCls}">${light.displayScore} 分</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="3" class="text-center text-muted" style="padding:16px;">「${tierLabelMap[tier]}」目前沒有符合的${isShort ? '短線' : '波段'}股票（可點下方「↻ 掃描此資金層級」抓取最新排行）</td></tr>`;

    state.lastPlaybookCounts = counts;
    state.lastGreenCount = greenCount;
    updateDailyCommandBanner();
  }

  function renderQuickOrderCard(code) {
    const cand = state.radarCandidates.find(c => c.code === code) || state.radarCandidates[0];
    if (!cand) return;
    state.selectedQuickCode = cand.code;
    const isShort = state.horizon === 'short';
    const evalInfo = evaluateCandidatePlaybooks(cand);
    const light = classifyStockLight(cand, evalInfo);
    const tdccDiff = evalInfo.tdccDiff;
    const pb = evalInfo.primary;

    const equity = Math.max(10000, Number(document.getElementById('kelly-equity').value) || 3000000);
    const peakEq = Math.max(equity, Number(document.getElementById('kelly-peak-equity').value) || equity);
    const ddPct = peakEq > 0 ? ((equity - peakEq) / peakEq) * 100 : 0;
    const brakeMult = ddPct <= -10 ? 0.25 : ddPct <= -5 ? 0.5 : 1.0;
    const riskPct = (Number(document.getElementById('kelly-risk-pct').value) || 1.5) / 100;
    const stopMult = Math.max(0.2, Number(document.getElementById('kelly-stop-mult').value) || 1.4);
    const kFrac = Number(document.getElementById('kelly-fraction').value) || 0.5;
    const W = Math.min(0.99, Math.max(0.01, (Number(document.getElementById('kelly-winrate').value) || 56) / 100));
    const R = Math.max(0.1, Number(document.getElementById('kelly-rr').value) || 1.85);

    const entry = alignTwseTick(cand.price, 'round');
    const tick = getTwseTickSize(entry);
    let rawStop = entry - evalInfo.atr * stopMult;
    let targetR = 2.0;
    let pbLabel = isShort ? '⚡ 短線 1~5天' : '🌊 波段 1~4週';
    let tpLabel = isShort ? '短線先賣目標' : '賺到這先賣一半';

    if (isShort) {
      // Short-term: tighter stop (0.9 ATR or intraday/open low) & faster 1.5R target
      const tightAtrStop = entry - evalInfo.atr * 0.9;
      const lowSupport = evalInfo.lowP ? evalInfo.lowP * 0.992 : tightAtrStop;
      rawStop = Math.max(tightAtrStop, Math.min(entry - tick, lowSupport));
      targetR = 1.5;
      pbLabel = pb === 'PEAD' ? '⚡ 短線・跳空快打' : pb === 'MR' ? '⚡ 短線・急跌反彈' : '⚡ 短線・動能快打';
    } else {
      if (pb === 'PB') {
        const ma20Stop = evalInfo.ma20 ? evalInfo.ma20 * 0.985 : entry - evalInfo.atr * 1.1;
        rawStop = Math.min(ma20Stop, entry - evalInfo.atr * 1.1);
        targetR = 2.5;
        pbLabel = '🌊 波段・拉回買點';
      } else if (pb === 'PEAD') {
        const gapLow = Math.min(evalInfo.openP || entry, evalInfo.lowP || entry) * 0.992;
        rawStop = Math.min(gapLow, entry - evalInfo.atr * 1.0);
        targetR = 2.5;
        pbLabel = '🌊 波段・業績爆發';
      } else {
        pbLabel = '🌊 波段・剛起漲';
      }
    }

    const stop = alignTwseTick(Math.max(tick, Math.min(entry - tick, rawStop)), 'floor');
    const tpTarget = alignTwseTick(entry + (entry - stop) * targetR, 'ceil');
    const slipTicks = estimateLiquiditySlippageTicks(cand.turnoverYi);
    const worstStopExec = alignTwseTick(Math.max(tick, stop - tick * slipTicks), 'floor');
    const riskPerShare = Math.max(tick, entry - worstStopExec);

    // v8.7 Portfolio Heat (6% total cap) & Same-Sector (>35%) Guard
    const heatPre = computePortfolioHeatAndSector(equity, cand, 0);
    const effRiskPct = Math.min(riskPct * brakeMult, heatPre.remainingHeatPct / 100);
    const appliedKellyPct = Math.max(0, Math.min(0.35, (W - (1 - W) / R) * kFrac * brakeMult));
    let rawShares = Math.max(0, Math.min(Math.floor((equity * effRiskPct) / riskPerShare), Math.floor((equity * appliedKellyPct) / entry)));
    const heatPost = computePortfolioHeatAndSector(equity, cand, rawShares * entry);
    if (heatPost.isSectorOverweight) rawShares = Math.floor(rawShares * 0.5);
    const shares = heatPre.heatPct >= heatPre.maxHeatPct ? 0 : rawShares;
    const lots = Math.floor(shares / 1000), odd = shares % 1000;
    const costInfo = shares > 0 ? calcTwseTradeCost(entry, worstStopExec, shares, 0.28, 0.003) : { netPnl: 0 };

    const vwapLimitPct = isShort ? 2.5 : 3.0;
    const vwapDevPct = (cand.vwap && cand.vwap > 0) ? ((cand.price - cand.vwap) / cand.vwap) * 100 : null;
    const vwapLimitPrice = (cand.vwap && cand.vwap > 0) ? alignTwseTick(cand.vwap * 1.015, 'floor') : null;

    document.getElementById('qo-title').textContent = `${cand.code} ${cand.name}`;
    const pbPill = document.getElementById('qo-playbook-pill');
    if (pbPill) {
      pbPill.textContent = pbLabel;
      pbPill.className = isShort ? 'wr-pill warn' : 'wr-pill ok';
    }
    const tpLblEl = document.getElementById('qo-tp-lbl');
    if (tpLblEl) tpLblEl.textContent = tpLabel;

    const ruleEl = document.getElementById('qo-horizon-rule');
    if (ruleEl) {
      ruleEl.className = isShort ? 'horizon-rule-bar short' : 'horizon-rule-bar';
      ruleEl.textContent = isShort
        ? '⚡ 短線紀律：守短線停損價，若 3 個交易日沒創高就換股，絕不把短線套成波段。'
        : '🌊 波段紀律：守月線／停損價，賺到目標先賣一半，剩餘停損拉到成本保本價抱波段。';
    }

    document.getElementById('qo-entry').textContent = `NT$${entry.toFixed(2)}`;
    document.getElementById('qo-stop').textContent = `NT$${stop.toFixed(2)}`;
    document.getElementById('qo-tp2r').textContent = `NT$${tpTarget.toFixed(2)}`;
    document.getElementById('qo-shares').textContent = shares > 0 ? `${lots} 張 ${odd > 0 ? `+ ${odd}股` : ''}` : '0 張（先停手）';
    document.getElementById('qo-maxloss').textContent = fmtNT(costInfo.netPnl);

    // Big Verdict Banner
    const psBanner = document.getElementById('ps-verdict-banner');
    const pillV = document.getElementById('qo-verdict-pill');
    const reasonEl = document.getElementById('qo-reason-txt');
    const minPurity = state.lastOvernightDanger ? 85 : 72;

    if (heatPre.heatPct >= heatPre.maxHeatPct) {
      if (psBanner) psBanner.className = 'ps-banner danger';
      pillV.textContent = '🔴 風險額度已滿，先別買！';
      pillV.className = 'ps-banner-title mt-2 text-down';
      if (reasonEl) reasonEl.textContent = '目前持股總風險已達 6% 上限，先顧好現有持股。';
    } else if (light.tier === 2) {
      if (psBanner) psBanner.className = 'ps-banner danger';
      pillV.textContent = '🔴 危險！先不要買這檔';
      pillV.className = 'ps-banner-title mt-2 text-down';
      const extraLimit = vwapDevPct !== null && vwapDevPct > vwapLimitPct ? `（等拉回 ${vwapLimitPrice} 元再看）` : '';
      if (reasonEl) reasonEl.textContent = `原因：${light.reasons.join('、')}${extraLimit}`;
    } else if (light.tier === 0) {
      if (psBanner) psBanner.className = 'ps-banner';
      pillV.textContent = isShort ? '🟢 短線狀況好，可以快打！' : '🟢 波段狀況好，可以買！';
      pillV.className = 'ps-banner-title mt-2 text-up';
      if (reasonEl) reasonEl.textContent = `${light.displayScore} 分（${light.shortReason}），照下方 3 個數字掛單並設停損即可。`;
    } else {
      if (psBanner) psBanner.className = 'ps-banner warn';
      pillV.textContent = '🟡 先觀望，還不是最好買點';
      pillV.className = 'ps-banner-title mt-2 text-amber';
      if (reasonEl) reasonEl.textContent = `目前 ${light.displayScore} 分（${light.shortReason}，建議 ${minPurity} 分以上再出手）。`;
    }

    // Compact 4-Pill Health Strip
    const setPill = (boxId, txtId, cls, text) => {
      const b = document.getElementById(boxId);
      const t = document.getElementById(txtId);
      if (b) b.className = `ps-pill-item ${cls}`.trim();
      if (t) t.textContent = text;
    };

    if (tdccDiff === null) {
      setPill('ps-chk-big', 'ps-chk-big-txt', '', '⚪ 無大戶週資料');
    } else if (tdccDiff >= 0.1) {
      setPill('ps-chk-big', 'ps-chk-big-txt', 'ok', `✅ 大戶在買 (+${tdccDiff.toFixed(2)}%)`);
    } else if (tdccDiff <= -0.5) {
      setPill('ps-chk-big', 'ps-chk-big-txt', 'danger', `❌ 大戶偷賣 (${tdccDiff.toFixed(2)}%)`);
    } else {
      setPill('ps-chk-big', 'ps-chk-big-txt', 'warn', `🟡 大戶持平 (${tdccDiff >= 0 ? '+' : ''}${tdccDiff.toFixed(2)}%)`);
    }

    const cachedBranch = state.branchCache[cand.code];
    const dtLimit = isShort ? 22 : 25;
    if (cachedBranch && (Date.now() - (cachedBranch.ts || 0)) < 86400000) {
      if (cachedBranch.dtPct >= dtLimit) setPill('ps-chk-dt', 'ps-chk-dt-txt', 'danger', `❌ 隔日沖過重 (${cachedBranch.dtPct.toFixed(0)}%)`);
      else if (cachedBranch.purity >= 72) setPill('ps-chk-dt', 'ps-chk-dt-txt', 'ok', `✅ 無隔日沖 (${cachedBranch.dtPct.toFixed(0)}%)`);
      else setPill('ps-chk-dt', 'ps-chk-dt-txt', 'warn', `🟡 隔日沖普通 (${cachedBranch.dtPct.toFixed(0)}%)`);
    } else if (cand.purity >= 72) {
      setPill('ps-chk-dt', 'ps-chk-dt-txt', 'ok', `✅ 籌碼乾淨 (${cand.purity}分)`);
    } else if (cand.purity < 50) {
      setPill('ps-chk-dt', 'ps-chk-dt-txt', 'danger', `❌ 籌碼太亂 (${cand.purity}分)`);
    } else {
      setPill('ps-chk-dt', 'ps-chk-dt-txt', 'warn', `🟡 籌碼普通 (${cand.purity}分)`);
    }

    if (vwapDevPct !== null && vwapDevPct > vwapLimitPct) {
      setPill('ps-chk-price', 'ps-chk-price-txt', 'danger', `❌ 太貴別追 (改掛 ${vwapLimitPrice})`);
    } else if (vwapDevPct !== null) {
      setPill('ps-chk-price', 'ps-chk-price-txt', 'ok', `✅ 價格合理 (${vwapDevPct >= 0 ? '+' : ''}${vwapDevPct.toFixed(1)}%)`);
    } else if (slipTicks >= 2) {
      setPill('ps-chk-price', 'ps-chk-price-txt', 'warn', '🟡 量偏小・用限價買');
    } else {
      setPill('ps-chk-price', 'ps-chk-price-txt', 'ok', '✅ 價格合理・好買賣');
    }

    if (heatPre.heatPct >= heatPre.maxHeatPct) {
      setPill('ps-chk-risk', 'ps-chk-risk-txt', 'danger', `❌ 風險滿載 (${heatPre.heatPct.toFixed(1)}%/6%)`);
    } else if (heatPost.isSectorOverweight) {
      setPill('ps-chk-risk', 'ps-chk-risk-txt', 'warn', `🟡 同類股減半倉 (${heatPost.sectorPctAfter.toFixed(0)}%)`);
    } else if (heatPre.heatPct >= 4.5) {
      setPill('ps-chk-risk', 'ps-chk-risk-txt', 'warn', `🟡 風險偏高 (${heatPre.heatPct.toFixed(1)}%/6%)`);
    } else {
      setPill('ps-chk-risk', 'ps-chk-risk-txt', 'ok', `✅ 資金安全 (${heatPre.heatPct.toFixed(1)}%/6%)`);
    }

    // Legacy hidden pills synced
    const pillT = document.getElementById('qo-tdcc-pill');
    if (pillT) pillT.textContent = tdccDiff === null ? '無快照' : `大戶 ${tdccDiff >= 0 ? '+' : ''}${tdccDiff.toFixed(2)}%`;
    const heatPill = document.getElementById('qo-heat-pill');
    if (heatPill) heatPill.textContent = `熱度 ${heatPre.heatPct.toFixed(1)}%/6%`;
    const vwapPill = document.getElementById('qo-vwap-pill');
    if (vwapPill) vwapPill.textContent = vwapDevPct === null ? `滑價 ${slipTicks}T` : `VWAP ${vwapDevPct.toFixed(1)}%`;

    const fpEl = document.getElementById('qo-fill-price');
    const flEl = document.getElementById('qo-fill-lots');
    if (fpEl) fpEl.value = entry.toFixed(2);
    if (flEl) flEl.value = Math.max(1, lots);

    state.lastQuickPlan = { code: cand.code, name: cand.name, sector: cand.sector, entry, stop, tpTarget, lots, odd, pbLabel };
    state.lastQuickOrderMemo = `[${pbLabel}] ${cand.code} ${cand.name}｜買進 ${entry}｜停損 ${stop}｜目標 ${tpTarget}｜建議 ${lots}張${odd > 0 ? '+' + odd + '股' : ''}｜最多賠 ${fmtNT(costInfo.netPnl)}`;
    autoFetchBranchPurityForQuickOrder(cand.code);
  }

  function updateDailyCommandBanner() {
    const banner = document.getElementById('daily-cmd-banner');
    const txt = document.getElementById('daily-cmd-text');
    if (!banner || !txt) return;
    const greenCnt = state.lastGreenCount || 0;
    const hName = state.horizon === 'short' ? '短線' : '波段';
    banner.className = state.lastOvernightDanger ? 'cmd-banner danger' : 'cmd-banner';
    const eqNow = Math.max(10000, Number(document.getElementById('kelly-equity')?.value) || 3000000);
    const heatNow = computePortfolioHeatAndSector(eqNow).heatPct;
    const riskSafeTxt = heatNow >= 6
      ? '⚠️ 風險已滿，暫停買新股'
      : heatNow >= 4.5
        ? `🟡 風險接近上限 (${heatNow.toFixed(1)}%/6%)`
        : `資金安全 (${heatNow.toFixed(1)}%/6%)`;
    const hedgeTxt = state.lastHedgeSummary.tmf > 0 ? `建議空 ${state.lastHedgeSummary.tmf} 口微台` : '免期貨避險';
    if (state.lastOvernightDanger) {
      txt.textContent = `⛈️ 今天大盤偏弱！${hName}有 ${greenCnt} 檔 🟢 可買（85分以上）｜${riskSafeTxt}｜${hedgeTxt}`;
    } else {
      txt.textContent = `☀️ 今天盤勢正常｜${hName}有 ${greenCnt} 檔 🟢 可以買｜${riskSafeTxt}｜${hedgeTxt}`;
    }
  }

  function setUiMode(mode) {
    state.uiMode = mode;
    const isWeekday = mode === 'weekday';
    document.body.classList.toggle('simple-mode', isWeekday);
    document.getElementById('btn-mode-weekday').classList.toggle('active', isWeekday);
    document.getElementById('btn-mode-weekend').classList.toggle('active', !isWeekday);
    document.getElementById('wr-tabs-bar').classList.toggle('weekday-mode', isWeekday);
    document.querySelectorAll('[data-weekend-only="1"]').forEach(el => el.classList.toggle('hidden', isWeekday));
    document.getElementById('btn-cmd-toggle-lab').textContent = isWeekday ? '展開專業模式' : '切回極簡看盤';
    const advDrawer = document.getElementById('radar-advanced-drawer');
    const advBtn = document.getElementById('btn-toggle-adv-drawer');
    if (advDrawer && advBtn) {
      advDrawer.classList.toggle('hidden', isWeekday);
      advBtn.textContent = isWeekday
        ? '▶ 展開盤前詳細數據（美股夜盤・08:55 競價・5 日因子歸因）'
        : '▼ 收合盤前詳細數據';
      if (!isWeekday) renderFactorAttribution();
    }
    if (isWeekday && (state.activeTab === 'tab-backtest' || state.activeTab === 'tab-mae' || state.activeTab === 'tab-chip')) {
      document.querySelector('[data-tab="tab-radar"]').click();
    }
  }

  function renderFactorAttribution() {
    drawBarChart('chart-factor-attr',
      state.factorStats.map(f => f.name),
      [{ data: state.factorStats.map(f => f.winRate), colors: state.factorStats.map(f => f.winRate >= 60 ? '#10b981' : f.winRate < 45 ? '#f43f5e' : '#f59e0b') }],
      true
    );
    const best = [...state.factorStats].sort((a, b) => b.winRate - a.winRate)[0];
    const decayed = state.factorStats.filter(f => f.winRate < 45);
    document.getElementById('factor-style-tip').textContent =
      `目前最強因子：${best.name}（勝率 ${best.winRate}%）。` +
      (decayed.length ? `${decayed.map(d => d.name).join('、')} 已跌破 45% 警戒線，建議暫降權重並以行為指紋為主。` : '所有追蹤因子皆維持健康水準。');
  }

  // ==================== MODULE #2: CHIP FINGERPRINT ====================
  function isDayTraderBranch(name) {
    const n = String(name || '').toLowerCase();
    return state.blacklist.some(b => n.includes(b.toLowerCase()));
  }

  function loadChipPreset(code) {
    const preset = state.chipPresets[code] || state.chipPresets['2330'];
    state.currentChipCode = code;
    state.currentChipData = {
      name: preset.name, price: preset.price, atr: preset.atr, totalVolume: preset.totalVolume,
      branches: preset.branches.map(b => ({ ...b }))
    };
    document.getElementById('chip-custom-code').value = code;
    document.getElementById('chip-vcp-ratio').value = preset.vcpRatio ?? 0.62;
    document.getElementById('chip-vol-dry').value = preset.volDry ?? 52;
    document.getElementById('chip-cb-lock').checked = Boolean(preset.cbLock);
    const tdcc = state.tdccMap[code];
    document.getElementById('chip-tdcc-diff').value = (tdcc && typeof tdcc.big400Diff === 'number') ? tdcc.big400Diff : 0;
    renderBlacklist();
    computeAndRenderChip();
  }

  function renderBlacklist() {
    document.getElementById('blacklist-count').textContent = `${state.blacklist.length} 家`;
    document.getElementById('blacklist-tags').innerHTML = state.blacklist.map((b, i) => `
      <span class="bl-tag">${b}<button data-rm-bl="${i}" type="button">&times;</button></span>
    `).join('');
  }

  function computeAndRenderChip() {
    const t0 = performance.now();
    const d = state.currentChipData;
    if (!d) return;

    const vcpRatio = Number(document.getElementById('chip-vcp-ratio').value) || 0.7;
    const volDry = Number(document.getElementById('chip-vol-dry').value) || 60;
    const cbLock = document.getElementById('chip-cb-lock').checked;

    let totalTopBuy = 0, dtBuy = 0, keyBuy = 0, keyNet = 0, maxStreak = 0, normalBuy = 0, goldCount = 0;
    const enriched = d.branches.map((b, idx) => {
      const net = (Number(b.buy) || 0) - (Number(b.sell) || 0);
      const churn = Number.isFinite(Number(b.churnRate)) ? Number(b.churnRate) : 35;
      const win5 = Number.isFinite(Number(b.winRate5d)) ? Number(b.winRate5d) : 55;
      const isDynamicDT = churn >= 70;
      const isDT = isDayTraderBranch(b.name) || isDynamicDT;
      const isGold = !isDT && win5 >= 68 && churn < 35;
      if (isGold) goldCount++;

      totalTopBuy += Math.max(0, Number(b.buy) || 0);
      if (isDT) dtBuy += Math.max(0, Number(b.buy) || 0);
      else if (b.isKey || isGold) {
        keyBuy += Math.max(0, Number(b.buy) || 0);
        keyNet += net;
        if ((b.streak || 0) > maxStreak) maxStreak = b.streak;
      } else normalBuy += Math.max(0, Number(b.buy) || 0);
      return { ...b, idx, net, churn, win5, isDT, isDynamicDT, isGold };
    });

    const dtRatioPct = totalTopBuy > 0 ? (dtBuy / totalTopBuy) * 100 : 0;
    const keySharePct = totalTopBuy > 0 ? (keyBuy / totalTopBuy) * 100 : 0;
    const top5Net = [...enriched].sort((a, b) => b.net - a.net).slice(0, 5).reduce((s, x) => s + Math.max(0, x.net), 0);
    const top5ConcPct = d.totalVolume > 0 ? Math.min(100, (top5Net / d.totalVolume) * 100) : 0;

    const tdccDiff = Number(document.getElementById('chip-tdcc-diff').value) || 0;
    const tdccAdj = tdccDiff >= 0.5 ? 8 : (tdccDiff >= 0.1 ? 4 : (tdccDiff <= -0.5 ? -12 : 0));
    const isVcpReady = vcpRatio <= 0.65 && volDry <= 55;
    let score = 46 + (keySharePct * 0.52) + Math.min(18, maxStreak * 3.0) + Math.min(12, goldCount * 4) + Math.min(14, top5ConcPct * 0.35) + (isVcpReady ? 8 : 0) + tdccAdj + (cbLock ? -18 : 0) - (dtRatioPct * 1.15);
    if (dtRatioPct >= 25) score = Math.min(score, 44);
    if (cbLock) score = Math.min(score, 58);
    score = Math.max(0, Math.min(100, Math.round(score)));

    document.getElementById('kpi-purity').textContent = `${score} / 100`;
    document.getElementById('kpi-purity-verdict').textContent = score >= 72 ? '純波段主力控盤' : score >= 50 ? '中性觀察' : '隔日沖污染（禁追高）';
    document.getElementById('badge-chip-score').textContent = `${score}分`;
    document.getElementById('kpi-dt-ratio').textContent = `${dtRatioPct.toFixed(1)}%`;
    document.getElementById('kpi-dt-verdict').textContent = dtRatioPct >= 25 ? '⚠ 隔日沖超標！' : '✓ 佔比健康';
    document.getElementById('kpi-key-net').textContent = `${keyNet >= 0 ? '+' : ''}${keyNet.toLocaleString()} 張`;
    document.getElementById('kpi-key-days').textContent = `最長連買 ${maxStreak} 日`;
    document.getElementById('kpi-top5-conc').textContent = `${top5ConcPct.toFixed(1)}%`;

    const vcpBadge = document.getElementById('vcp-status-badge');
    if (cbLock) { vcpBadge.textContent = '⚠ CB 假軋空（強制降評）'; vcpBadge.className = 'wr-pill danger'; }
    else if (tdccDiff <= -0.5) { vcpBadge.textContent = `⚠ 400張大戶週減 ${tdccDiff.toFixed(2)}%（-12分）`; vcpBadge.className = 'wr-pill danger'; }
    else if (isVcpReady && dtRatioPct < 25) { vcpBadge.textContent = `★ A+ 黃金買點 (VCP ${vcpRatio.toFixed(2)}｜大戶 ${tdccDiff >= 0 ? '+' : ''}${tdccDiff.toFixed(2)}%)`; vcpBadge.className = 'wr-pill ok'; }
    else { vcpBadge.textContent = `VCP ${vcpRatio.toFixed(2)}｜400張大戶 ${tdccDiff >= 0 ? '+' : ''}${tdccDiff.toFixed(2)}%`; vcpBadge.className = 'wr-pill warn'; }

    const box = document.getElementById('chip-tactical-box');
    const gapTrap = alignTwseTick(d.price * 1.03, 'ceil');
    const lowCatch = alignTwseTick(d.price * 0.985, 'floor');
    if (dtRatioPct >= 25) {
      box.className = 'panel panel-rose';
      document.getElementById('chip-tactical-title').textContent = `【隔日沖反殺警報】${state.currentChipCode} ${d.name} — 嚴禁市價追高`;
      document.getElementById('chip-tactical-desc').textContent = `隔日沖佔比 ${dtRatioPct.toFixed(1)}%。若明日跳空高於 NT$${gapTrap} 易遇早盤倒貨；欲低接請等 10:00 後量縮守穩 NT$${lowCatch} 再評估。`;
    } else {
      box.className = 'panel panel-sky';
      document.getElementById('chip-tactical-title').textContent = `【波段籌碼指令】${state.currentChipCode} ${d.name}（純度 ${score} 分）`;
      document.getElementById('chip-tactical-desc').textContent = `關鍵／金牌分點淨買超 +${keyNet.toLocaleString()} 張（連買 ${maxStreak} 日），可直接送入 #1 回測驗證與 #7 依 ATR ${d.atr} 元計算凱利下單張數。`;
    }

    document.getElementById('chip-table-body').innerHTML = enriched.map(b => `
      <tr>
        <td>${b.name}</td>
        <td class="text-right">${Number(b.buy).toLocaleString()}</td>
        <td class="text-right">${Number(b.sell).toLocaleString()}</td>
        <td class="text-right font-bold ${b.net >= 0 ? 'text-up' : 'text-down'}">${b.net >= 0 ? '+' : ''}${b.net.toLocaleString()}</td>
        <td class="text-right ${b.churn >= 70 ? 'text-up font-bold' : 'text-muted'}">${b.churn}%</td>
        <td class="text-right ${b.win5 >= 68 ? 'text-amber font-bold' : 'text-muted'}">${b.win5}%</td>
        <td class="text-center">
          ${b.isDT
            ? `<span class="wr-pill danger">${b.isDynamicDT ? '動態隔日沖' : '隔日沖'}</span>`
            : b.isGold
              ? `<button data-toggle-key="${b.idx}" type="button" class="btn btn-amber btn-sm">🏆 金牌主力</button>`
              : `<button data-toggle-key="${b.idx}" type="button" class="btn btn-sm">${b.isKey ? '★ 關鍵' : '一般'}</button>`
          }
        </td>
      </tr>
    `).join('');

    drawDoughnutChart('chart-chip-breakdown', [
      { label: '關鍵/金牌主力', value: keyBuy, color: '#38bdf8' },
      { label: '隔日沖指紋', value: dtBuy, color: '#f43f5e' },
      { label: '一般分點', value: normalBuy, color: '#475569' }
    ]);
    updateExecTime(performance.now() - t0);
  }

  // ==================== MODULE #1: WALK-FORWARD + 5,000x MONTE CARLO ====================
  function enrichBacktestBars(bars) {
    let avgGain = 0, avgLoss = 0;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      b.ma10 = b.close;
      b.ma20 = b.close;
      b.vol = Math.max(1, Number(b.vol) || 1000);
      b.volRatio = 1.0;
      b.rsi14 = 50;
      const prevC = i > 0 ? bars[i - 1].close : b.open;
      b.gapPct = prevC > 0 ? ((b.open - prevC) / prevC) * 100 : 0;

      if (i >= 5) {
        let vs = 0;
        for (let k = i - 5; k < i; k++) vs += bars[k].vol;
        b.volRatio = vs > 0 ? b.vol / (vs / 5) : 1.0;
      }
      if (i >= 9) { let s = 0; for (let k = i - 9; k <= i; k++) s += bars[k].close; b.ma10 = s / 10; }
      if (i >= 19) { let s = 0; for (let k = i - 19; k <= i; k++) s += bars[k].close; b.ma20 = s / 20; }
      if (i >= 59) {
        let s = 0; for (let k = i - 59; k <= i; k++) s += bars[k].bench;
        b.benchMa60 = s / 60;
        const slope = (b.benchMa60 - bars[i - 10].benchMa60) / bars[i - 10].benchMa60;
        b.regime = (b.bench > b.benchMa60 * 1.015 && slope > 0.002) ? 'bull'
          : (b.bench < b.benchMa60 * 0.985 && slope < -0.002) ? 'bear' : 'sideways';
      }
      if (i > 0) {
        const chg = b.close - prevC;
        const g = chg > 0 ? chg : 0;
        const l = chg < 0 ? -chg : 0;
        if (i <= 14) {
          avgGain += g / 14;
          avgLoss += l / 14;
          if (i === 14) b.rsi14 = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
        } else {
          avgGain = (avgGain * 13 + g) / 14;
          avgLoss = (avgLoss * 13 + l) / 14;
          b.rsi14 = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
        }
      }
      const tr = Math.max(b.high - b.low, Math.abs(b.high - prevC), Math.abs(b.low - prevC));
      b.atr = i === 0 ? tr : (bars[i - 1].atr * 13 + tr) / 14;
    }
    return bars;
  }

  function generateCalibratedSeries(code) {
    const configs = {
      '2330': { seed: 23302026, startPrice: 560, drift: 0.00095, vol: 0.0175 },
      '3017': { seed: 30172026, startPrice: 310, drift: 0.00115, vol: 0.0285 },
      '2603': { seed: 26032026, startPrice: 135, drift: 0.00045, vol: 0.0245 }
    };
    const cfg = configs[code] || configs['2330'];
    const rng = mulberry32(cfg.seed);
    const N = 750, bars = [];
    let price = cfg.startPrice, bench = 21500;
    const baseDate = new Date('2023-12-01');

    for (let i = 0; i < N; i++) {
      const cycle = Math.sin(i / 85) * 0.0012 + Math.cos(i / 170) * 0.0007;
      const u1 = Math.max(1e-6, rng()), u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const bz = 0.65 * z + 0.75 * (rng() - 0.5) * 2;

      const smartFlow = Math.sin((i + 5) / 22);
      const purity = Math.max(15, Math.min(98, Math.round(58 + smartFlow * 22 + (rng() - 0.5) * 26)));
      const dtPct = Math.max(2, Math.min(65, Math.round(20 - smartFlow * 9 + (rng() - 0.45) * 24)));
      const prevPurity = i > 0 ? bars[i - 1].purity : 50;
      const prevDt = i > 0 ? bars[i - 1].dtPct : 20;
      const smartEdge = (prevPurity >= 68 && prevDt <= 25) ? 0.0055 : (prevDt >= 30 ? -0.0042 : 0);

      // Inject periodic realistic monthly revenue gap days (every ~21 trading days)
      const isRevDay = i > 25 && i % 21 === 0 && rng() > 0.65;
      const gapJump = isRevDay ? (0.022 + rng() * 0.025) : ((prevDt >= 30 ? 0.009 : 0) + (rng() - 0.5) * 0.006);
      const dailyRet = cfg.drift + cycle + smartEdge + z * cfg.vol + (isRevDay ? gapJump * 0.85 : 0);
      const open = alignTwseTick(price * (1 + gapJump));
      const close = alignTwseTick(Math.max(10, price * (1 + dailyRet)));
      const intraRange = Math.abs(close - open) + price * cfg.vol * (0.4 + rng() * 0.85);
      const high = alignTwseTick(Math.max(open, close) + intraRange * rng() * 0.6);
      const low = alignTwseTick(Math.max(1, Math.min(open, close) - intraRange * rng() * 0.6));
      const baseVol = 15000 * (isRevDay ? (1.55 + rng() * 0.9) : (Math.abs(dailyRet) < cfg.vol * 0.45 ? (0.42 + rng() * 0.25) : (0.8 + rng() * 0.9)));
      bench = Math.max(12000, bench * (1 + 0.00055 + cycle * 0.8 + bz * 0.011));
      const dateStr = new Date(baseDate.getTime() + i * 86400000 * 1.45).toISOString().slice(0, 10);
      bars.push({ date: dateStr, open, high, low, close, vol: Math.round(baseVol), bench, purity, dtPct, ma10: close, ma20: close, benchMa60: bench, atr: 1, regime: 'sideways' });
      price = close;
    }

    return enrichBacktestBars(bars);
  }

  function runBacktestSegment(bars, params) {
    let cash = params.capital, pos = null, totalFrictionCost = 0;
    const equityCurve = [], trades = [], dailyReturns = [];
    const pb = params.playbook || 'BO';

    for (let i = 20; i < bars.length - 1; i++) {
      const b = bars[i], next = bars[i + 1];
      if (pos) {
        pos.daysHeld++;
        if (b.low < pos.minLow) pos.minLow = b.low;
        if (b.high > pos.maxHigh) pos.maxHigh = b.high;
        const trail = alignTwseTick(pos.maxHigh - pos.entryAtr * params.trailAtr, 'floor');
        if (trail > pos.stopPrice) pos.stopPrice = trail;

        let rawExit = null;
        if (b.low <= pos.stopPrice) rawExit = Math.min(b.open, pos.stopPrice);
        else if (pos.targetPrice && b.high >= pos.targetPrice) rawExit = Math.max(b.open, pos.targetPrice);
        else if (pos.daysHeld >= pos.maxHold) rawExit = b.close;

        if (rawExit !== null) {
          const tick = getTwseTickSize(rawExit);
          const execExit = alignTwseTick(Math.max(tick, rawExit - tick * params.slipTicks), 'floor');
          const res = calcTwseTradeCost(pos.entryPrice, execExit, pos.shares, params.feeDiscount, params.taxRate);
          cash += (pos.entryPrice * pos.shares) + res.netPnl;
          totalFrictionCost += res.totalCost;
          trades.push({
            date: pos.entryDate, symbol: params.dataset, entry: pos.entryPrice, exit: execExit,
            lowDuringHold: pos.minLow, highDuringHold: pos.maxHigh, atr: pos.entryAtr,
            shares: pos.shares, pnl: res.netPnl, retPct: res.netRetPct, regime: pos.regime
          });
          pos = null;
        }
      } else if (next) {
        let signal = false;
        if (pb === 'BO') {
          signal = b.purity >= params.purityMin && b.dtPct <= params.dtMax && b.close > b.ma20;
        } else if (pb === 'PB') {
          signal = b.ma10 >= b.ma20 * 0.995 && b.close >= b.ma20 * 0.985 && b.close <= b.ma10 * 1.025
            && b.volRatio <= 0.70 && b.purity >= Math.max(55, params.purityMin - 8) && b.dtPct <= params.dtMax;
        } else if (pb === 'PEAD') {
          signal = b.gapPct >= 2.0 && b.close >= b.open * 0.995 && b.volRatio >= 1.3
            && b.purity >= Math.max(58, params.purityMin - 5) && b.dtPct <= params.dtMax;
        } else if (pb === 'MR') {
          const distMa20 = b.ma20 > 0 ? ((b.close - b.ma20) / b.ma20) * 100 : 0;
          signal = (b.rsi14 <= 32 || distMa20 <= -6.0) && b.purity >= Math.max(55, params.purityMin - 10) && b.dtPct <= params.dtMax;
        }

        if (signal) {
          const tick = getTwseTickSize(next.open);
          const execEntry = alignTwseTick(next.open + tick * params.slipTicks, 'ceil');
          let rawStop = execEntry - b.atr * params.stopAtr;
          let targetPrice = null;
          let maxHold = params.maxHold;
          if (pb === 'PB') {
            rawStop = Math.min(b.ma20 * 0.985, execEntry - b.atr * 1.1);
            targetPrice = alignTwseTick(execEntry + Math.max(tick, execEntry - rawStop) * 2.5, 'ceil');
          } else if (pb === 'PEAD') {
            rawStop = Math.min(Math.min(b.open, b.low) * 0.992, execEntry - b.atr * 1.0);
            targetPrice = alignTwseTick(execEntry + Math.max(tick, execEntry - rawStop) * 2.5, 'ceil');
          } else if (pb === 'MR') {
            rawStop = Math.min(b.low * 0.99, execEntry - b.atr * 1.2);
            targetPrice = alignTwseTick(execEntry + Math.max(tick, execEntry - rawStop) * 1.5, 'ceil');
            maxHold = Math.min(5, params.maxHold);
          }
          const stopPrice = alignTwseTick(Math.max(tick, Math.min(execEntry - tick, rawStop)), 'floor');
          const riskPerShare = Math.max(tick, execEntry - stopPrice);
          const lots = Math.max(1, Math.min(Math.floor((cash * 0.02) / (riskPerShare * 1000)), Math.floor((cash * 0.95) / (execEntry * 1000))));
          const shares = lots * 1000;
          if (shares * execEntry <= cash) {
            cash -= shares * execEntry;
            pos = { entryDate: next.date, entryPrice: execEntry, entryAtr: Math.max(0.5, b.atr), stopPrice, targetPrice, maxHold, shares, minLow: next.low, maxHigh: next.high, daysHeld: 0, regime: b.regime };
          }
        }
      }
      const eq = cash + (pos ? pos.shares * b.close : 0);
      if (equityCurve.length > 0) {
        const prev = equityCurve[equityCurve.length - 1].equity;
        dailyReturns.push(prev > 0 ? (eq - prev) / prev : 0);
      }
      equityCurve.push({ date: b.date, equity: eq, bench: b.bench });
    }

    const finalEq = equityCurve.length ? equityCurve[equityCurve.length - 1].equity : params.capital;
    const totalRetPct = ((finalEq - params.capital) / params.capital) * 100;
    let peak = params.capital, mdd = 0;
    for (const pt of equityCurve) {
      if (pt.equity > peak) peak = pt.equity;
      const dd = peak > 0 ? ((pt.equity - peak) / peak) * 100 : 0;
      if (dd < mdd) mdd = dd;
    }
    const meanR = dailyReturns.length ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length : 0;
    const stdR = dailyReturns.length > 1 ? Math.sqrt(dailyReturns.reduce((s, r) => s + (r - meanR) ** 2, 0) / (dailyReturns.length - 1)) : 0;
    const downR = dailyReturns.filter(r => r < 0);
    const downStd = downR.length > 1 ? Math.sqrt(downR.reduce((s, r) => s + r * r, 0) / downR.length) : 0;
    const sharpe = stdR > 1e-9 ? (meanR / stdR) * Math.sqrt(252) : 0;
    const sortino = downStd > 1e-9 ? (meanR / downStd) * Math.sqrt(252) : 0;
    const wins = trades.filter(t => t.pnl > 0);
    const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
    const gw = wins.reduce((s, t) => s + t.pnl, 0);
    const gl = Math.abs(trades.filter(t => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0));
    const profitFactor = gl > 0 ? gw / gl : (gw > 0 ? 9.99 : 0);
    const expectancyNT = trades.length ? trades.reduce((s, t) => s + t.pnl, 0) / trades.length : 0;
    return { equityCurve, trades, totalRetPct, mdd, sharpe, sortino, winRate, profitFactor, expectancyNT, totalFrictionCost };
  }

  function runMonteCarloBootstrap(trades, initCap) {
    if (!trades || trades.length < 3) return;
    const N_SIM = 5000, nTrades = trades.length, pnls = trades.map(t => t.pnl);
    const rng = mulberry32(99887766 + nTrades);
    const mdds = new Float64Array(N_SIM), streaks = new Int32Array(N_SIM), finals = new Float64Array(N_SIM);
    let ruin25 = 0;

    for (let s = 0; s < N_SIM; s++) {
      let eq = initCap, peak = initCap, maxDD = 0, curL = 0, maxL = 0;
      for (let i = 0; i < nTrades; i++) {
        const p = pnls[Math.floor(rng() * nTrades)];
        eq += p;
        if (p <= 0) { curL++; if (curL > maxL) maxL = curL; } else curL = 0;
        if (eq > peak) peak = eq;
        const dd = peak > 0 ? ((eq - peak) / peak) * 100 : 0;
        if (dd < maxDD) maxDD = dd;
      }
      mdds[s] = maxDD; streaks[s] = maxL; finals[s] = eq;
      if (maxDD <= -25) ruin25++;
    }
    const sMdd = Array.from(mdds).sort((a, b) => a - b);
    const sStreak = Array.from(streaks).sort((a, b) => a - b);
    const sFin = Array.from(finals).sort((a, b) => a - b);

    document.getElementById('mc-mdd-95').textContent = `${sMdd[Math.floor(N_SIM * 0.05)].toFixed(1)}%`;
    document.getElementById('mc-streak-95').textContent = `${sStreak[Math.floor(N_SIM * 0.95)]} 筆`;
    document.getElementById('mc-eq-05').textContent = fmtNT(sFin[Math.floor(N_SIM * 0.05)]);
    document.getElementById('mc-eq-50').textContent = fmtNT(sFin[Math.floor(N_SIM * 0.50)]);
    const rPct = (ruin25 / N_SIM) * 100;
    const badge = document.getElementById('mc-ruin-badge');
    badge.textContent = `重挫 >25% 機率：${rPct.toFixed(1)}%`;
    badge.className = rPct < 5 ? 'wr-pill ok' : 'wr-pill danger';

    const minF = sFin[Math.floor(N_SIM * 0.01)], maxF = sFin[Math.floor(N_SIM * 0.99)];
    const bins = 10, bw = Math.max(1, (maxF - minF) / bins), counts = new Array(bins).fill(0), labels = [], colors = [];
    for (let b = 0; b < bins; b++) {
      const edge = minF + b * bw;
      labels.push(`${(edge / 10000).toFixed(0)}萬`);
      colors.push(edge < initCap ? '#f43f5e' : '#818cf8');
    }
    for (let s = 0; s < N_SIM; s++) counts[Math.min(bins - 1, Math.max(0, Math.floor((finals[s] - minF) / bw)))]++;
    drawBarChart('chart-mc-dist', labels, [{ data: counts, colors }], false);
  }

  function runBacktestUI() {
    const t0 = performance.now();
    const params = {
      playbook: document.getElementById('bt-playbook')?.value || 'BO',
      dataset: document.getElementById('bt-dataset').value,
      capital: Math.max(100000, Number(document.getElementById('bt-capital').value) || 3000000),
      purityMin: Number(document.getElementById('bt-purity-min').value) || 68,
      dtMax: Number(document.getElementById('bt-dt-max').value) || 25,
      maxHold: Math.max(2, Number(document.getElementById('bt-max-hold').value) || 18),
      stopAtr: Math.max(0.4, Number(document.getElementById('bt-stop-atr').value) || 1.5),
      trailAtr: Math.max(0.8, Number(document.getElementById('bt-trail-atr').value) || 2.4),
      feeDiscount: Math.max(0.1, Number(document.getElementById('bt-fee-disc').value) || 0.28),
      taxRate: Number(document.getElementById('bt-tax-rate').value) || 0.003,
      slipTicks: Math.max(0, Number(document.getElementById('bt-slip-ticks').value) || 1)
    };
    const bars = (state.realBtBars && state.realBtBars.length >= 80) ? state.realBtBars : generateCalibratedSeries(params.dataset);
    const full = runBacktestSegment(bars, params);
    const splitIdx = Math.floor(bars.length * 0.7);
    const isRes = runBacktestSegment(bars.slice(0, splitIdx), params);
    const oosRes = runBacktestSegment(bars.slice(splitIdx - 20), params);
    state.lastBtTrades = full.trades;

    document.getElementById('bt-kpi-ret').textContent = `${full.totalRetPct >= 0 ? '+' : ''}${full.totalRetPct.toFixed(1)}%`;
    document.getElementById('bt-kpi-wr').textContent = `${full.winRate.toFixed(1)}% (${full.trades.length})`;
    document.getElementById('bt-kpi-pf').textContent = full.profitFactor.toFixed(2);
    document.getElementById('bt-kpi-sharpe').textContent = `${full.sharpe.toFixed(2)}/${full.sortino.toFixed(2)}`;
    document.getElementById('bt-kpi-mdd').textContent = `${full.mdd.toFixed(1)}%`;
    document.getElementById('bt-kpi-cost').textContent = fmtNT(full.totalFrictionCost);
    document.getElementById('bt-expectancy-lbl').textContent = `單筆稅後期望值: ${fmtNT(full.expectancyNT)}`;
    document.getElementById('badge-bt-sharpe').textContent = `SR ${full.sharpe.toFixed(2)}`;

    document.getElementById('bt-is-stats').textContent = `報酬 ${isRes.totalRetPct.toFixed(1)}%｜SR ${isRes.sharpe.toFixed(2)}`;
    document.getElementById('bt-oos-stats').textContent = `報酬 ${oosRes.totalRetPct.toFixed(1)}%｜SR ${oosRes.sharpe.toFixed(2)}`;
    const wfRatio = isRes.sharpe > 0.05 ? oosRes.sharpe / isRes.sharpe : 0;
    document.getElementById('bt-wf-ratio').textContent = `${wfRatio.toFixed(2)}x`;
    const wfBadge = document.getElementById('bt-wf-badge');
    wfBadge.textContent = (oosRes.sharpe > 0.5 && wfRatio >= 0.6) ? '✓ 通過防過擬合' : oosRes.sharpe > 0 ? '⚠ 樣本外衰退' : '✕ 樣本外失效';
    wfBadge.className = (oosRes.sharpe > 0.5 && wfRatio >= 0.6) ? 'wr-pill ok' : oosRes.sharpe > 0 ? 'wr-pill warn' : 'wr-pill danger';

    document.getElementById('bt-regime-body').innerHTML = [
      { key: 'bull', label: '多頭體制' }, { key: 'sideways', label: '盤整體制' }, { key: 'bear', label: '空頭體制' }
    ].map(r => {
      const rt = full.trades.filter(t => t.regime === r.key);
      const rw = rt.filter(t => t.pnl > 0);
      const wr = rt.length ? (rw.length / rt.length) * 100 : 0;
      const avgR = rt.length ? rt.reduce((s, t) => s + t.retPct, 0) / rt.length : 0;
      const gw = rw.reduce((s, t) => s + t.pnl, 0);
      const gl = Math.abs(rt.filter(t => t.pnl <= 0).reduce((s, t) => s + t.pnl, 0));
      const pf = gl > 0 ? gw / gl : (gw > 0 ? 9.99 : 0);
      const net = rt.reduce((s, t) => s + t.pnl, 0);
      return `<tr><td>${r.label}</td><td class="text-right">${rt.length}</td><td class="text-right">${wr.toFixed(1)}%</td><td class="text-right">${avgR.toFixed(2)}%</td><td class="text-right">${pf.toFixed(2)}</td><td class="text-right font-bold ${net >= 0 ? 'text-up' : 'text-down'}">${fmtNT(net)}</td></tr>`;
    }).join('');

    const step = Math.max(1, Math.floor(full.equityCurve.length / 120));
    const sampled = full.equityCurve.filter((_, i) => i % step === 0 || i === full.equityCurve.length - 1);
    const b0 = sampled[0] ? sampled[0].bench : 1;
    drawDualLineChart('chart-bt-equity', sampled.map(p => p.date), sampled.map(p => p.equity), sampled.map(p => (p.bench / b0) * params.capital));
    runMonteCarloBootstrap(full.trades, params.capital);
    updateExecTime(performance.now() - t0);
  }

  // ==================== MODULE #7: MAE/MFE & KELLY ====================
  function computeKellySizer() {
    const t0 = performance.now();
    const equity = Math.max(10000, Number(document.getElementById('kelly-equity').value) || 3000000);
    const peakEq = Math.max(equity, Number(document.getElementById('kelly-peak-equity').value) || equity);
    const ddPct = peakEq > 0 ? ((equity - peakEq) / peakEq) * 100 : 0;
    const brakeMult = ddPct <= -10 ? 0.25 : ddPct <= -5 ? 0.5 : 1.0;

    const elBrake = document.getElementById('kelly-brake-badge');
    elBrake.textContent = ddPct <= -10 ? '紅燈鎖死 0.25x' : ddPct <= -5 ? '黃燈減速 0.5x' : '滿血 1.0x';
    elBrake.className = ddPct <= -10 ? 'wr-pill danger' : ddPct <= -5 ? 'wr-pill warn' : 'wr-pill ok';
    document.getElementById('kelly-dd-display').textContent = `${ddPct.toFixed(2)}%`;

    const riskPct = (Number(document.getElementById('kelly-risk-pct').value) || 1.5) / 100;
    const entry = Math.max(0.5, Number(document.getElementById('kelly-entry').value) || 1065);
    const atr = Math.max(0.1, Number(document.getElementById('kelly-atr').value) || 28);
    const stopMult = Math.max(0.2, Number(document.getElementById('kelly-stop-mult').value) || 1.4);
    const kFrac = Number(document.getElementById('kelly-fraction').value) || 0.5;
    const W = Math.min(0.99, Math.max(0.01, (Number(document.getElementById('kelly-winrate').value) || 56) / 100));
    const R = Math.max(0.1, Number(document.getElementById('kelly-rr').value) || 1.85);

    const tick = getTwseTickSize(entry);
    const stopPrice = alignTwseTick(Math.max(tick, entry - atr * stopMult), 'floor');
    const riskPerShare = Math.max(tick, entry - stopPrice);
    const appliedKellyPct = Math.max(0, Math.min(0.35, (W - (1 - W) / R) * kFrac * brakeMult));
    const finalShares = Math.max(0, Math.min(Math.floor((equity * riskPct * brakeMult) / riskPerShare), Math.floor((equity * appliedKellyPct) / entry)));
    const lots = Math.floor(finalShares / 1000), odd = finalShares % 1000;
    const costInfo = finalShares > 0 ? calcTwseTradeCost(entry, stopPrice, finalShares, 0.28, 0.003) : { buyVal: 0, netPnl: 0 };

    document.getElementById('kelly-tick-badge').textContent = `Tick: ${tick}`;
    document.getElementById('kelly-out-shares').textContent = finalShares > 0 ? `${lots} 張 ${odd > 0 ? `+ ${odd}股` : ''}` : '0 股';
    document.getElementById('kelly-out-stop').textContent = `NT$${stopPrice.toFixed(2)}`;
    document.getElementById('kelly-out-cost').textContent = fmtNT(costInfo.buyVal);
    document.getElementById('kelly-out-maxloss').textContent = fmtNT(costInfo.netPnl);
    document.getElementById('kelly-out-kpct').textContent = `${(appliedKellyPct * 100).toFixed(1)}%`;
    document.getElementById('badge-kelly-lots').textContent = lots > 0 ? `${lots}張` : `${odd}股`;
    updateExecTime(performance.now() - t0);
  }

  function renderMaeMfe(trades, sourceLabel) {
    state.maeTrades = trades;
    state.maeSource = sourceLabel;
    document.getElementById('mae-source-lbl').textContent = `來源：${sourceLabel}`;
    const analyzed = trades.map(t => {
      const atr = Math.max(0.1, Number(t.atr) || t.entry * 0.025);
      const maeAtr = Math.max(0, (t.entry - t.lowDuringHold) / atr);
      const mfeAtr = Math.max(0, (t.highDuringHold - t.entry) / atr);
      const retPct = Number.isFinite(t.retPct) ? t.retPct : ((t.exit - t.entry) / t.entry) * 100;
      const mfePct = ((t.highDuringHold - t.entry) / t.entry) * 100;
      const giveback = mfePct > 0.5 ? Math.max(0, Math.min(100, ((mfePct - retPct) / mfePct) * 100)) : 0;
      return { maeAtr, mfeAtr, retPct, giveback };
    });
    const wins = analyzed.filter(t => t.retPct > 0);
    state.recommendedStopAtr = Number(Math.max(0.6, Math.min(3.5, (wins.length ? percentile(wins.map(t => t.maeAtr), 85) : 1.4) + 0.15)).toFixed(2));
    document.getElementById('mae-kpi-stop').textContent = `${state.recommendedStopAtr.toFixed(2)} ATR`;
    document.getElementById('mae-kpi-mfe').textContent = `${(wins.length ? percentile(wins.map(t => t.mfeAtr), 50) : 2.5).toFixed(2)} ATR`;
    document.getElementById('mae-kpi-giveback').textContent = `${(wins.length ? wins.reduce((s, t) => s + t.giveback, 0) / wins.length : 0).toFixed(1)}%`;
    document.getElementById('mae-kpi-ev').textContent = `${(analyzed.length ? analyzed.reduce((s, t) => s + t.retPct, 0) / analyzed.length : 0).toFixed(2)}%`;

    drawScatterChart('chart-mae-scatter', [
      { color: '#f43f5e', points: analyzed.filter(t => t.retPct > 0).map(t => ({ x: t.maeAtr, y: t.retPct })) },
      { color: '#10b981', points: analyzed.filter(t => t.retPct <= 0).map(t => ({ x: t.maeAtr, y: t.retPct })) }
    ], 'MAE');
    drawScatterChart('chart-mfe-scatter', [
      { color: '#38bdf8', points: analyzed.filter(t => t.retPct > 0).map(t => ({ x: t.mfeAtr, y: t.retPct })) },
      { color: '#f59e0b', points: analyzed.filter(t => t.retPct <= 0).map(t => ({ x: t.mfeAtr, y: t.retPct })) }
    ], 'MFE');
  }

  // ==================== MODULE #8: TMF/MTX DOWNSIDE BETA HEDGE ====================
  function renderHoldingsTable() {
    document.getElementById('holdings-table-body').innerHTML = state.holdings.map(h => {
      const mv = (Number(h.lots) || 0) * 1000 * (Number(h.price) || 0);
      return `
        <tr>
          <td><input data-h-id="${h.id}" data-h-f="code" value="${h.code}" class="input input-sm mono" style="width:62px;" /></td>
          <td><input data-h-id="${h.id}" data-h-f="name" value="${h.name}" class="input input-sm" style="width:76px;" /></td>
          <td class="text-right"><input data-h-id="${h.id}" data-h-f="lots" type="number" step="0.1" value="${h.lots}" class="input input-sm input-w16 mono" /></td>
          <td class="text-right"><input data-h-id="${h.id}" data-h-f="price" type="number" step="0.5" value="${h.price}" class="input input-sm input-w16 mono" /></td>
          <td class="text-right"><input data-h-id="${h.id}" data-h-f="beta" type="number" step="0.05" value="${h.beta}" class="input input-sm input-w16 mono" /></td>
          <td class="text-right font-bold">${Math.round(mv).toLocaleString()}</td>
          <td class="text-center"><button data-del-h="${h.id}" type="button" class="btn btn-sm">&times;</button></td>
        </tr>
      `;
    }).join('');
  }

  function computeHedge() {
    const t0 = performance.now();
    const indexPt = Math.max(1000, Number(document.getElementById('hedge-index').value) || 36048);
    const deposit = Math.max(0, Number(document.getElementById('hedge-deposit').value) || 400000);
    const ratioPct = Number(document.getElementById('hedge-ratio-slider').value) || 0;
    const tmfInit = Math.max(1000, Number(document.getElementById('margin-tmf-init').value) || 35050);
    const tmfMaint = Math.max(1000, Number(document.getElementById('margin-tmf-maint').value) || 26900);
    const useDownside = document.getElementById('hedge-downside-toggle').checked;
    const breadthPct = Number(document.getElementById('hedge-breadth-slider').value) || 50;

    document.getElementById('hedge-ratio-val').textContent = `${ratioPct}%`;
    document.getElementById('hedge-breadth-val').textContent = `${breadthPct}%${breadthPct <= 35 ? '（拉積盤惡化）' : breadthPct >= 65 ? '（普漲）' : '（中性）'}`;
    document.getElementById('hedge-breadth-alert').classList.toggle('hidden', breadthPct > 35);

    let totalMV = 0, weightedBetaSum = 0;
    const mult = useDownside ? 1.35 : 1.0;
    state.holdings.forEach(h => {
      const mv = Math.max(0, (Number(h.lots) || 0) * 1000 * (Number(h.price) || 0));
      totalMV += mv;
      weightedBetaSum += mv * ((Number(h.beta) || 1) * mult);
    });
    const weightedBeta = totalMV > 0 ? weightedBetaSum / totalMV : 0;
    const betaExp = totalMV * weightedBeta;
    const tmfContracts = Math.round((betaExp * (ratioPct / 100)) / (indexPt * 10));
    const netBeta = totalMV > 0 ? Math.max(0, (betaExp - tmfContracts * indexPt * 10) / totalMV) : 0;
    const reqInit = tmfContracts * tmfInit;
    const reqMaint = tmfContracts * tmfMaint;

    let callTxt = '無空單';
    if (tmfContracts > 0) {
      const cushion = deposit - reqMaint;
      callTxt = cushion <= 0 ? '立即追繳！' : `${(indexPt + Math.floor(cushion / (tmfContracts * 10))).toLocaleString()} (+${Math.floor(cushion / (tmfContracts * 10))}點)`;
    }

    document.getElementById('port-total-mv').textContent = fmtNT(totalMV);
    document.getElementById('port-weighted-beta').textContent = weightedBeta.toFixed(2);
    document.getElementById('port-beta-exp').textContent = fmtNT(betaExp);
    document.getElementById('port-net-beta').textContent = netBeta.toFixed(2);
    document.getElementById('hedge-out-tmf').textContent = `${tmfContracts} 口 TMF`;
    document.getElementById('hedge-out-hybrid').textContent = `${Math.floor(tmfContracts / 5)} 口小台 + ${tmfContracts % 5} 口微台`;
    document.getElementById('hedge-out-init').textContent = fmtNT(reqInit);
    document.getElementById('hedge-out-safe').textContent = fmtNT(reqInit * 2.5);
    document.getElementById('hedge-out-call').textContent = callTxt;
    document.getElementById('badge-hedge-tmf').textContent = `空${tmfContracts}口`;
    state.lastHedgeSummary = { tmf: tmfContracts, callTxt };
    updateDailyCommandBanner();

    const shocks = [-10, -5, -3, 3, 5];
    drawBarChart('chart-hedge-stress', shocks.map(s => `${s > 0 ? '+' : ''}${s}%`), [
      { color: '#64748b', data: shocks.map(s => Math.round(betaExp * (s / 100))) },
      { color: '#a855f7', data: shocks.map(s => Math.round(betaExp * (s / 100) - (indexPt * (s / 100)) * 10 * tmfContracts)) }
    ], false);
    updateExecTime(performance.now() - t0);
  }

  async function fetchRealFinMindBacktest() {
    const code = (document.getElementById('bt-real-code').value || '').trim();
    if (!code) { showToast('請輸入台股代號', 'warn'); return; }
    showToast(`正在抓 ${code} FinMind 近 3 年真實日線與法人資料...`, 'info');
    try {
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - 1095 * 86400000).toISOString().slice(0, 10);
      const tok = state.finmindToken ? `&token=${encodeURIComponent(state.finmindToken)}` : '';
      const [pRes, bRes, iRes] = await Promise.all([
        fetch(`https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=${encodeURIComponent(code)}&start_date=${start}&end_date=${end}${tok}`),
        fetch(`https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=TAIEX&start_date=${start}&end_date=${end}${tok}`),
        fetch(`https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockInstitutionalInvestorsBuySell&data_id=${encodeURIComponent(code)}&start_date=${start}&end_date=${end}${tok}`)
      ]);
      const [pJson, bJson, iJson] = await Promise.all([pRes.json(), bRes.json(), iRes.json()]);
      if (!pJson.data || pJson.data.length < 80) throw new Error('歷史日線筆數不足或超過額度');

      const benchMap = {};
      (bJson.data || []).forEach(x => { benchMap[x.date] = Number(x.close) || 20000; });
      const instMap = {};
      (iJson.data || []).forEach(x => {
        const net = (Number(x.buy) || 0) - (Number(x.sell) || 0);
        instMap[x.date] = (instMap[x.date] || 0) + net;
      });

      let lastBench = 20000;
      const bars = pJson.data.map(row => {
        const open = Number(row.open) || Number(row.close);
        const close = Number(row.close);
        const high = Number(row.max) || Math.max(open, close);
        const low = Number(row.min) || Math.min(open, close);
        const vol = Math.max(1, Number(row.Trading_Volume) || 1);
        if (benchMap[row.date]) lastBench = benchMap[row.date];
        const instNet = instMap[row.date] || 0;
        const instRatio = (instNet / vol) * 100;
        const purity = Math.max(15, Math.min(98, Math.round(58 + instRatio * 2.2)));
        const dtPct = Math.max(5, Math.min(55, Math.round(22 - instRatio * 0.6)));
        return { date: row.date, open, high, low, close, vol, bench: lastBench, purity, dtPct, ma10: close, ma20: close, benchMa60: lastBench, atr: 1, regime: 'sideways' };
      });

      enrichBacktestBars(bars);

      state.realBtBars = bars;
      state.realBtCode = code;
      document.getElementById('bt-data-source-lbl').textContent = `✓ 真實 FinMind 歷史日線：${code}（共 ${bars.length} 交易日）`;
      runBacktestUI();
      showToast(`已用 ${code} 真實 ${bars.length} 日歷史資料完成回測！`, 'success');
    } catch (err) {
      showToast(`真實歷史回測抓取失敗（${err.message}）`, 'warn');
    }
  }

  // ==================== FINMIND LIVE BRANCH FETCH ====================
  async function fetchFinMindBranch() {
    const code = (document.getElementById('chip-custom-code').value || '').trim();
    if (!code) return;
    showToast(`抓取 ${code} FinMind 最新資料...`, 'info');
    try {
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
      const tok = state.finmindToken ? `&token=${encodeURIComponent(state.finmindToken)}` : '';
      const res = await fetch(`https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=${encodeURIComponent(code)}&start_date=${start}&end_date=${end}${tok}`);
      const json = await res.json();
      if (!json.data || !json.data.length) throw new Error('無報價資料');
      const last = json.data[json.data.length - 1];
      state.currentChipCode = code;
      state.currentChipData.name = `${code} (FinMind)`;
      state.currentChipData.price = Number(last.close);
      state.currentChipData.atr = Number(((last.max - last.min) || last.close * 0.025).toFixed(2));
      state.currentChipData.totalVolume = Math.round((Number(last.Trading_Volume) || 10000000) / 1000);
      if (state.finmindToken) {
        const brRes = await fetch(`https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockTradingDailyReport&data_id=${encodeURIComponent(code)}&start_date=${last.date}&end_date=${last.date}${tok}`);
        const brJson = await brRes.json();
        if (brJson.data && brJson.data.length) {
          const agg = {};
          brJson.data.forEach(row => {
            const nm = row.securities_trader || '未知分點';
            if (!agg[nm]) agg[nm] = { name: nm, buy: 0, sell: 0, streak: 1, isKey: false, churnRate: 35, winRate5d: 55 };
            agg[nm].buy += Math.round((Number(row.buy) || 0) / 1000);
            agg[nm].sell += Math.round((Number(row.sell) || 0) / 1000);
          });
          state.currentChipData.branches = Object.values(agg).sort((a, b) => (b.buy - b.sell) - (a.buy - a.sell)).slice(0, 10);
        }
      }
      computeAndRenderChip();
      showToast(`已更新 ${code} 真實收盤 NT$${last.close}${state.finmindToken ? ' 與分點明細' : '（未填 FinMind Token 僅更新價量）'}`, 'success');
    } catch (e) {
      showToast(`FinMind 抓取未完成（${e.message}）`, 'warn');
    }
  }

  function downloadCsv(name, text) {
    const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        state.activeTab = target;
        document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === target));
        ['tab-radar', 'tab-chip', 'tab-backtest', 'tab-mae', 'tab-hedge'].forEach(id => {
          document.getElementById(id).classList.toggle('hidden', id !== target);
        });
        if (target === 'tab-radar') renderFactorAttribution();
        if (target === 'tab-chip') computeAndRenderChip();
        if (target === 'tab-backtest') runBacktestUI();
        if (target === 'tab-mae') { computeKellySizer(); renderMaeMfe(state.maeTrades, state.maeSource); }
        if (target === 'tab-hedge') computeHedge();
      });
    });

    document.getElementById('btn-color-mode').addEventListener('click', () => {
      state.colorMode = state.colorMode === 'tw' ? 'us' : 'tw';
      document.body.classList.toggle('us-colors', state.colorMode === 'us');
      document.getElementById('btn-color-mode').textContent = state.colorMode === 'tw' ? '台股紅漲綠跌' : '美股綠漲紅跌';
    });

    document.getElementById('btn-sync-all').addEventListener('click', () => syncFromRadarExtension(false));
    document.getElementById('btn-live-preopen').addEventListener('click', refreshLivePreOpenQuotes);
    document.getElementById('btn-run-full-pipeline').addEventListener('click', async () => {
      const scanTier = state.liquidityTier === 'all' ? 'standard' : state.liquidityTier;
      if (hasChromeExt() && chrome.runtime?.sendMessage) {
        const btn = document.getElementById('btn-run-full-pipeline');
        if (btn) btn.textContent = '⏳ 掃描中...';
        try {
          const res = await chrome.runtime.sendMessage({ type: 'RUN_FULL_MARKET_SCAN', limit: 35, liquidityTier: scanTier });
          if (res?.ok && res.data?.results?.length) {
            await syncFromRadarExtension(true);
            state.tierScanCache[scanTier] = [...state.radarCandidates];
            setLiquidityTier(state.liquidityTier);
            showToast(`✅ 已更新「${scanTier === 'large' ? '大資金 ≥3億' : scanTier === 'active' ? '中小 ≥0.5億' : '標準 ≥1.5億'}」最新分數排行！`, 'success');
          } else {
            await syncFromRadarExtension(false);
          }
        } catch {
          await syncFromRadarExtension(false);
        } finally {
          if (btn) btn.textContent = '↻ 掃描此資金層級';
        }
      } else {
        renderSectorFunnel();
        showToast('已重新計算目前資金層級與短線／波段排行！', 'success');
      }
    });

    ['us-sox', 'tw-night', 'us-tsm', 'us-nvda'].forEach(id => document.getElementById(id).addEventListener('input', computeOvernightGate));
    document.querySelectorAll('[data-us-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = { bull: [2.8, 1.5, 3.1, 3.6], flat: [0.2, -0.1, 0.4, -0.3], crash: [-2.9, -1.6, -2.4, -3.2] }[btn.getAttribute('data-us-preset')];
        ['us-sox', 'tw-night', 'us-tsm', 'us-nvda'].forEach((id, i) => { document.getElementById(id).value = m[i]; });
        computeOvernightGate();
      });
    });
    document.getElementById('btn-apply-overnight-defense').addEventListener('click', () => {
      document.getElementById('bt-purity-min').value = 85;
      document.getElementById('hedge-downside-toggle').checked = true;
      document.getElementById('hedge-ratio-slider').value = 75;
      runBacktestUI(); computeHedge();
      showToast('已啟動夜盤防禦（純度→85分，#8→75% Downside 對沖）', 'warn');
    });
    document.getElementById('preopen-table-body').addEventListener('change', e => {
      const idx = e.target.getAttribute('data-po-idx'), f = e.target.getAttribute('data-po-f');
      if (idx !== null && f) { state.preOpenList[Number(idx)][f] = Number(e.target.value) || 0; renderPreOpenAuction(); }
    });
    document.getElementById('filter-leader-only').addEventListener('change', renderSectorFunnel);
    const fGreen = document.getElementById('filter-green-only');
    if (fGreen) fGreen.addEventListener('change', renderSectorFunnel);
    const bSwing = document.getElementById('btn-horizon-swing');
    const bShort = document.getElementById('btn-horizon-short');
    if (bSwing) bSwing.addEventListener('click', () => setHorizon('swing'));
    if (bShort) bShort.addEventListener('click', () => setHorizon('short'));
    const tierBar = document.getElementById('wr-tier-bar');
    if (tierBar) {
      tierBar.addEventListener('click', e => {
        const btn = e.target.closest('[data-wr-tier]');
        if (!btn) return;
        setLiquidityTier(btn.getAttribute('data-wr-tier'));
      });
    }
    document.getElementById('sector-funnel-body').addEventListener('click', e => {
      const row = e.target.closest('[data-funnel-code]');
      if (!row) return;
      const code = row.getAttribute('data-funnel-code');
      renderQuickOrderCard(code);
      renderSectorFunnel();
    });
    const toggleFillBtn = document.getElementById('btn-qo-toggle-fill');
    if (toggleFillBtn) {
      toggleFillBtn.addEventListener('click', () => {
        const fd = document.getElementById('qo-fill-drawer');
        if (fd) fd.classList.toggle('hidden');
      });
    }
    const advToggleBtn = document.getElementById('btn-toggle-adv-drawer');
    if (advToggleBtn) {
      advToggleBtn.addEventListener('click', () => {
        const adv = document.getElementById('radar-advanced-drawer');
        if (!adv) return;
        const nowHidden = adv.classList.toggle('hidden');
        advToggleBtn.textContent = nowHidden
          ? '▶ 展開盤前詳細數據（美股夜盤・08:55 競價・5 日因子歸因）'
          : '▼ 收合盤前詳細數據';
        if (!nowHidden) renderFactorAttribution();
      });
    }
    document.getElementById('btn-qo-copy').addEventListener('click', () => {
      const memo = state.lastQuickOrderMemo || '';
      if (!memo) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(memo).then(() => showToast('已複製下單備忘！', 'success')).catch(() => {});
      } else {
        const ta = document.createElement('textarea'); ta.value = memo; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
        showToast('已複製下單備忘！', 'success');
      }
    });
    document.getElementById('btn-qo-deep').addEventListener('click', () => {
      const code = state.selectedQuickCode;
      const cand = state.radarCandidates.find(c => c.code === code);
      if (state.chipPresets[code]) loadChipPreset(code);
      else if (cand) {
        state.currentChipCode = cand.code; state.currentChipData.name = cand.name;
        state.currentChipData.price = cand.price; state.currentChipData.atr = cand.atr;
        const tdcc = state.tdccMap[code];
        document.getElementById('chip-tdcc-diff').value = (tdcc && typeof tdcc.big400Diff === 'number') ? tdcc.big400Diff : (cand.big400Diff ?? 0);
        computeAndRenderChip();
      }
      if (cand) {
        document.getElementById('kelly-entry').value = cand.price;
        document.getElementById('kelly-atr').value = cand.atr;
        computeKellySizer();
      }
      document.querySelector('[data-tab="tab-chip"]').click();
    });
    document.getElementById('btn-mode-weekday').addEventListener('click', () => setUiMode('weekday'));
    document.getElementById('btn-mode-weekend').addEventListener('click', () => setUiMode('weekend'));
    document.getElementById('btn-cmd-toggle-lab').addEventListener('click', () => setUiMode(state.uiMode === 'weekday' ? 'weekend' : 'weekday'));
    document.getElementById('btn-cmd-go-hedge').addEventListener('click', () => document.querySelector('[data-tab="tab-hedge"]').click());

    // #2
    document.getElementById('chip-stock-select').addEventListener('change', e => loadChipPreset(e.target.value));
    document.getElementById('btn-fetch-finmind-chip').addEventListener('click', fetchFinMindBranch);
    ['chip-vcp-ratio', 'chip-vol-dry', 'chip-tdcc-diff', 'chip-cb-lock'].forEach(id => document.getElementById(id).addEventListener('input', computeAndRenderChip));
    document.getElementById('btn-add-blacklist').addEventListener('click', () => {
      const inp = document.getElementById('input-new-blacklist'), v = inp.value.trim();
      if (v && !state.blacklist.includes(v)) { state.blacklist.push(v); inp.value = ''; renderBlacklist(); computeAndRenderChip(); }
    });
    document.getElementById('blacklist-tags').addEventListener('click', e => {
      const b = e.target.closest('[data-rm-bl]');
      if (b) { state.blacklist.splice(Number(b.getAttribute('data-rm-bl')), 1); renderBlacklist(); computeAndRenderChip(); }
    });
    document.getElementById('chip-table-body').addEventListener('click', e => {
      const b = e.target.closest('[data-toggle-key]');
      if (b) { state.currentChipData.branches[Number(b.getAttribute('data-toggle-key'))].isKey = !state.currentChipData.branches[Number(b.getAttribute('data-toggle-key'))].isKey; computeAndRenderChip(); }
    });
    document.getElementById('btn-add-branch-row').addEventListener('click', () => {
      state.currentChipData.branches.push({ name: '自訂主力分點', buy: 800, sell: 120, streak: 3, isKey: true, churnRate: 20, winRate5d: 72 });
      computeAndRenderChip();
    });
    document.getElementById('btn-dl-chip-tpl').addEventListener('click', () => downloadCsv('branch_tpl.csv', 'branch,buy,sell,streak,is_key,churn,win5d\n台灣摩根士丹利,3200,450,4,1,18,74\n凱基-台北,900,820,1,0,86,41'));
    document.getElementById('input-chip-csv').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        const rows = r.result.trim().split(/\r?\n/).slice(1).map(l => l.split(','));
        if (rows.length) {
          state.currentChipData.branches = rows.map(c => ({ name: c[0], buy: Number(c[1]) || 0, sell: Number(c[2]) || 0, streak: Number(c[3]) || 1, isKey: c[4] === '1', churnRate: Number(c[5]) || 30, winRate5d: Number(c[6]) || 55 }));
          computeAndRenderChip(); showToast(`已匯入 ${rows.length} 筆分點`, 'success');
        }
      };
      r.readAsText(f);
    });
    document.getElementById('btn-chip-to-bt').addEventListener('click', () => document.querySelector('[data-tab="tab-backtest"]').click());
    document.getElementById('btn-chip-to-kelly').addEventListener('click', () => {
      document.getElementById('kelly-entry').value = state.currentChipData.price;
      document.getElementById('kelly-atr').value = state.currentChipData.atr;
      document.querySelector('[data-tab="tab-mae"]').click();
    });

    // #1
    document.getElementById('btn-run-backtest').addEventListener('click', runBacktestUI);
    document.getElementById('btn-fetch-real-bt').addEventListener('click', fetchRealFinMindBacktest);
    document.getElementById('bt-dataset').addEventListener('change', () => {
      state.realBtBars = null;
      document.getElementById('bt-data-source-lbl').textContent = '目前回測資料：校準基準序列 (750日)';
    });
    ['bt-playbook', 'bt-dataset', 'bt-purity-min', 'bt-dt-max', 'bt-stop-atr', 'bt-trail-atr', 'bt-fee-disc', 'bt-tax-rate', 'bt-slip-ticks'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', runBacktestUI);
    });
    const pbBar = document.getElementById('playbook-filter-bar');
    if (pbBar) {
      pbBar.addEventListener('click', e => {
        const btn = e.target.closest('[data-pb-filter]');
        if (!btn) return;
        state.activePlaybookFilter = btn.getAttribute('data-pb-filter') || 'ALL';
        pbBar.querySelectorAll('[data-pb-filter]').forEach(b => b.classList.toggle('active', b === btn));
        renderSectorFunnel();
      });
    }
    document.getElementById('btn-bt-to-mae').addEventListener('click', () => {
      renderMaeMfe(state.lastBtTrades, `#1 回測交易 (${state.lastBtTrades.length} 筆)`);
      document.querySelector('[data-tab="tab-mae"]').click();
    });

    // #7
    ['kelly-equity', 'kelly-peak-equity', 'kelly-risk-pct', 'kelly-entry', 'kelly-atr', 'kelly-stop-mult', 'kelly-fraction', 'kelly-winrate', 'kelly-rr'].forEach(id => document.getElementById(id).addEventListener('input', computeKellySizer));
    document.getElementById('btn-apply-mae-stop').addEventListener('click', () => {
      document.getElementById('kelly-stop-mult').value = state.recommendedStopAtr;
      computeKellySizer(); showToast(`已套用 ${state.recommendedStopAtr} ATR 科學停損`, 'success');
    });
    document.getElementById('btn-dl-mae-tpl').addEventListener('click', () => downloadCsv('trades_mae_tpl.csv', 'date,symbol,entry,exit,low,high,atr,shares\n2026-10-12,2330,980,1045,962,1060,24,2000'));
    document.getElementById('input-mae-csv').addEventListener('change', e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        const rows = r.result.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(c => c.length >= 6);
        if (rows.length) {
          const parsed = rows.map(c => {
            const en = Number(c[2]) || 100, ex = Number(c[3]) || 100, sh = Number(c[7]) || 1000;
            const res = calcTwseTradeCost(en, ex, sh);
            return { date: c[0], symbol: c[1], entry: en, exit: ex, lowDuringHold: Number(c[4]) || Math.min(en, ex), highDuringHold: Number(c[5]) || Math.max(en, ex), atr: Number(c[6]) || en * 0.025, shares: sh, pnl: res.netPnl, retPct: res.netRetPct };
          });
          renderMaeMfe(parsed, f.name); showToast(`已解剖 ${parsed.length} 筆對帳單`, 'success');
        }
      };
      r.readAsText(f);
    });

    // #8
    ['hedge-index', 'hedge-deposit', 'hedge-ratio-slider', 'hedge-downside-toggle', 'hedge-breadth-slider', 'margin-tmf-init', 'margin-tmf-maint', 'margin-mtx-init', 'margin-mtx-maint'].forEach(id => document.getElementById(id).addEventListener('input', computeHedge));
    document.querySelectorAll('[data-hedge-preset]').forEach(b => b.addEventListener('click', () => {
      document.getElementById('hedge-ratio-slider').value = b.getAttribute('data-hedge-preset');
      computeHedge();
    }));
    document.getElementById('btn-apply-breadth-defense').addEventListener('click', () => {
      document.getElementById('hedge-downside-toggle').checked = true;
      document.getElementById('hedge-ratio-slider').value = 75;
      computeHedge(); showToast('已啟用 75% Downside Beta 防禦！', 'warn');
    });
    document.getElementById('btn-add-holding').addEventListener('click', () => {
      const id = state.holdings.length ? Math.max(...state.holdings.map(h => h.id)) + 1 : 1;
      state.holdings.push({ id, code: '2454', name: '聯發科', lots: 1, price: 1380, beta: 1.25 });
      renderHoldingsTable(); computeHedge();
    });
    document.getElementById('holdings-table-body').addEventListener('input', e => {
      const id = Number(e.target.getAttribute('data-h-id')), f = e.target.getAttribute('data-h-f');
      const item = state.holdings.find(h => h.id === id);
      if (!item) return;
      item[f] = (f === 'code' || f === 'name') ? e.target.value : (Number(e.target.value) || 0);
      const tr = e.target.closest('tr');
      if (tr) tr.children[5].textContent = Math.round((Number(item.lots) || 0) * 1000 * (Number(item.price) || 0)).toLocaleString();
      saveHoldingMetaToStorage();
      computeHedge();
    });
    document.getElementById('holdings-table-body').addEventListener('click', e => {
      const b = e.target.closest('[data-del-h]');
      if (b) { state.holdings = state.holdings.filter(h => h.id !== Number(b.getAttribute('data-del-h'))); renderHoldingsTable(); computeHedge(); }
    });

    const commitBtn = document.getElementById('btn-qo-commit');
    if (commitBtn) commitBtn.addEventListener('click', commitQuickOrderFill);
    const alertHedgeBtn = document.getElementById('btn-alert-go-hedge');
    if (alertHedgeBtn) alertHedgeBtn.addEventListener('click', () => {
      const t = document.querySelector('[data-tab="tab-hedge"]');
      if (t) t.click();
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const tag = (e.target && e.target.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (state.activeTab && state.activeTab !== 'tab-radar') return;
      const list = state.visibleFunnelCodes;
      if (!list || !list.length) return;
      e.preventDefault();
      const idx = list.indexOf(state.selectedQuickCode);
      const nextIdx = e.key === 'ArrowDown'
        ? (idx < 0 ? 0 : (idx + 1) % list.length)
        : (idx <= 0 ? list.length - 1 : idx - 1);
      renderQuickOrderCard(list[nextIdx]);
      renderSectorFunnel();
    });

    // Listen to real-time storage updates from Side Panel
    if (hasChromeExt() && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && (changes.latestDailyMarketScan || changes.defensePositions || changes.positionEntries || changes.pickHistorySnapshots || changes.tdcc_curr_snapshot || changes.tdcc_prev_snapshot)) {
          syncFromRadarExtension(true);
        }
      });
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    loadChipPreset('2330');
    runBacktestUI();
    renderMaeMfe(state.lastBtTrades, '#1 初始回測樣本');
    computeKellySizer();
    renderHoldingsTable();
    computeHedge();
    computeOvernightGate();
    renderPreOpenAuction();
    renderSectorFunnel();
    renderFactorAttribution();
    renderQuickOrderCard('2330');
    setUiMode('weekday');
    syncFromRadarExtension(true).then(() => {
      renderQuickOrderCard((state.visibleFunnelCodes && state.visibleFunnelCodes[0]) || state.radarCandidates[0]?.code || '2330');
      evaluatePositionAlerts();
      updateDailyCommandBanner();
    });
  });
})();
