// FriesGo Global Batch 4 Step 1 — Filter Mutual-Exclusion Fix, Card Provenance Link, Right-Side Detail Drawer & Decision 3B Email TDD Suite
// Strictly tests in-memory D1 + real Worker fetch + VM sandbox on fg-playbooks-v6.js + static DOM/UI wiring contracts.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import worker from "../workers/friesgo-api/src/index.js";
import { generateTotpCode } from "../workers/friesgo-api/src/totp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createFullSchemaD1() {
  const raw = new DatabaseSync(":memory:");
  const migDir = path.join(ROOT, "workers", "friesgo-api", "migrations");
  const files = [
    "0001_init.sql",
    "0004_v3_slice1_orgs_acq_dispatch.sql",
    "0005_v3_1_social_assist.sql",
    "0006_v3_1_collab_and_targets.sql",
    "0007_v3_2_intel_warehouse.sql",
    "0008_v4_autosocial_harvest.sql",
    "0009_v4_enrichment_and_rfq_visits.sql",
    "0010_v4_outreach_and_roi.sql",
    "0011_v5_self_evolving_flywheel.sql",
    "0012_v6_unified_pool_and_triage.sql",
  ];
  for (const f of files) {
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }

  function wrapStmt(sql, params = []) {
    return {
      bind(...args) {
        return wrapStmt(sql, args);
      },
      async first() {
        const row = raw.prepare(sql).get(...params);
        return row === undefined ? null : { ...row };
      },
      async all() {
        const rows = raw.prepare(sql).all(...params);
        return { results: rows.map((r) => ({ ...r })), success: true };
      },
      async run() {
        const info = raw.prepare(sql).run(...params);
        return {
          success: true,
          meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) },
        };
      },
    };
  }

  return {
    raw,
    prepare(sql) {
      return wrapStmt(sql, []);
    },
    async batch(stmts) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const st of stmts) results.push(await st.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        try { raw.exec("ROLLBACK"); } catch {}
        throw e;
      }
    },
  };
}

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    ENVIRONMENT: "staging",
    V3_SLICE1_ENABLED: "1",
    ALLOWED_ORIGINS: "https://jasunmr389-ship-it.github.io,http://127.0.0.1",
    AUTH_PEPPER: "batch4_test_pepper_32_chars_minimum_1234",
    TOTP_ENC_KEY: Buffer.alloc(32, 5).toString("base64"),
    BOOTSTRAP_SECRET: "batch4_boot_secret_one_time_9876543210",
    OPS_SERVICE_TOKEN: "batch4_ops_service_token_secret_987654321",
    LOCK_TTL_SECONDS: "600",
    SESSION_TTL_DAYS: "30",
    ...overrides,
  };
}

async function req(env, method, pathname, { token, body, headers = {}, origin = "https://jasunmr389-ship-it.github.io" } = {}) {
  const hdrs = { ...headers };
  if (origin) hdrs.Origin = origin;
  if (token) hdrs.Authorization = `Bearer ${token}`;
  if (body !== undefined) hdrs["Content-Type"] = "application/json";
  const r = await worker.fetch(
    new Request(`https://api.test${pathname}`, {
      method,
      headers: hdrs,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
    env
  );
  const text = await r.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: r.status, headers: r.headers, json };
}

async function setupBossAndStaff(env, db) {
  const boot = await req(env, "POST", "/api/auth/bootstrap", {
    headers: { "X-Bootstrap-Secret": env.BOOTSTRAP_SECRET },
    body: { login_id: "boss", display_name: "总负责人", password: "BossPassword123" },
  });
  assert.equal(boot.status, 201);
  const bossLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "boss", password: "BossPassword123" },
  });
  const bossToken = bossLogin.json.token;

  const setup = await req(env, "POST", "/api/auth/totp/setup", { token: bossToken });
  const recoveryCodes = setup.json.recoveryCodes;
  const confirm = await req(env, "POST", "/api/auth/totp/confirm", {
    token: bossToken,
    body: { totp_code: await generateTotpCode(setup.json.secretBase32) },
  });
  assert.equal(confirm.status, 200);

  const cStaff = await req(env, "POST", "/api/admin/employees", {
    token: bossToken,
    body: { login_id: "alice", display_name: "业务员A", role: "staff", password: "AlicePassword123", totp_code: recoveryCodes[0] },
  });
  assert.equal(cStaff.status, 201);
  const sLogin = await req(env, "POST", "/api/auth/login", {
    body: { login_id: "alice", password: "AlicePassword123" },
  });

  const now = new Date().toISOString();
  for (const [id, empId, role] of [
    ["mem_boss", boot.json.employee.id, "super_admin"],
    ["mem_alice", cStaff.json.employee.id, "staff"],
  ]) {
    db.raw
      .prepare(
        `INSERT OR IGNORE INTO org_memberships (id, org_id, employee_id, role, status, can_finance_settle, created_at, updated_at)
         VALUES (?, 'org_friesgo_main', ?, ?, 'active', 0, ?, ?)`
      )
      .run(id, empId, role, now, now);
  }

  return {
    bossId: boot.json.employee.id,
    bossToken,
    staffId: cStaff.json.employee.id,
    staffToken: sLogin.json.token,
  };
}

// =========================================================================
// 1. Backend Filter Mutual-Exclusion Guard (pool_stage vs bucket)
// =========================================================================
test("Batch 4 [Filter-Mutex]: GET /api/companies lets explicit bucket override conflicting pool_stage instead of returning 0 rows", async () => {
  const db = createFullSchemaD1();
  const env = makeEnv(db);
  const users = await setupBossAndStaff(env, db);
  const now = new Date().toISOString();

  db.raw.exec("BEGIN IMMEDIATE");
  const insComp = db.raw.prepare(
    `INSERT INTO companies (id, org_id, canonical_name, norm_name, country_en, pool_stage, created_by, updated_by, created_at, updated_at)
     VALUES (?, 'org_friesgo_main', ?, ?, 'Saudi Arabia', ?, ?, ?, ?, ?)`
  );
  insComp.run("cmp_raw_1", "Raw Stage EPC", "raw stage epc", "raw_pending", users.bossId, users.bossId, now, now);
  insComp.run("cmp_pool_1", "Verified Pool EPC", "verified pool epc", "verified_pool", users.bossId, users.bossId, now, now);

  const insMeta = db.raw.prepare(
    `INSERT INTO company_pool_meta (company_id, org_id, source_channel, peer_class, plan_b_wake_at, created_at, updated_at)
     VALUES (?, 'org_friesgo_main', 'intel_buyer', 'buyer', '', ?, ?)`
  );
  insMeta.run("cmp_raw_1", now, now);
  insMeta.run("cmp_pool_1", now, now);
  db.raw.exec("COMMIT");

  // Previously: pool_stage=raw_pending AND bucket=pool produced impossible SQL (raw_pending AND verified_pool -> 0 rows)
  const res1 = await req(env, "GET", "/api/companies?pool_stage=raw_pending&bucket=pool&include_counts=1", { token: users.staffToken });
  assert.equal(res1.status, 200);
  assert.equal(res1.json.items.length, 1, "Explicit bucket=pool must win over stale pool_stage=raw_pending");
  assert.equal(res1.json.items[0].id, "cmp_pool_1");

  const res2 = await req(env, "GET", "/api/companies?pool_stage=verified_pool&bucket=raw&include_counts=1", { token: users.staffToken });
  assert.equal(res2.status, 200);
  assert.equal(res2.json.items.length, 1, "Explicit bucket=raw must win over stale pool_stage=verified_pool");
  assert.equal(res2.json.items[0].id, "cmp_raw_1");
});

// =========================================================================
// 2. Decision 3B: Default Copy-Only + Domestic Webmail Providers (Zero mailto:)
// =========================================================================
test("Batch 4 [3B-Webmail]: Defaults to copy_only, supports qqmail/netease163/alimail & strips Telegram cleanly", async () => {
  const pbSrc = fs.readFileSync(path.join(ROOT, "js/fg-playbooks-v6.js"), "utf8");
  const copied = [];
  const opened = [];
  const toasts = [];
  const store = new Map();

  const sandbox = {
    window: null,
    globalThis: null,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    },
    navigator: {
      clipboard: {
        writeText: async (txt) => {
          copied.push(txt);
        },
      },
    },
    open: (url, target, feat) => opened.push({ url, target, feat }),
    toast: (msg) => toasts.push(msg),
    document: null,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(pbSrc, sandbox);

  const pb = sandbox.FG_PLAYBOOKS_V6;
  assert.equal(pb.getSenderCard().webmailProvider, "copy_only", "Decision 3B default webmailProvider must be copy_only");
  assert.equal(pb.buildChromeWebmailUrl("copy_only", { to: "a@b.com", subject: "S", body: "B" }), "");
  assert.equal(pb.buildChromeWebmailUrl("qqmail", {}), "https://mail.qq.com/");
  assert.equal(pb.buildChromeWebmailUrl("netease163", {}), "https://mail.163.com/");
  assert.equal(pb.buildChromeWebmailUrl("alimail", {}), "https://qiye.aliyun.com/");

  const gmailUrl = pb.buildChromeWebmailUrl("gmail", {
    to: "buyer@epc.sa",
    subject: "Valves",
    body: "Hello\nTelegram: @strip\nBest",
  });
  assert.ok(gmailUrl.startsWith("https://mail.google.com/mail/"));
  assert.ok(!/telegram/i.test(decodeURIComponent(gmailUrl)));

  pb.openChromeWebmail({ provider: "copy_only", to: "buyer@epc.sa", subject: "Valves", body: "Hello\nTelegram: @x\nRegards" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(opened.length, 0, "copy_only must NOT open external browser window");
  assert.equal(copied.length, 1, "copy_only must copy To + Subject + sanitized body to clipboard");
  assert.ok(copied[0].includes("To: buyer@epc.sa") && copied[0].includes("Subject: Valves") && !/telegram/i.test(copied[0]));

  const uiPbSrc = fs.readFileSync(path.join(ROOT, "js/fg-sales-playbooks-ui.js"), "utf8");
  for (const val of ["copy_only", "qqmail", "qqexmail", "netease163", "netease", "alimail"]) {
    assert.ok(uiPbSrc.includes(`value="${val}"`), `fg-sales-playbooks-ui.js must include option ${val}`);
  }
});

// =========================================================================
// 3. Frontend Drawer CSS/Backdrop, Filter Bidirectional Sync, Origin Link & Copy Buttons
// =========================================================================
test("Batch 4 [UI-Drawer-Sync]: index.html, fg-v6-crm-hub.js & fg-cloud-ui.js wire right drawer, stage<->bucket sync, card origin & copy buttons", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const hubJs = fs.readFileSync(path.join(ROOT, "js/fg-v6-crm-hub.js"), "utf8");
  const cloudUiJs = fs.readFileSync(path.join(ROOT, "js/fg-cloud-ui.js"), "utf8");

  assert.ok(html.includes('id="cloudDetailBackdrop"'), "index.html must include #cloudDetailBackdrop");
  assert.ok(html.includes(".fg-detail-drawer:not([hidden])") && html.includes("position:fixed") && html.includes("right:0"), "index.html must define right-side fixed .fg-detail-drawer CSS");
  assert.ok(html.includes("@media (max-width:900px)") || html.includes("@media (max-width: 900px)"), "index.html must handle mobile <=900px full-width drawer");

  assert.ok(hubJs.includes("_fgV6SyncStageFromSelect") && hubJs.includes("cloudPoolStage"), "fg-v6-crm-hub.js must sync #cloudPoolStage <-> V6 bucket pills bidirectionally");

  assert.ok(cloudUiJs.includes("openDetailDrawer") && cloudUiJs.includes("closeDetailDrawer"), "fg-cloud-ui.js must manage drawer open/close helpers");
  assert.ok(cloudUiJs.includes("Escape"), "fg-cloud-ui.js must close detail drawer on Escape key");
  assert.ok(cloudUiJs.includes("data-card-origin-link"), "fg-cloud-ui.js must render clickable origin link button on list cards");
  assert.ok(cloudUiJs.includes("data-copy-email") && cloudUiJs.includes("data-quick-webmail"), "fg-cloud-ui.js must render Decision 3B copy-email and webmail buttons on list cards");
  assert.ok(!cloudUiJs.includes("mailto:"), "fg-cloud-ui.js must NEVER introduce mailto:");
});

// =========================================================================
// 4. Batch 4 Step 2: Top Filter Bar Slimming & Mobile Above-the-Fold Polish
// =========================================================================
test("Batch 4 [Step2-Slim-Chrome]: Collapses 4 secondary filters into #v6AdvancedFiltersWrap, hides duplicate #cloudPoolStage & moves QC drawer below list", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const hubJs = fs.readFileSync(path.join(ROOT, "js/fg-v6-crm-hub.js"), "utf8");
  const cloudUiJs = fs.readFileSync(path.join(ROOT, "js/fg-cloud-ui.js"), "utf8");

  assert.ok(/<select[^>]+id="cloudPoolStage"[^>]*\bhidden\b/.test(html), "index.html must keep duplicate #cloudPoolStage hidden in UI");
  assert.ok(html.includes('id="localCrmHeaderControls"'), "index.html must group local-only header controls in #localCrmHeaderControls");
  assert.ok(html.includes('id="btnPoolMoreFilters"'), "index.html must provide #btnPoolMoreFilters toggle button");
  assert.ok(html.includes('id="v6AdvancedFiltersWrap"') && html.includes('id="btnPoolResetAdvFilters"'), "index.html must define #v6AdvancedFiltersWrap and reset button");
  assert.ok(html.includes(".fg-pill-scroll-row"), "index.html must define single-row mobile .fg-pill-scroll-row CSS");

  assert.ok(cloudUiJs.includes("localCrmHeaderControls"), "fg-cloud-ui.js must hide #localCrmHeaderControls in Cloud Mode");
  assert.ok(cloudUiJs.includes("updateMoreFiltersBadge") && cloudUiJs.includes("btnPoolMoreFilters"), "fg-cloud-ui.js must wire #btnPoolMoreFilters and active filter count badge");

  assert.ok(hubJs.includes("v6AdvancedFiltersWrap"), "fg-v6-crm-hub.js must mount secondary filters into #v6AdvancedFiltersWrap");
  assert.ok(hubJs.includes("cloudView.nextSibling") || hubJs.includes("cloudPoolView"), "fg-v6-crm-hub.js must relocate #v6FiveGateDrawer below #cloudPoolView");
});
