#!/usr/bin/env node
// FriesGo Global V3.2 Verification Suite:
// - Additive 0007_v3_2_intel_warehouse.sql migration & dynamic V7 schema probe
// - Fail-closed internal ingest auth & team session auth on /api/intel/*
// - Idempotent multi-source ingestion, automatic product/country/stage classification, repeat-winner buyer aggregation
// - 1-click CRM claim into `companies` + `company_contacts` with dedupe protection
// - Global country social/IM & local portal router (`js/fg-channels.js`)

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");

function createD1Adapter(sqliteDb) {
  function makeStmt(sql, boundArgs = []) {
    return {
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first() {
        const stmt = sqliteDb.prepare(sql);
        const row = stmt.get(...boundArgs);
        return row === undefined ? null : row;
      },
      async all() {
        const stmt = sqliteDb.prepare(sql);
        const results = stmt.all(...boundArgs);
        return { results, success: true };
      },
      async run() {
        const stmt = sqliteDb.prepare(sql);
        const info = stmt.run(...boundArgs);
        return {
          success: true,
          meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) },
        };
      },
    };
  }
  return {
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function callApi(worker, env, method, pathname, { token, headers = {}, body } = {}) {
  const reqHeaders = new Headers(headers);
  if (token) reqHeaders.set("Authorization", `Bearer ${token}`);
  if (body !== undefined && !reqHeaders.has("Content-Type")) {
    reqHeaders.set("Content-Type", "application/json");
  }
  const req = new Request(`https://api.test${pathname}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

(async () => {
  const sqlite = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers/friesgo-api/migrations");
  for (const f of [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
    "0007_v3_2_intel_warehouse.sql",
  ]) {
    sqlite.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  const db = createD1Adapter(sqlite);
  const workerMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/index.js")).href);
  const worker = workerMod.default;

  const env = {
    DB: db,
    ENVIRONMENT: "staging",
    AUTH_PEPPER: "test_pepper_v32_0001",
    TOTP_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
    BOOTSTRAP_ENABLED: "1",
    BOOTSTRAP_SECRET: "boot_secret_v32_test_001",
    OPS_SERVICE_TOKEN: "ops_tok_v32_secret",
    V3_SLICE1_ENABLED: "1",
    V31_AI_ASSIST_ENABLED: "0",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io",
  };

  // 1. Health check reports V3.2 & schemaVersion 7
  const h = await callApi(worker, env, "GET", "/api/health");
  assert.equal(h.status, 200);
  assert.equal(h.data.schemaVersion, 7);
  assert.equal(h.data.expectedSchemaVersion, 7);
  assert.equal(h.data.schemaReady, true);
  assert.equal(h.data.version, "v3.2");
  console.log("PASS V3.2-1: 0007 migration & dynamic schemaVersion=7 / version=v3.2 verified");

  // 2. Bootstrap admin & get session token
  const boot = await callApi(worker, env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss_v32", password: "BossPassword123!", display_name: "老板V32" },
  });
  assert.ok([200, 201].includes(boot.status), `bootstrap failed: ${boot.status} ${JSON.stringify(boot.data)}`);
  const loginRes = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "boss_v32", password: "BossPassword123!" },
  });
  assert.equal(loginRes.status, 200);
  const adminToken = loginRes.data.token;
  assert.ok(adminToken);
  const totpMod = await import(pathToFileURL(path.join(ROOT, "workers/friesgo-api/src/totp.js")).href);
  const totpSetup = await callApi(worker, env, "POST", "/api/auth/totp/setup", { token: adminToken });
  assert.equal(totpSetup.status, 200);
  const totpConfirm = await callApi(worker, env, "POST", "/api/auth/totp/confirm", {
    token: adminToken,
    body: { totp_code: await totpMod.generateTotpCode(totpSetup.data.secretBase32) },
  });
  assert.equal(totpConfirm.status, 200);

  // 3. Fail-closed auth checks on ingest & team endpoints
  const badIngest1 = await callApi(worker, env, "POST", "/api/internal/intel/ingest", {
    headers: { "X-OPS-Service-Token": "wrong", "X-OPS-Env": "staging" },
    body: { feed: { items: [] } },
  });
  assert.equal(badIngest1.status, 401);

  const badIngest2 = await callApi(worker, env, "POST", "/api/internal/intel/ingest", {
    token: adminToken,
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: { feed: { items: [] } },
  });
  assert.equal(badIngest2.status, 403, "User Bearer token MUST be rejected on /api/internal/intel/ingest");

  const unauthSummary = await callApi(worker, env, "GET", "/api/intel/summary");
  assert.equal(unauthSummary.status, 401);
  console.log("PASS V3.2-2: Fail-closed service-token & Bearer guards on /api/internal/intel/ingest and /api/intel/* verified");

  // 4. Auto-ingest multi-source feed (awards + repeat winner + design institute + EBRD district heating + tender with email)
  const sampleFeed = {
    updatedDate: "2026-11-30",
    items: [
      {
        id: "wb_aw_OP9001",
        cat: "award",
        catLabel: "🏆 中标总包商",
        country: "Kazakhstan",
        countryCn: "哈萨克斯坦",
        region: "中亚",
        date: "2026-11-28",
        awardDate: "2026-11-28",
        contractor: "ALMATY HEAT EPC LTD",
        contractPrice: "USD 4,200,000",
        title: "Almaty District Heating Network Rehabilitation and Boiler Valves",
        titleCn: "哈萨克斯坦阿拉木图集中供热管网与锅炉阀门改造",
        productsCn: "热力保温管、高温供热阀门、换热站循环泵 & 锅炉配套",
        source: "世界银行授标公告 API",
        url: "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP9001",
      },
      {
        id: "wb_aw_OP9002",
        cat: "award",
        catLabel: "🏆 中标总包商",
        country: "Kazakhstan",
        countryCn: "哈萨克斯坦",
        region: "中亚",
        date: "2026-11-29",
        awardDate: "2026-11-29",
        contractor: "ALMATY HEAT EPC LTD",
        contractPrice: "USD 1,850,000",
        title: "Astana Pump Station Valves and Steel Pipes",
        titleCn: "阿斯塔纳泵站阀门与钢管采购",
        productsCn: "工业阀门、离心/排涝水泵、管道法兰",
        source: "世界银行授标公告 API",
        url: "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP9002",
      },
      {
        id: "wb_cs_OP9003",
        cat: "design",
        catLabel: "📐 设计院/前期设计",
        country: "Uzbekistan",
        countryCn: "乌兹别克斯坦",
        region: "中亚",
        date: "2026-11-27",
        awardDate: "2026-11-27",
        contractor: "TASHKENT ENGINEERING DESIGN INSTITUTE",
        contractPrice: "USD 620,000",
        title: "Detailed Engineering Design for District Heating and Solar Substation",
        titleCn: "乌兹别克斯坦区域供热与光伏变电站详细工程设计",
        productsCn: "热力保温管、电力电缆、配电变压器",
        contactEmail: "chief.design@tedi.uz",
        source: "世界银行设计院中标 API",
        url: "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP9003",
      },
      {
        id: "news_0",
        cat: "news",
        catLabel: "线索 · EBRD热力与基建",
        country: "Turkey (Türkiye)",
        countryCn: "土耳其",
        region: "欧亚",
        date: "2026-11-29",
        title: "EBRD finances €80m district heating and municipal water modernization",
        titleCn: "欧开行融资8000万欧元推进土耳其供热与市政水务升级",
        productsCn: "热力保温管、供热阀门、水泵",
        source: "EBRD",
        url: "https://www.ebrd.com/news/2026/turkey-district-heating.html",
      },
    ],
  };

  const ing1 = await callApi(worker, env, "POST", "/api/internal/intel/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: { feed: sampleFeed },
  });
  assert.equal(ing1.status, 200);
  assert.equal(ing1.data.insertedNew, 4);
  assert.equal(ing1.data.updatedExisting, 0);
  assert.equal(ing1.data.totalArchiveItems, 4);
  assert.equal(ing1.data.totalBuyers, 2, "2 unique buyers: ALMATY HEAT EPC (2 awards aggregated!) + TASHKENT DESIGN INSTITUTE");

  // Re-ingest exact same feed -> idempotent (0 new, buyer project_count stays 2, NOT 4!)
  const ing2 = await callApi(worker, env, "POST", "/api/internal/intel/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: { feed: sampleFeed },
  });
  assert.equal(ing2.status, 200);
  assert.equal(ing2.data.insertedNew, 0);
  assert.equal(ing2.data.updatedExisting, 4);
  assert.equal(ing2.data.totalArchiveItems, 4);

  const sumRes = await callApi(worker, env, "GET", "/api/intel/summary", { token: adminToken });
  assert.equal(sumRes.status, 200);
  assert.equal(sumRes.data.summary.totalItems, 4);
  assert.equal(sumRes.data.summary.totalBuyers, 2);
  assert.equal(sumRes.data.summary.repeatBuyers, 1, "ALMATY HEAT EPC LTD must be flagged as repeat winner");
  assert.equal(sumRes.data.summary.itemsWithContact, 1);

  const heatRes = await callApi(worker, env, "GET", "/api/intel/items?product=heating", { token: adminToken });
  assert.equal(heatRes.status, 200);
  assert.equal(heatRes.data.total, 3, "3 heating items auto-classified");

  const designRes = await callApi(worker, env, "GET", "/api/intel/items?cat=design&has_contact=1", { token: adminToken });
  assert.equal(designRes.status, 200);
  assert.equal(designRes.data.total, 1);
  assert.equal(designRes.data.items[0].buyer_name, "TASHKENT ENGINEERING DESIGN INSTITUTE");

  const repeatRes = await callApi(worker, env, "GET", "/api/intel/buyers?min_projects=2", { token: adminToken });
  assert.equal(repeatRes.status, 200);
  assert.equal(repeatRes.data.total, 1);
  assert.equal(repeatRes.data.buyers[0].project_count, 2, "Idempotent re-ingest must NOT double-count buyer project_count");
  assert.equal(repeatRes.data.buyers[0].award_count, 2);
  console.log("PASS V3.2-3: Idempotent ingest, product/stage auto-classification & repeat-winner buyer aggregation verified");

  // 5. 1-Click CRM Claim + Dedupe guard
  const claim1 = await callApi(worker, env, "POST", "/api/intel/items/wb_cs_OP9003/claim", { token: adminToken });
  assert.equal(claim1.status, 201);
  assert.equal(claim1.data.alreadyClaimed, false);
  assert.ok(claim1.data.companyId);

  const claim2 = await callApi(worker, env, "POST", "/api/intel/items/wb_cs_OP9003/claim", { token: adminToken });
  assert.equal(claim2.status, 200);
  assert.equal(claim2.data.alreadyClaimed, true);
  assert.equal(claim2.data.companyId, claim1.data.companyId);

  const compRow = sqlite.prepare("SELECT * FROM companies WHERE id = ?").get(claim1.data.companyId);
  assert.equal(compRow.canonical_name, "TASHKENT ENGINEERING DESIGN INSTITUTE");
  assert.equal(compRow.website_domain, "tedi.uz");
  assert.equal(compRow.org_id, "org_friesgo_main", "QA01: Claimed company MUST explicitly bind org_id='org_friesgo_main'");
  const ctRow = sqlite.prepare("SELECT * FROM company_contacts WHERE company_id = ?").get(claim1.data.companyId);
  assert.equal(ctRow.email, "chief.design@tedi.uz");

  // 5b. Hygiene guard: garbage buyer names ("西非首单", "挪威") must NOT enter intel_buyers; public email domain (gmail.com) must NOT become website_domain on claim; malformed UID -> 400
  const ingHygiene = await callApi(worker, env, "POST", "/api/internal/intel/ingest", {
    headers: { "X-OPS-Service-Token": env.OPS_SERVICE_TOKEN, "X-OPS-Env": "staging" },
    body: {
      feed: {
        updatedDate: "2026-12-01",
        items: [
          {
            id: "news_noise_1",
            cat: "news",
            country: "Nigeria",
            countryCn: "尼日利亚",
            region: "非洲",
            title: "西非首单落地",
            entity: "西非首单",
            url: "https://example.com/noise1",
          },
          {
            id: "wb_OP9999",
            cat: "loan",
            country: "Cote d'Ivoire",
            countryCn: "科特迪瓦",
            region: "非洲",
            title: "Urban Drainage Works",
            entity: "ABIDJAN DRAINAGE UNIT",
            contactEmail: "procurement.unit@gmail.com",
            url: "https://projects.worldbank.org/en/projects-operations/procurement-detail/OP9999",
          },
        ],
      },
    },
  });
  assert.equal(ingHygiene.status, 200);
  const badBuyerRow = sqlite.prepare("SELECT * FROM intel_buyers WHERE buyer_name IN ('西非首单', '挪威')").get();
  assert.equal(badBuyerRow, undefined, "Garbage headline slogans/countries must never pollute intel_buyers");
  const claimGmail = await callApi(worker, env, "POST", "/api/intel/items/wb_OP9999/claim", { token: adminToken });
  assert.equal(claimGmail.status, 201);
  const gmailComp = sqlite.prepare("SELECT website_domain, org_id FROM companies WHERE id = ?").get(claimGmail.data.companyId);
  assert.equal(gmailComp.website_domain, "", "Public email domains like gmail.com must NEVER be saved as companies.website_domain");
  assert.equal(gmailComp.org_id, "org_friesgo_main");
  const badUidRes = await callApi(worker, env, "POST", "/api/intel/items/%E0%A4%A/claim", { token: adminToken });
  assert.equal(badUidRes.status, 400, "Malformed percent-encoding in item UID must return 400 instead of 500");
  console.log("PASS V3.2-4: 1-click CRM claim, duplicate guard, public email domain isolation, garbage buyer filter & malformed UID 400 verified");

  // 5c. QA01 Multi-Tenant Isolation & Org-Scoped Dedupe Counterexamples
  const nowIsoTs = new Date().toISOString();
  // Create isolated independent_trial org & user via direct registration or SQL + login
  sqlite.prepare(
    `INSERT INTO orgs (id, name, org_type, status, created_at, updated_at)
     VALUES ('org_trial_qa01', 'External Trial Org', 'independent_trial', 'active', ?, ?)`
  ).run(nowIsoTs, nowIsoTs);
  const createTrial = await callApi(worker, env, "POST", "/api/admin/employees", {
    token: adminToken,
    body: {
      login_id: "trial_user_qa01",
      password: "TrialPassword123!",
      display_name: "外部试用用户",
      role: "staff",
      totp_code: totpSetup.data.recoveryCodes[0],
    },
  });
  assert.ok([200, 201].includes(createTrial.status), `create trial user failed: ${createTrial.status} ${JSON.stringify(createTrial.data)}`);
  const trialEmpId = createTrial.data.employee.id;
  // Move trial user exclusively into org_trial_qa01 (remove any auto-created main-org membership)
  sqlite.prepare("DELETE FROM org_memberships WHERE employee_id = ?").run(trialEmpId);
  sqlite.prepare(
    `INSERT INTO org_memberships (id, org_id, employee_id, role, status, created_at, updated_at)
     VALUES ('mem_trial_qa01', 'org_trial_qa01', ?, 'independent_user', 'active', ?, ?)`
  ).run(trialEmpId, nowIsoTs, nowIsoTs);
  const trialLogin = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "trial_user_qa01", password: "TrialPassword123!" },
  });
  assert.equal(trialLogin.status, 200);
  const trialToken = trialLogin.data.token;

  const companiesBeforeDenied = sqlite.prepare("SELECT COUNT(*) AS cnt FROM companies").get().cnt;
  for (const [m, p] of [
    ["GET", "/api/intel/summary"],
    ["GET", "/api/intel/items"],
    ["GET", "/api/intel/buyers"],
    ["POST", "/api/intel/items/wb_aw_OP9001/claim"],
  ]) {
    const denied = await callApi(worker, env, m, p, { token: trialToken });
    assert.equal(denied.status, 403, `QA01: independent_trial user MUST receive 403 on ${m} ${p}, got ${denied.status}`);
    assert.equal(denied.data.code, "FORBIDDEN_LEGACY_POOL");
  }
  // Non-main X-FG-Org-Id header on main-org admin MUST also be blocked with 403
  const nonMainHeaderRes = await callApi(worker, env, "GET", "/api/intel/items", {
    token: adminToken,
    headers: { "X-FG-Org-Id": "org_trial_qa01" },
  });
  assert.equal(nonMainHeaderRes.status, 403);
  assert.equal(nonMainHeaderRes.data.code, "FORBIDDEN_LEGACY_POOL");

  // Disabled main-org membership MUST be blocked with 403 ORG_MEMBERSHIP_DISABLED
  const createDis = await callApi(worker, env, "POST", "/api/admin/employees", {
    token: adminToken,
    body: {
      login_id: "disabled_main_qa01",
      password: "DisPassword123!",
      display_name: "停用主组织成员",
      role: "staff",
      totp_code: totpSetup.data.recoveryCodes[1],
    },
  });
  assert.ok([200, 201].includes(createDis.status));
  const disEmpId = createDis.data.employee.id;
  sqlite.prepare("DELETE FROM org_memberships WHERE employee_id = ?").run(disEmpId);
  sqlite.prepare(
    `INSERT INTO org_memberships (id, org_id, employee_id, role, status, created_at, updated_at)
     VALUES ('mem_dis_qa01', 'org_friesgo_main', ?, 'staff', 'disabled', ?, ?)`
  ).run(disEmpId, nowIsoTs, nowIsoTs);
  const disLogin = await callApi(worker, env, "POST", "/api/auth/login", {
    body: { login_id: "disabled_main_qa01", password: "DisPassword123!" },
  });
  assert.equal(disLogin.status, 200);
  const disToken = disLogin.data.token;
  const disSummary = await callApi(worker, env, "GET", "/api/intel/summary", { token: disToken });
  assert.equal(disSummary.status, 403);
  assert.equal(disSummary.data.code, "ORG_MEMBERSHIP_DISABLED");
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS cnt FROM companies").get().cnt,
    companiesBeforeDenied,
    "QA01: Denied claims must never create company rows"
  );

  // Cross-tenant dedupe isolation: a same-name company in org_trial_qa01 MUST NOT collide with org_friesgo_main claim!
  sqlite.prepare(
    `INSERT INTO companies (
      id, org_id, canonical_name, norm_name, country_en, city,
      website, website_domain, industry_type, buyer_type, product_summary, note,
      derived_contact_status, created_by, created_at, updated_at
    ) VALUES ('cmp_other_tenant_almaty', 'org_trial_qa01', 'ALMATY HEAT EPC LTD', 'almaty heat epc', 'Kazakhstan', '', '', '', 'trial', 'contractor', '', '', 'uncontacted', ?, ?, ?)`
  ).run(trialEmpId, nowIsoTs, nowIsoTs);
  const claimCrossOrg = await callApi(worker, env, "POST", "/api/intel/items/wb_aw_OP9001/claim", { token: adminToken });
  assert.equal(claimCrossOrg.status, 201, "QA01: Main-org claim must NOT match or link to another tenant's company!");
  assert.equal(claimCrossOrg.data.alreadyClaimed, false);
  assert.notEqual(claimCrossOrg.data.companyId, "cmp_other_tenant_almaty");
  const mainClaimedAlmaty = sqlite.prepare("SELECT org_id FROM companies WHERE id = ?").get(claimCrossOrg.data.companyId);
  assert.equal(mainClaimedAlmaty.org_id, "org_friesgo_main");
  console.log("PASS V3.2-4b: QA01 multi-tenant isolation (403 on trial/disabled/non-main header + org-scoped dedupe) verified");

  // 6. Verify js/fg-channels.js global country IM/social & local portal router (EN + CN lookup, QA04 & QA09)
  const sandbox = { window: {} };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/fg-channels.js"), "utf8"), sandbox);
  const ch = sandbox.FG_CHANNELS;
  assert.ok(ch && typeof ch.getCountryChannel === "function");
  assert.equal(ch.getCountryChannel("Kazakhstan", "中亚").primaryIm, "WhatsApp");
  assert.ok(ch.getCountryChannel("Kazakhstan", "中亚").secondaryIm.includes("Telegram"));
  assert.equal(ch.getCountryChannel("Belarus", "东欧").primaryIm, "Telegram / Viber");
  assert.equal(ch.getCountryChannel("Mongolia", "东亚").primaryIm, "Facebook Messenger / 微信");
  assert.equal(ch.getCountryChannel("Vietnam", "东南亚").primaryIm, "Zalo");
  assert.equal(ch.getCountryChannel("越南", "东南亚").primaryIm, "Zalo", "Chinese country lookup must resolve Vietnam -> Zalo");
  assert.equal(ch.getCountryChannel("乌克兰", "欧洲").primaryIm, "Telegram / Viber");
  assert.equal(ch.getCountryChannel("Thailand", "东南亚").primaryIm, "LINE");
  assert.equal(ch.getCountryChannel("Saudi Arabia", "中东").primaryIm, "WhatsApp");
  assert.ok(ch.getCountryChannel("Germany", "欧洲").primaryIm.includes("LinkedIn"));
  assert.equal(ch.getCountryChannel("Tajikistan", "中亚").primaryIm, "Telegram", "Central Asia regional fallback must return Telegram");
  assert.ok(ch.getCountryChannel("Oman", "Western Asia").pitchTip.includes("中东"), "Oman/Western Asia must map to Middle East fallback (NOT Romania!)");
  assert.ok(ch.getCountryChannel("Niger", "Western Africa").pitchTip.includes("非洲"), "Niger/Western Africa must map to Africa fallback (NOT Nigeria!)");
  assert.ok(Object.keys(ch.COUNTRY_PROFILES).length >= 43, `QA09: Expected >=43 dedicated countries, got ${Object.keys(ch.COUNTRY_PROFILES).length}`);
  assert.ok(ch.listAllPortals().length >= 30, `QA09: Expected >=30 unified official portals, got ${ch.listAllPortals().length}`);
  for (const c of ["Australia", "New Zealand", "Singapore", "Canada", "United Kingdom", "France", "Italy", "Spain", "Argentina", "Pakistan"]) {
    assert.ok(ch.COUNTRY_PROFILES[c], `QA09: Missing dedicated channel profile for ${c}`);
  }
  for (const pKey of ["ungm", "gebiz", "etimad", "pncp", "mercadoPublico", "vneps", "inaproc", "etendersZa"]) {
    assert.ok(ch.PORTALS[pKey] && ch.PORTALS[pKey].url.startsWith("https://"), `QA09: Missing unified official portal ${pKey}`);
  }
  const allTips = [
    ...Object.values(ch.COUNTRY_PROFILES).map((p) => p.pitchTip || ""),
    ...Object.values(ch.REGION_DEFAULTS).map((p) => p.pitchTip || ""),
  ].join("\n");
  for (const banned of ["回复率翻倍", "回复率远高于", "精准度极高", "效果最好"]) {
    assert.ok(!allTips.includes(banned), `QA04: Unverified superlative/multiplier claim '${banned}' must not exist in fg-channels.js`);
  }

  // 7. Verify morning brief stats math parity includes 设计院 when design > 0
  const { buildFrozenEditionPayload } = await import(pathToFileURL(path.join(ROOT, "workers/shared/ops_ledger.js")).href);
  const frozen = buildFrozenEditionPayload({
    editionId: "2026-12-01:morning_0725",
    slot: "morning_0725",
    editionRevision: 1,
    siteBase: "https://jasunmr389-ship-it.github.io/friesgo-market",
    feed: {
      updatedDate: "2026-12-01",
      updatedCn: "2026-12-01 07:00 北京时间",
      stats: { total: 15, award: 4, design: 2, loan: 3, news: 5, weather: 1 },
      sourcesStatus: {},
      items: [],
    },
  });
  assert.equal(
    frozen.templateData.stats.value,
    "共15条（中标4｜设计院2｜招标3｜扩产5｜灾害1）",
    "Morning brief stats line must include 设计院 count so parts sum to total"
  );
  // 8. Verify js/fg-intel-ui.js reads real FG_CLOUD session token (prevents logged-in user seeing auth gate!)
  const intelUiSrc = fs.readFileSync(path.join(ROOT, "js/fg-intel-ui.js"), "utf8");
  assert.ok(intelUiSrc.includes("FG_CLOUD.getState"), "fg-intel-ui.js must read FG_CLOUD.getState().session.token");
  assert.ok(intelUiSrc.includes("friesgo_cloud_session_v1"), "fg-intel-ui.js must fallback to friesgo_cloud_session_v1");
  assert.ok(!intelUiSrc.includes("fg_cloud_token_v1"), "fg-intel-ui.js must not reference nonexistent fg_cloud_token_v1");
  console.log("PASS V3.2-5: Global country social/IM router (43 countries + 30 official portals + QA04 copy guard), brief stats parity & FG_CLOUD auth binding verified");

  console.log("\n✅ ALL V3.2 INTEL WAREHOUSE, QA01 TENANT ISOLATION, BUYER AGGREGATION & COUNTRY CHANNEL GATES PASSED!");
})().catch((err) => {
  console.error("V3.2 VERIFICATION FAILED:", err);
  process.exit(1);
});
