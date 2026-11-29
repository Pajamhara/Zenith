// Tableau de bord : coût mensuel et annuel, alertes, prochains prélèvements, répartition
(function (A) {
  function alertText(a) {
    if (a.kind === "notice")
      return `Prévenir avant le ${A.fmtDate(a.date)} (${A.daysLabel(a.days)}) pour mettre fin à l'engagement du ${A.fmtDate(a.until)}${a.auto_renew ? " — sinon reconduction automatique" : ""}`;
    if (a.kind === "commitment")
      return `L'engagement se termine le ${A.fmtDate(a.date)} (${A.daysLabel(a.days)})${a.auto_renew ? " et sera reconduit automatiquement" : ""}`;
    return `Fin de l'essai gratuit le ${A.fmtDate(a.date)} (${A.daysLabel(a.days)}) : premier prélèvement de ${A.money(a.amount)}`;
  }
  const alertTitle = { notice: "Préavis de résiliation", commitment: "Fin d'engagement", trial: "Essai gratuit" };

  A.views.dashboard = {
    async render(root) {
      const d = await A.api("dashboard");
      const empty = d.activeCount === 0 && d.cancelledCount === 0;

      root.innerHTML = `
        <div class="page-head"><h1>Tableau de bord</h1>
          <div class="head-actions"><button class="btn primary" id="add">＋ Abonnement</button></div></div>
        ${empty ? `<section class="card">${A.emptyState("Bienvenue dans Zenith ! Ajoute tes abonnements et contrats (streaming, assurances, forfaits…) avec leur montant et leur date de prélèvement : Zenith calcule ton coût mensuel et annuel, et te prévient avant les échéances, les préavis de résiliation et les fins d'essai gratuit.", "＋ Ajouter mon premier abonnement", "first")}</section>` : `
        <div class="kpis four">
          <div class="kpi money"><div class="label">Coût mensuel</div><div class="value">${A.money(d.monthlyTotal)}</div><div class="sub">équivalent par mois</div></div>
          <div class="kpi"><div class="label">Coût annuel</div><div class="value">${A.money(d.annualTotal)}</div><div class="sub">&nbsp;</div></div>
          <div class="kpi"><div class="label">Abonnements actifs</div><div class="value">${d.activeCount}</div><div class="sub">${d.trialCount ? d.trialCount + " en essai gratuit" : "&nbsp;"}</div></div>
          <div class="kpi"><div class="label">Économisé par an</div><div class="value" style="color:var(--success)">${A.money(d.savedAnnual)}</div><div class="sub">${d.cancelledCount} abonnement(s) résilié(s)</div></div>
        </div>
        ${d.alerts.length ? `<section class="card"><div class="card-head"><h2>À surveiller</h2></div>
          ${d.alerts.map((a, i) => `<div class="alert ${a.severity}" data-i="${i}"><span class="dot"></span><div><div class="what">${A.esc(alertTitle[a.kind])} — ${A.esc(a.name)}</div><div class="sub">${A.esc(alertText(a))}</div></div></div>`).join("")}</section>` : ""}
        <div class="grid-2">
          <section class="card"><div class="card-head"><h2>Prochains prélèvements</h2><span class="muted">30 jours · <b class="money">${A.money(d.upcomingTotal)}</b></span></div><div id="upcoming"></div></section>
          <section class="card"><div class="card-head"><h2>Coût mensuel par catégorie</h2></div><div id="cats"></div></section>
        </div>`}`;

      A.$("#add", root).onclick = () => A.openSubscriptionForm();
      const first = A.$("#first", root); if (first) first.onclick = () => A.openSubscriptionForm();
      if (empty) return;

      root.querySelectorAll(".alert").forEach((el) => (el.onclick = () => {
        A.state.subFilter = { q: d.alerts[Number(el.dataset.i)].name, category_id: "", status: "active", sort: "next" };
        A.go("subscriptions");
      }));

      A.$("#upcoming", root).innerHTML = d.upcoming.length
        ? d.upcoming.map((u) => `<div class="pay-row"><span class="item-name">${A.esc(u.emoji || "📦")} ${A.esc(u.name)}<small>${A.esc(A.fmtDate(u.date))} · ${A.esc(A.daysLabel(u.days))}</small></span><span class="money">${A.money(u.amount)}</span></div>`).join("")
        : `<div class="empty" style="padding:18px">Aucun prélèvement dans les 30 prochains jours.</div>`;

      if (d.byCategory.length) {
        A.charts.hbars(A.$("#cats", root), d.byCategory.map((c) => ({
          label: `${c.emoji} ${c.name}`, color: c.color, value: c.monthly,
          tip: `<div class="tt-title">${A.esc(c.emoji)} ${A.esc(c.name)}</div>` + A.ttLine("Par mois", A.money(c.monthly)) + A.ttLine("Par an", A.money(c.monthly * 12)) + A.ttLine("Abonnements", c.count),
        })));
      } else A.$("#cats", root).innerHTML = `<div class="empty" style="padding:18px">Aucun abonnement payant.</div>`;
    },
  };
})(window.Zenith);
