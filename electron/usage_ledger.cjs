const path = require('path');
const fs = require('fs');

function createUsageLedgerService(getUserDataDir) {
  function getUsageLedgerFile() {
    const dir = path.join(getUserDataDir());
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'yijie_usage_ledger.json');
  }

  function loadUsageLedger() {
    try {
      const fp = getUsageLedgerFile();
      if (fs.existsSync(fp)) {
        const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
        if (parsed && Array.isArray(parsed.records)) return parsed;
      }
    } catch (_) {}
    return { records: [], rateLimits: {} };
  }

  function recordUsageEvent(engineType, agentId, modelName, tokensIn = 0, tokensOut = 0, rateLimitInfo = null) {
    try {
      const ledger = loadUsageLedger();
      const now = Date.now();
      const cutoff = now - 31 * 24 * 60 * 60 * 1000;
      ledger.records = ledger.records.filter((r) => r && r.ts >= cutoff);
      ledger.records.push({
        ts: now,
        engineType,
        agentId,
        modelName,
        tokensIn: Number(tokensIn) || 0,
        tokensOut: Number(tokensOut) || 0,
      });
      if (rateLimitInfo && typeof rateLimitInfo === 'object') {
        ledger.rateLimits[engineType] = { ...rateLimitInfo, updatedAt: now };
      }
      const fp = getUsageLedgerFile();
      const tmp = fp + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(ledger), 'utf8');
      fs.renameSync(tmp, fp);
    } catch (_) {}
  }

  function getUsageStatsSummary() {
    const ledger = loadUsageLedger();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = startOfToday.getTime();
    const weekTs = now - 7 * 24 * 60 * 60 * 1000;

    const aggregate = (records) => {
      let totalCalls = 0;
      let totalTokensIn = 0;
      let totalTokensOut = 0;
      const byModelMap = new Map();

      for (const r of records) {
        totalCalls++;
        const tin = Number(r.tokensIn) || 0;
        const tout = Number(r.tokensOut) || 0;
        totalTokensIn += tin;
        totalTokensOut += tout;
        const key = `${r.engineType || 'unknown'}::${r.modelName || 'default'}`;
        const cur = byModelMap.get(key) || {
          engineType: r.engineType || 'unknown',
          modelName: r.modelName || 'default',
          calls: 0,
          tokensIn: 0,
          tokensOut: 0,
          lastTs: 0,
        };
        cur.calls++;
        cur.tokensIn += tin;
        cur.tokensOut += tout;
        if ((r.ts || 0) > cur.lastTs) cur.lastTs = r.ts || 0;
        byModelMap.set(key, cur);
      }

      const byModel = Array.from(byModelMap.values()).sort((a, b) => b.calls - a.calls);
      return { totalCalls, totalTokensIn, totalTokensOut, byModel };
    };

    const todayRecords = ledger.records.filter((r) => r && r.ts >= todayTs);
    const weekRecords = ledger.records.filter((r) => r && r.ts >= weekTs);

    return {
      today: aggregate(todayRecords),
      week: aggregate(weekRecords),
      totalRecorded: ledger.records.length,
    };
  }

  return {
    getUsageLedgerFile,
    loadUsageLedger,
    recordUsageEvent,
    getUsageStatsSummary,
  };
}

module.exports = {
  createUsageLedgerService,
};
