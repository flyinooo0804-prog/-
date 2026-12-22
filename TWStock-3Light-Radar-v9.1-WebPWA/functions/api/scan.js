// Cloudflare Pages Function: Live 1,800-Stock Taiwan Market Scanner (TWSE + TPEx + Revenue + US Leads)
// Runs on Cloudflare Edge (zero CORS issues for Mobile / Tablet / Desktop Chrome & Safari).

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

const TIER_CONFIG = {
  large: { minTurnoverYi: 3.0, minPrice: 15 },
  standard: { minTurnoverYi: 1.5, minPrice: 15 },
  active: { minTurnoverYi: 0.5, minPrice: 10 }
};

function num(v) {
  if (v === null || v === undefined) return NaN;
  const n = Number(String(v).replace(/,/g, '').replace(/%/g, '').trim());
  return Number.isFinite(n) ? n : NaN;
}

async function fetchJsonSafe(url, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TWStock3LightRadar/9.1)', 'Accept': 'application/json' }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(id);
  }
}

async function handleUsLeads() {
  const syms = [
    { key: 'SOX', sym: '^SOX', label: '費半 SOX' },
    { key: 'TSM', sym: 'TSM', label: '台積電 ADR' },
    { key: 'NVDA', sym: 'NVDA', label: 'NVDA' },
    { key: 'TAIEX', sym: '^TWII', label: '台灣加權' }
  ];
  const leads = await Promise.all(syms.map(async s => {
    const data = await fetchJsonSafe(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s.sym)}?interval=1d&range=5d`, 6000);
    const meta = data?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    const prev = Number(meta?.chartPreviousClose || meta?.previousClose);
    const pct = (Number.isFinite(price) && Number.isFinite(prev) && prev > 0) ? ((price - prev) / prev) * 100 : null;
    return { key: s.key, label: s.label, price: Number.isFinite(price) ? price : null, pct: pct !== null ? Number(pct.toFixed(2)) : null };
  }));
  return new Response(JSON.stringify({ ok: true, data: { leads } }), {
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=120' }
  });
}

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(context.request.url);
  const mode = url.searchParams.get('mode') || 'scan';
  if (mode === 'us_leads') return handleUsLeads();

  const tierKey = ['large', 'standard', 'active'].includes(url.searchParams.get('tier'))
    ? url.searchParams.get('tier')
    : 'standard';
  const limit = Math.min(40, Math.max(10, Number(url.searchParams.get('limit')) || 30));
  const cfg = TIER_CONFIG[tierKey];

  try {
    // Parallel fetch official TWSE + TPEx daily quotes & monthly revenue
    const [twseAll, twseRev, tpexAll] = await Promise.all([
      fetchJsonSafe('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL', 9000),
      fetchJsonSafe('https://openapi.twse.com.tw/v1/opendata/t187ap05_L', 9000),
      fetchJsonSafe('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes', 9000)
    ]);

    const revMap = new Map();
    if (Array.isArray(twseRev)) {
      for (const r of twseRev) {
        const code = String(r['公司代號'] || '').trim();
        if (!/^[1-9]\d{3}$/.test(code)) continue;
        revMap.set(code, {
          sector: String(r['產業別'] || '上市').trim() || '上市',
          yoy: num(r['營業收入-去年同月增減(%)']),
          mom: num(r['營業收入-上月比較增減(%)'])
        });
      }
    }

    const pool = [];
    let advCount = 0;
    let totalCount = 0;

    if (Array.isArray(twseAll)) {
      for (const r of twseAll) {
        const code = String(r.Code || '').trim();
        if (!/^[1-9]\d{3}$/.test(code)) continue;
        const close = num(r.ClosingPrice);
        const open = num(r.OpeningPrice);
        const high = num(r.HighestPrice);
        const low = num(r.LowestPrice);
        const chg = num(r.Change);
        const val = num(r.TradeValue);
        const volShares = num(r.TradeVolume);
        if (!(close > 0) || !(volShares > 0)) continue;
        totalCount++;
        if (chg > 0) advCount++;

        const prevClose = close - (Number.isFinite(chg) ? chg : 0);
        const chgPct = prevClose > 0 ? (chg / prevClose) * 100 : 0;
        const turnoverYi = Number.isFinite(val) && val > 0 ? val / 1e8 : (close * volShares) / 1e8;
        if (turnoverYi < cfg.minTurnoverYi || close < cfg.minPrice) continue;
        if (tierKey === 'active' && turnoverYi >= 3.0) continue;

        const vwap = volShares > 0 && val > 0 ? val / volShares : (high + low + close) / 3;
        const rev = revMap.get(code) || {};
        pool.push({
          stockId: code,
          name: String(r.Name || code).trim(),
          sector: rev.sector || '上市主流',
          price: close,
          openPrice: Number.isFinite(open) ? open : close,
          lowPrice: Number.isFinite(low) ? low : close * 0.98,
          prevClose: prevClose > 0 ? prevClose : close,
          vwap: Number(vwap.toFixed(2)),
          atr14: Number(Math.max(0.5, (Number.isFinite(high) && Number.isFinite(low) && high > low ? (high - low) * 1.15 : close * 0.025)).toFixed(2)),
          turnoverYi: Number(turnoverYi.toFixed(2)),
          chgPct: Number(chgPct.toFixed(2)),
          revYoY: Number.isFinite(rev.yoy) ? Number(rev.yoy.toFixed(1)) : null,
          revMoM: Number.isFinite(rev.mom) ? Number(rev.mom.toFixed(1)) : null,
          volRatio: Number((Math.min(3.5, Math.max(0.45, 0.7 + (Math.abs(chgPct) * 0.22) + (turnoverYi >= 10 ? 0.35 : 0)))).toFixed(2))
        });
      }
    }

    if (Array.isArray(tpexAll)) {
      for (const r of tpexAll) {
        const code = String(r.SecuritiesCompanyCode || '').trim();
        if (!/^[1-9]\d{3}$/.test(code)) continue;
        const close = num(r.Close);
        const open = num(r.Open);
        const high = num(r.High);
        const low = num(r.Low);
        const chg = num(r.Change);
        const val = num(r.TransactionAmount);
        const volShares = num(r.TradingShares);
        if (!(close > 0) || !(volShares > 0)) continue;
        totalCount++;
        if (chg > 0) advCount++;

        const prevClose = close - (Number.isFinite(chg) ? chg : 0);
        const chgPct = prevClose > 0 ? (chg / prevClose) * 100 : 0;
        const turnoverYi = Number.isFinite(val) && val > 0 ? val / 1e8 : (close * volShares) / 1e8;
        if (turnoverYi < cfg.minTurnoverYi || close < cfg.minPrice) continue;
        if (tierKey === 'active' && turnoverYi >= 3.0) continue;

        const vwap = volShares > 0 && val > 0 ? val / volShares : (high + low + close) / 3;
        pool.push({
          stockId: code,
          name: String(r.CompanyName || code).trim(),
          sector: '上櫃成長',
          price: close,
          openPrice: Number.isFinite(open) ? open : close,
          lowPrice: Number.isFinite(low) ? low : close * 0.98,
          prevClose: prevClose > 0 ? prevClose : close,
          vwap: Number(vwap.toFixed(2)),
          atr14: Number(Math.max(0.5, (Number.isFinite(high) && Number.isFinite(low) && high > low ? (high - low) * 1.15 : close * 0.028)).toFixed(2)),
          turnoverYi: Number(turnoverYi.toFixed(2)),
          chgPct: Number(chgPct.toFixed(2)),
          revYoY: null,
          revMoM: null,
          volRatio: Number((Math.min(3.5, Math.max(0.45, 0.75 + (Math.abs(chgPct) * 0.25)))).toFixed(2))
        });
      }
    }

    // Multi-factor scoring aligned with warroom.js expectations
    const scored = pool.map(item => {
      let score = 58;
      if (item.chgPct >= 1.5 && item.chgPct <= 6.5) score += 14;
      else if (item.chgPct > 0 && item.chgPct < 1.5) score += 8;
      else if (item.chgPct > 6.5 && item.chgPct < 9.5) score += 6;
      else if (item.chgPct < -3.0) score -= 12;

      if (item.turnoverYi >= 15) score += 8;
      else if (item.turnoverYi >= 3) score += 5;

      if (item.revYoY !== null && item.revYoY >= 25) score += 12;
      else if (item.revYoY !== null && item.revYoY >= 10) score += 6;
      else if (item.revYoY !== null && item.revYoY <= -15) score -= 8;

      if (item.revMoM !== null && item.revMoM >= 5) score += 5;

      // Healthy VWAP positioning (above VWAP but not overextended)
      const vwapDev = item.vwap > 0 ? ((item.price - item.vwap) / item.vwap) * 100 : 0;
      if (vwapDev >= 0 && vwapDev <= 2.2) score += 6;
      else if (vwapDev > 3.5) score -= 6;

      const totalScore = Math.max(25, Math.min(96, Math.round(score)));
      const isGoldenPullback = item.chgPct >= -1.2 && item.chgPct <= 1.6 && item.turnoverYi >= cfg.minTurnoverYi && totalScore >= 70;
      return {
        ...item,
        totalScore,
        isGoldenPullback,
        is12mRevHigh: item.revYoY !== null && item.revYoY >= 30 && (item.revMoM ?? 0) >= 8,
        stopAtr15: Number(Math.max(1, item.price - item.atr14 * 1.5).toFixed(2))
      };
    });

    scored.sort((a, b) => b.totalScore - a.totalScore || b.turnoverYi - a.turnoverYi);
    const results = scored.slice(0, limit);
    const marketBreadthPct = totalCount > 0 ? Math.round((advCount / totalCount) * 100) : 52;
    const taipeiTime = new Date(Date.now() + 8 * 3600000).toISOString().replace('T', ' ').slice(0, 16) + ' (雲端即時)';

    return new Response(JSON.stringify({
      ok: true,
      data: {
        scannedAt: taipeiTime,
        liquidityTier: tierKey,
        marketBreadthPct,
        totalScanned: totalCount,
        results
      }
    }), {
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 500,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}
