// Échéances : tous les prélèvements prévus sur les 12 prochains mois
(function (A) {
  A.views.schedule = {
    async render(root) {
      const months = await A.api("upcomingSchedule");
      const total = months.reduce((t, m) => t + m.total, 0);
      root.innerHTML = `
        <div class="page-head"><h1>Échéances</h1><span class="muted">12 prochains mois · total <b class="money">${A.money(total)}</b></span></div>
        <section class="card"><div class="card-head"><h2>Prélèvements par mois</h2></div><div class="chart" id="chart"></div></section>
        <section class="card" id="list"></section>`;

      A.charts.bars(A.$("#chart", root), {
        labels: months.map((m) => `${A.monthShort(m.month)} ${m.month.slice(2, 4)}`),
        series: [{ name: "Prélèvements", color: A.cssVar("--accent"), values: months.map((m) => m.total) }],
        height: 240,
        tooltip: (i) => `<div class="tt-title">${A.esc(A.monthLabel(months[i].month))}</div>` + A.ttLine("Total", A.money(months[i].total)) + A.ttLine("Prélèvements", months[i].entries.length),
      });

      A.$("#list", root).innerHTML = months.filter((m) => m.entries.length).map((m) => `
        <div class="month-group">
          <div class="month-head"><h3>${A.esc(A.monthLabel(m.month))}</h3><span class="money">${A.money(m.total)}</span></div>
          ${m.entries.map((e) => `<div class="pay-row"><span class="item-name">${A.esc(e.emoji || "📦")} ${A.esc(e.name)}<small>${A.esc(A.fmtDate(e.date))}</small></span><span class="money">${A.money(e.amount)}</span></div>`).join("")}
        </div>`).join("") || A.emptyState("Aucun prélèvement prévu.");
    },
  };
})(window.Zenith);
