// Base SQLite de Zenith : catégories, abonnements, historique des tarifs
const Database = require("better-sqlite3");

let db = null;

const DEFAULT_CATEGORIES = [
  ["Vidéo & streaming", "🎬", "#e5736b"],
  ["Musique & audio", "🎧", "#c27bc4"],
  ["Jeux vidéo", "🎮", "#8b78d0"],
  ["Cloud & logiciels", "☁️", "#6fa8dc"],
  ["Internet & téléphone", "📡", "#4fb3c9"],
  ["Assurances", "🛡️", "#4fb98a"],
  ["Banque & frais", "🏦", "#a3b45f"],
  ["Transport", "🚆", "#7fd1c8"],
  ["Sport & santé", "🏋️", "#d98fb0"],
  ["Presse & lecture", "📰", "#8895a5"],
  ["Maison & énergie", "💡", "#e0c25f"],
  ["Autre", "📦", "#8b8fa3"],
];

const CYCLES = [
  [1, "Mensuel"],
  [2, "Tous les 2 mois"],
  [3, "Trimestriel"],
  [6, "Semestriel"],
  [12, "Annuel"],
  [24, "Tous les 2 ans"],
];

function init(file) {
  db = new Database(file);
  db.pragma("foreign_keys = ON");
  migrate();
  return db;
}

function close() {
  if (db) db.close();
  db = null;
}

function migrate() {
  const version = db.pragma("user_version", { simple: true });
  if (version < 1) {
    db.exec(`
      CREATE TABLE categories (
        id    INTEGER PRIMARY KEY AUTOINCREMENT,
        name  TEXT NOT NULL UNIQUE,
        emoji TEXT NOT NULL DEFAULT '📦',
        color TEXT NOT NULL DEFAULT '#f0a763'
      );
      CREATE TABLE subscriptions (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        name           TEXT NOT NULL,
        category_id    INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        amount         REAL NOT NULL CHECK (amount >= 0),          -- montant payé à chaque échéance
        cycle_months   INTEGER NOT NULL DEFAULT 1 CHECK (cycle_months BETWEEN 1 AND 60),
        start_date     TEXT NOT NULL,                              -- premier prélèvement
        payment_method TEXT NOT NULL DEFAULT '',
        commitment_end TEXT,                                       -- fin d'engagement
        notice_days    INTEGER,                                    -- préavis de résiliation (jours)
        auto_renew     INTEGER NOT NULL DEFAULT 1,                 -- reconduction tacite
        trial_end      TEXT,                                       -- fin de l'essai gratuit = 1er prélèvement
        url            TEXT NOT NULL DEFAULT '',
        notes          TEXT NOT NULL DEFAULT '',
        status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
        ended_date     TEXT
      );
      -- Chaque ligne : le tarif applicable à partir d'une date (détecte les hausses de prix)
      CREATE TABLE price_history (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
        effective_date  TEXT NOT NULL,
        amount          REAL NOT NULL
      );
      CREATE INDEX idx_price_sub ON price_history(subscription_id);
    `);
    const ins = db.prepare("INSERT INTO categories (name, emoji, color) VALUES (?, ?, ?)");
    for (const c of DEFAULT_CATEGORIES) ins.run(...c);
    db.pragma("user_version = 1");
  }
  if (version < 2) {
    db.exec(`
      -- Rappels déjà envoyés (une notification par prélèvement, préavis ou fin d'essai)
      CREATE TABLE reminders_sent (
        key     TEXT PRIMARY KEY,
        sent_at TEXT NOT NULL DEFAULT (date('now'))
      );
    `);
    db.pragma("user_version = 2");
  }
}

/* ---------- Dates (chaînes AAAA-MM-JJ, heure locale) ---------- */

const pad = (n) => String(n).padStart(2, "0");
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const fmt = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const localDate = (d = new Date()) => fmt(d.getFullYear(), d.getMonth() + 1, d.getDate());
const parse = (iso) => iso.split("-").map(Number); // [y, m, d]

// Ajoute n mois en conservant le jour (ramené au dernier jour du mois si nécessaire)
function addMonths(iso, n) {
  const [y, m, d] = parse(iso);
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12), nm = t % 12;
  return fmt(ny, nm + 1, Math.min(d, new Date(ny, nm + 1, 0).getDate()));
}
function addDays(iso, n) {
  const [y, m, d] = parse(iso);
  return localDate(new Date(y, m - 1, d + n));
}
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const monthDiff = (a, b) => {
  const [ya, ma] = parse(a), [yb, mb] = parse(b);
  return (yb - ya) * 12 + (mb - ma);
};
const lastDayOf = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return fmt(y, m, new Date(y, m, 0).getDate());
};

/* ---------- Calculs ---------- */

function need(cond, message) {
  if (!cond) throw new Error(message);
}
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const str = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const dateOrNull = (v) => (isDate(v) ? v : null);

// Dates de prélèvement d'un abonnement entre deux dates (incluses)
function occurrences(s, from, to) {
  const anchor = s.trial_end || s.start_date; // un essai gratuit décale le premier prélèvement
  const c = s.cycle_months;
  const end = s.status === "cancelled" && s.ended_date ? s.ended_date : null;
  const out = [];
  let k = Math.max(0, Math.floor(monthDiff(anchor, from) / c) - 1);
  for (; k < 5000; k++) {
    const d = addMonths(anchor, k * c);
    if (d > to) break;
    if (end && d >= end) break;
    if (d >= from) out.push(d);
  }
  return out;
}

// Tarif applicable à une date (liste d'historique triée par date croissante)
function amountAt(list, fallback, date) {
  if (!list || !list.length) return fallback;
  let a = list[0].amount;
  for (const r of list) {
    if (r.effective_date <= date) a = r.amount;
    else break;
  }
  return a;
}

function loadHistory() {
  const map = new Map();
  for (const r of db.prepare("SELECT * FROM price_history ORDER BY effective_date, id").all()) {
    if (!map.has(r.subscription_id)) map.set(r.subscription_id, []);
    map.get(r.subscription_id).push(r);
  }
  return map;
}

const SUB_SELECT = `
  SELECT s.*, c.name AS category_name, c.emoji AS category_emoji, c.color AS category_color
  FROM subscriptions s LEFT JOIN categories c ON c.id = s.category_id`;

function enrich(s, hist, today) {
  const h = hist.get(s.id) || [];
  const active = s.status === "active";
  const trialActive = !!(active && s.trial_end && s.trial_end > today);
  const next = active ? occurrences(s, today, addMonths(today, s.cycle_months + 1))[0] || null : null;
  return {
    ...s,
    auto_renew: !!s.auto_renew,
    monthly: s.amount / s.cycle_months,
    annual: (s.amount * 12) / s.cycle_months,
    active,
    trial_active: trialActive,
    next_due: next,
    days_to_due: next ? daysBetween(today, next) : null,
    notice_deadline: s.commitment_end && s.notice_days != null ? addDays(s.commitment_end, -s.notice_days) : null,
    price_changes: Math.max(0, h.length - 1),
    price_from: h.length > 1 ? h[0].amount : null,
    price_since: h.length > 1 ? h[h.length - 1].effective_date : null,
  };
}

function cleanSub(s) {
  const name = str(s.name, 100);
  need(name, "Le nom est obligatoire.");
  const amount = round2(Number(s.amount));
  need(Number.isFinite(amount) && amount >= 0, "Le montant doit être un nombre positif ou nul.");
  const cycle = parseInt(s.cycle_months, 10);
  need(cycle >= 1 && cycle <= 60, "Périodicité invalide.");
  need(isDate(s.start_date), "La date du premier prélèvement est obligatoire.");
  const notice = s.notice_days === "" || s.notice_days == null ? null : parseInt(s.notice_days, 10);
  need(notice == null || (Number.isFinite(notice) && notice >= 0), "Le préavis doit être un nombre de jours positif.");
  return {
    name,
    category_id: s.category_id ? Number(s.category_id) : null,
    amount,
    cycle_months: cycle,
    start_date: s.start_date,
    payment_method: str(s.payment_method, 60),
    commitment_end: dateOrNull(s.commitment_end),
    notice_days: notice,
    auto_renew: s.auto_renew === false || s.auto_renew === 0 ? 0 : 1,
    trial_end: dateOrNull(s.trial_end),
    url: str(s.url, 300),
    notes: str(s.notes, 1000),
  };
}

/* ---------- API ---------- */

const api = {
  meta: () => ({ cycles: CYCLES.map(([months, label]) => ({ months, label })) }),

  /* Catégories */
  listCategories: () =>
    db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM subscriptions s WHERE s.category_id = c.id) AS sub_count
         FROM categories c ORDER BY c.id`
      )
      .all(),

  addCategory: ({ name, emoji, color }) => {
    name = str(name, 40);
    need(name, "Le nom est obligatoire.");
    return db
      .prepare("INSERT INTO categories (name, emoji, color) VALUES (?, ?, ?)")
      .run(name, str(emoji || "📦", 8), /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#f0a763").lastInsertRowid;
  },

  deleteCategory: (id) => db.prepare("DELETE FROM categories WHERE id = ?").run(id).changes,

  /* Abonnements */
  listSubscriptions: ({ q, category_id, status } = {}) => {
    const where = [];
    const p = {};
    if (q && String(q).trim()) {
      p.like = `%${String(q).trim().replace(/,/g, ".").replace(/[%_]/g, "")}%`;
      where.push(
        `(s.name LIKE @like OR s.url LIKE @like OR s.notes LIKE @like OR s.payment_method LIKE @like
          OR c.name LIKE @like OR CAST(s.amount AS TEXT) LIKE @like)`
      );
    }
    if (category_id) { where.push("s.category_id = @cat"); p.cat = Number(category_id); }
    if (status === "active" || status === "cancelled") { where.push("s.status = @st"); p.st = status; }
    const today = localDate();
    const hist = loadHistory();
    return db
      .prepare(`${SUB_SELECT} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY s.name COLLATE NOCASE`)
      .all(p)
      .map((s) => enrich(s, hist, today));
  },

  getSubscription: (id) => {
    const s = db.prepare(`${SUB_SELECT} WHERE s.id = ?`).get(id);
    need(s, "Abonnement introuvable.");
    const hist = loadHistory();
    return { ...enrich(s, hist, localDate()), history: hist.get(id) || [] };
  },

  addSubscription: (data) =>
    db.transaction(() => {
      const c = cleanSub(data);
      const id = db
        .prepare(
          `INSERT INTO subscriptions (name, category_id, amount, cycle_months, start_date, payment_method,
             commitment_end, notice_days, auto_renew, trial_end, url, notes)
           VALUES (@name, @category_id, @amount, @cycle_months, @start_date, @payment_method,
             @commitment_end, @notice_days, @auto_renew, @trial_end, @url, @notes)`
        )
        .run(c).lastInsertRowid;
      db.prepare("INSERT INTO price_history (subscription_id, effective_date, amount) VALUES (?, ?, ?)").run(id, c.start_date, c.amount);
      return id;
    })(),

  // price_mode : "change" (nouveau tarif à partir de price_effective) ou "fix" (correction d'une erreur de saisie)
  updateSubscription: (id, data) =>
    db.transaction(() => {
      const c = cleanSub(data);
      const cur = db.prepare("SELECT * FROM subscriptions WHERE id = ?").get(id);
      need(cur, "Abonnement introuvable.");
      if (Math.abs(c.amount - cur.amount) > 0.004) {
        if (data.price_mode === "change") {
          const eff = isDate(data.price_effective) ? data.price_effective : localDate();
          db.prepare("INSERT INTO price_history (subscription_id, effective_date, amount) VALUES (?, ?, ?)").run(id, eff, c.amount);
        } else {
          db.prepare(
            `UPDATE price_history SET amount = ? WHERE id =
               (SELECT id FROM price_history WHERE subscription_id = ? ORDER BY effective_date DESC, id DESC LIMIT 1)`
          ).run(c.amount, id);
        }
      }
      if (c.start_date !== cur.start_date) {
        db.prepare(
          `UPDATE price_history SET effective_date = ? WHERE id =
             (SELECT id FROM price_history WHERE subscription_id = ? ORDER BY effective_date ASC, id ASC LIMIT 1)`
        ).run(c.start_date, id);
      }
      return db
        .prepare(
          `UPDATE subscriptions SET name=@name, category_id=@category_id, amount=@amount, cycle_months=@cycle_months,
             start_date=@start_date, payment_method=@payment_method, commitment_end=@commitment_end,
             notice_days=@notice_days, auto_renew=@auto_renew, trial_end=@trial_end, url=@url, notes=@notes
           WHERE id=@id`
        )
        .run({ ...c, id }).changes;
    })(),

  deleteSubscription: (id) => db.prepare("DELETE FROM subscriptions WHERE id = ?").run(id).changes,

  cancelSubscription: ({ id, date }) => {
    need(isDate(date), "Date invalide.");
    return db.prepare("UPDATE subscriptions SET status = 'cancelled', ended_date = ? WHERE id = ?").run(date, id).changes;
  },

  reactivateSubscription: (id) =>
    db.prepare("UPDATE subscriptions SET status = 'active', ended_date = NULL WHERE id = ?").run(id).changes,

  /* ----- Rappels (notifications) ----- */
  // Abonnements actifs avec leurs prochaines dates, pour calculer les rappels à envoyer
  reminderCandidates: (todayArg) => {
    const today = isDate(todayArg) ? todayArg : localDate();
    const hist = loadHistory();
    return db
      .prepare(SUB_SELECT)
      .all()
      .map((s) => enrich(s, hist, today))
      .filter((s) => s.active)
      .map((s) => ({ id: s.id, name: s.name, amount: s.amount, next_due: s.next_due, trial_active: s.trial_active, trial_end: s.trial_end,
        commitment_end: s.commitment_end, notice_days: s.notice_days, notice_deadline: s.notice_deadline, auto_renew: s.auto_renew }));
  },
  reminderSent: (key) => !!db.prepare("SELECT 1 FROM reminders_sent WHERE key = ?").get(String(key)),
  markReminderSent: (key) => {
    db.prepare("INSERT OR IGNORE INTO reminders_sent (key, sent_at) VALUES (?, ?)").run(String(key), localDate());
    db.prepare("DELETE FROM reminders_sent WHERE sent_at < date('now', '-400 days')").run(); // ménage des vieux rappels
  },

  /* Tableau de bord : chiffres clés, alertes, prélèvements à venir, coût par catégorie */
  dashboard: () => {
    const today = localDate();
    const hist = loadHistory();
    const subs = db.prepare(SUB_SELECT).all().map((s) => enrich(s, hist, today));
    const active = subs.filter((s) => s.active);
    const paying = active.filter((s) => !s.trial_active);
    const cancelled = subs.filter((s) => !s.active);

    // Prélèvements des 30 prochains jours
    const until = addDays(today, 30);
    const upcoming = [];
    for (const s of active) {
      for (const d of occurrences(s, today, until)) {
        upcoming.push({
          date: d, id: s.id, name: s.name, emoji: s.category_emoji, color: s.category_color,
          amount: amountAt(hist.get(s.id), s.amount, d), days: daysBetween(today, d),
        });
      }
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

    // Alertes : préavis de résiliation, fin d'engagement, fin d'essai gratuit
    const alerts = [];
    for (const s of active) {
      if (s.notice_deadline && s.notice_deadline >= today && s.notice_deadline <= addDays(today, 60)) {
        const days = daysBetween(today, s.notice_deadline);
        alerts.push({ kind: "notice", id: s.id, name: s.name, date: s.notice_deadline, days, until: s.commitment_end, auto_renew: s.auto_renew, severity: days <= 14 ? "bad" : "warn" });
      } else if (s.commitment_end && !s.notice_days && s.commitment_end >= today && s.commitment_end <= addDays(today, 30)) {
        const days = daysBetween(today, s.commitment_end);
        alerts.push({ kind: "commitment", id: s.id, name: s.name, date: s.commitment_end, days, auto_renew: s.auto_renew, severity: days <= 14 ? "bad" : "warn" });
      }
      if (s.trial_active && daysBetween(today, s.trial_end) <= 14) {
        alerts.push({ kind: "trial", id: s.id, name: s.name, date: s.trial_end, days: daysBetween(today, s.trial_end), amount: s.amount, severity: daysBetween(today, s.trial_end) <= 3 ? "bad" : "warn" });
      }
    }
    alerts.sort((a, b) => a.days - b.days);

    // Coût mensuel par catégorie
    const cats = new Map();
    for (const s of paying) {
      const key = s.category_id ?? 0;
      const c = cats.get(key) || { id: s.category_id, name: s.category_name || "Sans catégorie", emoji: s.category_emoji || "📦", color: s.category_color || "#8b8fa3", monthly: 0, count: 0 };
      c.monthly += s.monthly; c.count++;
      cats.set(key, c);
    }

    return {
      today,
      monthlyTotal: paying.reduce((t, s) => t + s.monthly, 0),
      annualTotal: paying.reduce((t, s) => t + s.annual, 0),
      activeCount: active.length,
      trialCount: active.filter((s) => s.trial_active).length,
      cancelledCount: cancelled.length,
      savedAnnual: cancelled.reduce((t, s) => t + s.annual, 0),
      upcoming,
      upcomingTotal: upcoming.reduce((t, u) => t + u.amount, 0),
      alerts,
      byCategory: [...cats.values()].sort((a, b) => b.monthly - a.monthly),
    };
  },

  /* Échéances des 12 prochains mois, regroupées par mois */
  upcomingSchedule: () => {
    const today = localDate();
    const hist = loadHistory();
    const subs = db.prepare(SUB_SELECT).all().map((s) => enrich(s, hist, today)).filter((s) => s.active);
    const first = today.slice(0, 7);
    const months = [];
    for (let i = 0; i < 12; i++) {
      const ym = addMonths(first + "-01", i).slice(0, 7);
      const from = i === 0 ? today : ym + "-01";
      const entries = [];
      for (const s of subs) {
        for (const d of occurrences(s, from, lastDayOf(ym))) {
          entries.push({ date: d, id: s.id, name: s.name, emoji: s.category_emoji, color: s.category_color, amount: amountAt(hist.get(s.id), s.amount, d) });
        }
      }
      entries.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
      months.push({ month: ym, total: entries.reduce((t, e) => t + e.amount, 0), entries });
    }
    return months;
  },

  /* Dépenses par mois : 12 mois passés + mois en cours + 11 à venir, calculées d'après les dates de prélèvement */
  monthlySeries: () => {
    const today = localDate();
    const hist = loadHistory();
    const subs = db.prepare(SUB_SELECT).all().map((s) => enrich(s, hist, today));
    const cur = today.slice(0, 7);
    const out = [];
    for (let i = -11; i <= 11; i++) {
      const ym = addMonths(cur + "-01", i).slice(0, 7);
      let total = 0, count = 0;
      for (const s of subs) {
        for (const d of occurrences(s, ym + "-01", lastDayOf(ym))) { total += amountAt(hist.get(s.id), s.amount, d); count++; }
      }
      out.push({ month: ym, total, count, future: ym >= cur });
    }
    return out;
  },

  yearlySeries: () => {
    const today = localDate();
    const hist = loadHistory();
    const subs = db.prepare(SUB_SELECT).all().map((s) => enrich(s, hist, today));
    if (!subs.length) return [];
    const curYear = Number(today.slice(0, 4));
    const firstYear = Math.min(...subs.map((s) => Number((s.trial_end || s.start_date).slice(0, 4))), curYear);
    const out = [];
    for (let y = firstYear; y <= curYear; y++) {
      let total = 0, count = 0;
      for (const s of subs) {
        for (const d of occurrences(s, `${y}-01-01`, `${y}-12-31`)) { total += amountAt(hist.get(s.id), s.amount, d); count++; }
      }
      out.push({ year: String(y), total, count });
    }
    return out;
  },
};

function backupTo(file) {
  return db.backup(file);
}

module.exports = { init, close, backupTo, api, DEFAULT_CATEGORIES, CYCLES, _internals: { occurrences, addMonths, addDays } };
