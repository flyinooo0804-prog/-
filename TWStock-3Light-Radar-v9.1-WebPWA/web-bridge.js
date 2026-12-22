/**
 * web-bridge.js — Standalone Web / PWA Bridge for Phone, Tablet & Desktop Chrome/Safari
 * Transparently shims chrome.storage.local (via localStorage) and chrome.runtime.sendMessage
 * (via same-origin Cloudflare Pages Functions /api/scan & /api/proxy) when not running inside a Chrome Extension.
 */
(function () {
  'use strict';

  const IS_REAL_EXT = typeof window.chrome !== 'undefined' && Boolean(window.chrome.runtime && window.chrome.runtime.id);
  if (IS_REAL_EXT) return; // Running inside desktop Chrome extension — keep native APIs untouched

  const PREFIX = 'twstock_radar_pwa_';
  const listeners = [];
  const isHttpOrigin = /^https?:$/i.test(window.location.protocol);

  function readKey(k) {
    try {
      const raw = window.localStorage.getItem(PREFIX + k);
      return raw === null ? undefined : JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  function writeKey(k, v) {
    try {
      window.localStorage.setItem(PREFIX + k, JSON.stringify(v));
    } catch {}
  }

  async function apiFetchJson(path) {
    if (!isHttpOrigin) return { ok: false, error: '目前為本機離線開啟，請部署到免費 Cloudflare Pages 以啟用即時掃描' };
    try {
      const res = await fetch(path, { cache: 'no-store' });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return await res.json();
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  window.chrome = {
    storage: {
      local: {
        async get(keys) {
          const out = {};
          if (!keys) {
            for (let i = 0; i < window.localStorage.length; i++) {
              const full = window.localStorage.key(i);
              if (full && full.startsWith(PREFIX)) {
                const k = full.slice(PREFIX.length);
                const val = readKey(k);
                if (val !== undefined) out[k] = val;
              }
            }
            return out;
          }
          const arr = Array.isArray(keys) ? keys : [keys];
          arr.forEach(k => {
            const val = readKey(k);
            if (val !== undefined) out[k] = val;
          });
          return out;
        },
        async set(obj) {
          const changes = {};
          Object.entries(obj || {}).forEach(([k, v]) => {
            const oldValue = readKey(k);
            writeKey(k, v);
            changes[k] = { oldValue, newValue: v };
          });
          listeners.forEach(fn => {
            try { fn(changes, 'local'); } catch {}
          });
        },
        async remove(keys) {
          const arr = Array.isArray(keys) ? keys : [keys];
          arr.forEach(k => { try { window.localStorage.removeItem(PREFIX + k); } catch {} });
        }
      },
      onChanged: {
        addListener(fn) {
          if (typeof fn === 'function') listeners.push(fn);
        }
      }
    },
    runtime: {
      id: 'twstock-radar-web-pwa',
      async sendMessage(msg) {
        if (!msg || !msg.type) return { ok: false };
        if (msg.type === 'RUN_FULL_MARKET_SCAN') {
          const tier = ['large', 'standard', 'active'].includes(msg.liquidityTier) ? msg.liquidityTier : 'standard';
          const limit = Number(msg.limit) || 35;
          const res = await apiFetchJson(`/api/scan?tier=${encodeURIComponent(tier)}&limit=${limit}`);
          if (res?.ok && res.data) {
            await window.chrome.storage.local.set({ latestDailyMarketScan: res.data, liquidityTier: tier });
          }
          return res;
        }
        if (msg.type === 'GET_US_LEADS') {
          return await apiFetchJson('/api/scan?mode=us_leads');
        }
        if (msg.type === 'GET_MARKET_REGIME') {
          const latest = readKey('latestDailyMarketScan');
          return {
            ok: true,
            data: {
              marketBreadthPct: latest?.marketBreadthPct ?? 55,
              taiexChangePct: 0
            }
          };
        }
        if (msg.type === 'VERIFY_PICK_SCORECARD') {
          return { ok: true, data: { rows: [], factorStats: [] } };
        }
        return { ok: false, error: 'Unsupported web message type' };
      }
    }
  };

  // Wire up Quick Equity (in NT$ 10k / 萬元) + Export/Import Backup after DOM loads
  window.addEventListener('DOMContentLoaded', () => {
    const qEq = document.getElementById('quick-equity-wan');
    const kEq = document.getElementById('kelly-equity');
    const kPeak = document.getElementById('kelly-peak-equity');
    const savedEq = readKey('userEquityNT');
    if (savedEq && Number(savedEq) >= 10000 && kEq && kPeak) {
      kEq.value = String(savedEq);
      kPeak.value = String(Math.max(Number(savedEq), Number(readKey('userPeakEquityNT')) || Number(savedEq)));
      if (qEq) qEq.value = String(Math.round(Number(savedEq) / 10000));
    } else if (qEq && kEq) {
      qEq.value = String(Math.round((Number(kEq.value) || 3000000) / 10000));
    }

    if (qEq && kEq) {
      qEq.addEventListener('change', () => {
        const wan = Math.max(10, Number(qEq.value) || 300);
        const nt = Math.round(wan * 10000);
        kEq.value = String(nt);
        if (kPeak && Number(kPeak.value) < nt) kPeak.value = String(nt);
        writeKey('userEquityNT', nt);
        writeKey('userPeakEquityNT', Math.max(nt, Number(kPeak?.value) || nt));
        kEq.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    const expBtn = document.getElementById('btn-web-export');
    const impBtn = document.getElementById('btn-web-import');
    const impFile = document.getElementById('input-web-import');
    if (expBtn) {
      expBtn.addEventListener('click', async () => {
        const all = await window.chrome.storage.local.get(null);
        const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `twstock-radar-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      });
    }
    if (impBtn && impFile) {
      impBtn.addEventListener('click', () => impFile.click());
      impFile.addEventListener('change', async () => {
        const file = impFile.files && impFile.files[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          if (parsed && typeof parsed === 'object') {
            await window.chrome.storage.local.set(parsed);
            window.location.reload();
          }
        } catch {}
      });
    }

    // Auto-run initial live scan once when deployed on Cloudflare Pages and no scan exists yet
    if (isHttpOrigin && !readKey('latestDailyMarketScan')) {
      setTimeout(() => {
        const btn = document.getElementById('btn-run-full-pipeline');
        if (btn) btn.click();
      }, 600);
    }
  });
})();
