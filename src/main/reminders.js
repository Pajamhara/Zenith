// Rappels de Zenith : quels abonnements signaler (prélèvement, préavis de résiliation, fin d'essai), et quand.
// Ce fichier ne dépend pas d'Electron : l'envoi de la notification est fourni par l'appelant (testable).

const DEFAULTS = { enabled: true, paymentDays: 2, noticeDays: 7, trialDays: 3 };

const clamp = (v, lo, hi, fallback) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

function normalizeSettings(s = {}) {
  return {
    enabled: s.enabled === undefined ? DEFAULTS.enabled : !!s.enabled,
    paymentDays: clamp(s.paymentDays, 0, 30, DEFAULTS.paymentDays),
    noticeDays: clamp(s.noticeDays, 0, 60, DEFAULTS.noticeDays),
    trialDays: clamp(s.trialDays, 0, 30, DEFAULTS.trialDays),
  };
}

const when = (d) => (d === 0 ? "aujourd'hui" : d === 1 ? "demain" : `dans ${d} jours`);
const dateFr = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);

// subs : abonnements actifs enrichis ; renvoie la liste des rappels à signaler (sans tenir compte de ceux déjà envoyés)
function compute({ subs, today, settings, currency = "EUR" }) {
  const s = normalizeSettings(settings);
  const money = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(n || 0);
  const out = [];
  for (const sub of subs) {
    // Essai gratuit : le premier prélèvement tombe à la fin de l'essai (pas de rappel de prélèvement en plus)
    if (sub.trial_active && sub.trial_end) {
      const d = daysBetween(today, sub.trial_end);
      if (d >= 0 && d <= s.trialDays) {
        out.push({ key: `trial:${sub.id}:${sub.trial_end}`, kind: "trial", subId: sub.id, name: sub.name, date: sub.trial_end, days: d,
          title: `Essai gratuit : ${sub.name}`, body: `L'essai se termine ${when(d)} (${dateFr(sub.trial_end)}). Premier prélèvement de ${money(sub.amount)}.` });
      }
    } else if (sub.next_due) {
      const d = daysBetween(today, sub.next_due);
      if (d >= 0 && d <= s.paymentDays) {
        out.push({ key: `pay:${sub.id}:${sub.next_due}`, kind: "payment", subId: sub.id, name: sub.name, date: sub.next_due, days: d,
          title: `Prélèvement ${when(d)} : ${sub.name}`, body: `${money(sub.amount)} seront prélevés ${when(d)} (${dateFr(sub.next_due)}).` });
      }
    }
    // Préavis de résiliation (ou, sans préavis, fin d'engagement)
    if (sub.commitment_end && sub.notice_deadline) {
      const d = daysBetween(today, sub.notice_deadline);
      if (d >= 0 && d <= s.noticeDays) {
        out.push({ key: `notice:${sub.id}:${sub.notice_deadline}`, kind: "notice", subId: sub.id, name: sub.name, date: sub.notice_deadline, days: d,
          title: `Préavis à envoyer ${when(d)} : ${sub.name}`,
          body: `Dernier jour pour résilier : ${dateFr(sub.notice_deadline)} (fin d'engagement le ${dateFr(sub.commitment_end)}).${sub.auto_renew ? " Sinon, l'abonnement est reconduit automatiquement." : ""}` });
      }
    } else if (sub.commitment_end && !sub.notice_days) {
      const d = daysBetween(today, sub.commitment_end);
      if (d >= 0 && d <= s.noticeDays) {
        out.push({ key: `end:${sub.id}:${sub.commitment_end}`, kind: "commitment", subId: sub.id, name: sub.name, date: sub.commitment_end, days: d,
          title: `Fin d'engagement ${when(d)} : ${sub.name}`, body: `L'engagement se termine le ${dateFr(sub.commitment_end)}.${sub.auto_renew ? " Il sera reconduit automatiquement." : ""}` });
      }
    }
  }
  return out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

// Envoie les rappels pas encore envoyés : jusqu'à 3 notifications séparées, au-delà un seul récapitulatif.
// isSent(key) / markSent(key) mémorisent ce qui a déjà été signalé ; notify({ title, body }) affiche la notification.
function runCheck({ subs, today, settings, currency, isSent, markSent, notify }) {
  const s = normalizeSettings(settings);
  if (!s.enabled) return { sent: 0, items: [] };
  const fresh = compute({ subs, today, settings: s, currency }).filter((i) => !isSent(i.key));
  if (!fresh.length) return { sent: 0, items: [] };
  if (fresh.length <= 3) fresh.forEach((i) => notify({ title: i.title, body: i.body, item: i }));
  else {
    notify({
      title: `${fresh.length} rappels Zenith`,
      body: fresh.slice(0, 4).map((i) => `• ${i.title}`).join("\n") + (fresh.length > 4 ? `\n… et ${fresh.length - 4} autre(s)` : ""),
      item: null,
    });
  }
  fresh.forEach((i) => markSent(i.key));
  return { sent: fresh.length, items: fresh };
}

module.exports = { DEFAULTS, normalizeSettings, compute, runCheck };
