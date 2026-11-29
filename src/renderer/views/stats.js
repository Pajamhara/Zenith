// Statistiques : par mois, par année, par catégorie, abonnements les plus coûteux
(function (A) {
  const TABS = [["months", "Par mois"], ["years", "Par année"], ["categories", "Par catégorie"], ["top", "Les plus coûteux"]];

  const renderers = {
    async months(el) {
      const s = await A.api("monthlySeries");
      const total = s.filter((m) => !m.future).reduce((t, m) => t + m.total, 0);
      el.innerHTML = `<div class="card-head"><h2>Dépenses par mois</h2><span class="muted">11 derniers mois · mois en cours · 11 prochains</span></div>
        <div class="muted" style="margin-bottom:8px">Payé sur la période passée : <b class="money">${A.money(total)}</b></div><div class="chart" id="chart"></div>
        ${A.charts.legend([{ name: "Payé", color: A.cssVar("--accent") }, { name: "Prévu", color: A.cssVar("--muted") }])}`;
      A.charts.bars(A.$("#chart", el), {
        labels: s.map((m) => `${A.monthShort(m.month)} ${m.month.slice(2, 4)}`), stacked: true, height: 300,
        series: [
          { name: "Payé", color: A.cssVar("--accent"), values: s.map((m) => (m.future ? 0 : m.total)) },
          { name: "Prévu", color: A.cssVar("--muted"), values: s.map((m) => (m.future ? m.total : 0)) },
        ],
        tooltip: (i) => `<div class="tt-title">${A.esc(A.monthLabel(s[i].month))}</div>` + A.ttLine(s[i].future ? "Prévu" : "Payé", A.money(s[i].total)) + A.ttLine("Prélèvements", s[i].count),
      });
    },
    async years(el) {
      const rows = await A.api("yearlySeries");
      if (!rows.length) return (el.innerHTML = A.emptyState("Aucune donnée pour l'instant."));
      const cur = String(new Date().getFullYear());
      el.innerHTML = `<div class="card-head"><h2>Dépenses par année</h2><span class="muted">L'année en cours inclut les prélèvements prévus</span></div><div class="chart" id="chart"></div>
        <table style="margin-top:14px"><thead><tr><th>Année</th><th class="num">Prélèvements</th><th class="num">Total</th><th class="num">Par mois</th></tr></thead>
        <tbody>${rows.slice().reverse().map((r) => `<tr><td>${r.year}${r.year === cur ? ' <span class="badge accent">en cours</span>' : ""}</td><td class="num">${r.count}</td><td class="num money">${A.money(r.total)}</td><td class="num">${A.money(r.total / 12)}</td></tr>`).join("")}</tbody></table>`;
      A.charts.bars(A.$("#chart", el), {
        labels: rows.map((r) => r.year), height: 260, series: [{ name: "Total", color: A.cssVar("--accent"), values: rows.map((r) => r.total) }],
        tooltip: (i) => `<div class="tt-title">${rows[i].year}</div>` + A.ttLine("Total", A.money(rows[i].total)) + A.ttLine("Prélèvements", rows[i].count),
      });
    },
    async categories(el) {
      const d = await A.api("dashboard");
      if (!d.byCategory.length) return (el.innerHTML = A.emptyState("Aucun abonnement payant pour l'instant."));
      el.innerHTML = `<div class="card-head"><h2>Coût mensuel par catégorie</h2><span class="muted">Total ${A.money(d.monthlyTotal)} / mois</span></div><div id="bars"></div>`;
      A.charts.hbars(A.$("#bars", el), d.byCategory.map((c) => ({
        label: `${c.emoji} ${c.name}`, color: c.color, value: c.monthly,
        tip: `<div class="tt-title">${A.esc(c.emoji)} ${A.esc(c.name)}</div>` + A.ttLine("Par mois", A.money(c.monthly)) + A.ttLine("Par an", A.money(c.monthly * 12)) +
          A.ttLine("Part", A.pct((c.monthly / d.monthlyTotal) * 100)) + A.ttLine("Abonnements", c.count),
      })));
    },
    async top(el) {
      const subs = (await A.api("listSubscriptions", { status: "active" })).filter((s) => !s.trial_active && s.amount > 0).sort((a, b) => b.annual - a.annual).slice(0, 15);
      if (!subs.length) return (el.innerHTML = A.emptyState("Aucun abonnement payant pour l'instant."));
      el.innerHTML = `<div class="card-head"><h2>Abonnements les plus coûteux</h2><span class="muted">Coût annuel</span></div><div id="bars"></div>`;
      A.charts.hbars(A.$("#bars", el), subs.map((s) => ({
        label: s.name, color: s.category_color || A.cssVar("--accent"), value: s.annual,
        tip: `<div class="tt-title">${A.esc(s.name)}</div>` + A.ttLine("Par an", A.money(s.annual)) + A.ttLine("Par mois", A.money(s.monthly)) + A.ttLine("Tarif", `${A.money(s.amount)} ${A.cycleLabel(s.cycle_months)}`),
      })));
    },
  };

  A.views.stats = {
    async render(root) {
      const tab = A.state.statsTab;
      root.innerHTML = `<div class="page-head"><h1>Statistiques</h1></div>
        <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("")}</div>
        <section class="card" id="stats-body"></section>`;
      root.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { A.state.statsTab = b.dataset.tab; A.refresh(); }));
      await renderers[tab](A.$("#stats-body", root));
    },
  };
})(window.Zenith);
