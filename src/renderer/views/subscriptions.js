// Liste des abonnements avec recherche, filtres et tri
(function (A) {
  const SORTS = { next: "Prochain prélèvement", cost: "Coût mensuel (décroissant)", name: "Nom" };
  const STATUS = [["active", "Actifs"], ["cancelled", "Résiliés"], ["", "Tous"]];

  const sorters = {
    next: (a, b) => (a.next_due || "9999").localeCompare(b.next_due || "9999") || a.name.localeCompare(b.name),
    cost: (a, b) => b.monthly - a.monthly,
    name: (a, b) => a.name.localeCompare(b.name),
  };

  function dueCell(s) {
    if (!s.active) return `<span class="badge">Résilié le ${A.esc(A.fmtDate(s.ended_date))}</span>`;
    if (!s.next_due) return `<span class="muted">—</span>`;
    const cls = s.days_to_due <= 3 ? "bad" : s.days_to_due <= 7 ? "warn" : "";
    return `${A.esc(A.fmtDate(s.next_due))}<div class="sub"><span class="badge ${cls}">${A.esc(A.daysLabel(s.days_to_due))}</span></div>`;
  }

  function commitmentCell(s) {
    if (!s.commitment_end) return `<span class="muted">Sans engagement</span>`;
    let h = `Jusqu'au ${A.esc(A.fmtDate(s.commitment_end))}`;
    if (s.notice_deadline && s.active) h += `<div class="sub">préavis avant le ${A.esc(A.fmtDate(s.notice_deadline))}</div>`;
    if (!s.auto_renew) h += `<div class="sub">sans reconduction</div>`;
    return h;
  }

  A.views.subscriptions = {
    async render(root) {
      const f = A.state.subFilter;
      root.innerHTML = `
        <div class="page-head"><h1>Abonnements</h1>
          <div class="head-actions"><button class="btn" id="export">Exporter en CSV</button><button class="btn primary" id="add">＋ Abonnement</button></div></div>
        <section class="card">
          <div class="toolbar">
            <input type="search" id="q" placeholder="Rechercher : nom, catégorie, notes, montant…" value="${A.esc(f.q)}" />
            <select id="cat"><option value="">Toutes les catégories</option>${A.state.categories.map((c) => `<option value="${c.id}" ${String(f.category_id) === String(c.id) ? "selected" : ""}>${A.esc(c.emoji)} ${A.esc(c.name)}</option>`).join("")}</select>
            <select id="status">${STATUS.map(([v, l]) => `<option value="${v}" ${f.status === v ? "selected" : ""}>${l}</option>`).join("")}</select>
            <select id="sort">${Object.entries(SORTS).map(([v, l]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${l}</option>`).join("")}</select>
          </div>
          <div id="results"></div>
        </section>`;

      A.$("#add", root).onclick = () => A.openSubscriptionForm();
      A.$("#export", root).onclick = async () => { if (await A.api("exportSubscriptionsCsv")) A.toast("Abonnements exportés"); };

      const out = A.$("#results", root), q = A.$("#q", root), cat = A.$("#cat", root), st = A.$("#status", root), so = A.$("#sort", root);
      let timer, seq = 0;
      const run = async () => {
        const mine = ++seq;
        f.q = q.value; f.category_id = cat.value; f.status = st.value; f.sort = so.value;
        const rows = (await A.api("listSubscriptions", { q: f.q, category_id: f.category_id || null, status: f.status })).sort(sorters[f.sort]);
        if (mine !== seq) return;
        if (!rows.length) {
          const filtered = f.q || f.category_id || f.status !== "active";
          out.innerHTML = A.emptyState(filtered ? "Aucun abonnement ne correspond à ces critères." : "Aucun abonnement pour l'instant.", filtered ? "" : "＋ Ajouter un abonnement", "empty-add");
          const b = A.$("#empty-add", out); if (b) b.onclick = () => A.openSubscriptionForm();
          return;
        }
        const total = rows.filter((r) => r.active && !r.trial_active).reduce((t, r) => t + r.monthly, 0);
        out.innerHTML = `<div class="muted" style="margin-bottom:8px">${rows.length} abonnement(s)${total ? ` · <b class="money">${A.money(total)}</b> par mois` : ""}</div>
          <div style="overflow-x:auto"><table>
            <thead><tr><th>Abonnement</th><th>Catégorie</th><th class="num">Tarif</th><th class="num">Par mois</th><th>Prochain prélèvement</th><th>Engagement</th><th></th></tr></thead>
            <tbody>${rows.map((s) => {
              const url = A.safeUrl(s.url);
              return `<tr data-id="${s.id}" ${s.active ? "" : 'style="opacity:.65"'}>
                <td class="item-name">${A.esc(s.name)}${url ? `<a class="ext" href="${A.esc(url)}" target="_blank" rel="noopener" title="Ouvrir le site de gestion">↗</a>` : ""}
                  ${s.trial_active ? ` <span class="badge accent">Essai jusqu'au ${A.esc(A.fmtDate(s.trial_end))}</span>` : ""}
                  <small>${A.esc(s.payment_method || "")}</small></td>
                <td>${A.catChip(s.category_name, s.category_emoji, s.category_color)}</td>
                <td class="num">${A.money(s.amount)} <span class="muted">${A.esc(A.cycleLabel(s.cycle_months))}</span>
                  ${s.price_changes ? `<div class="sub"><span class="badge ${s.amount > s.price_from ? "bad" : "good"}" title="Tarif d'origine ${A.esc(A.money(s.price_from))}, modifié le ${A.esc(A.fmtDate(s.price_since))}">${s.amount > s.price_from ? "↑" : "↓"} ${A.esc(A.money(Math.abs(s.amount - s.price_from)))}</span></div>` : ""}</td>
                <td class="num money">${A.money(s.monthly)}</td>
                <td>${dueCell(s)}</td>
                <td>${commitmentCell(s)}</td>
                <td class="actions" style="width:120px">
                  <button class="icon-btn" data-edit title="Modifier" aria-label="Modifier">✏️</button>
                  <button class="icon-btn" data-toggle title="${s.active ? "Résilier" : "Réactiver"}" aria-label="${s.active ? "Résilier" : "Réactiver"}">${s.active ? "🚫" : "↩️"}</button>
                  <button class="icon-btn danger" data-del title="Supprimer" aria-label="Supprimer">🗑️</button>
                </td></tr>`;
            }).join("")}</tbody></table></div>`;

        out.querySelectorAll("tbody tr[data-id]").forEach((tr) => {
          const s = rows.find((r) => r.id === Number(tr.dataset.id));
          A.$("[data-edit]", tr).onclick = () => A.openSubscriptionForm(s);
          A.$("[data-toggle]", tr).onclick = async () => {
            if (s.active) return A.openCancelForm(s);
            await A.api("reactivateSubscription", s.id);
            A.toast("Abonnement réactivé");
            A.refresh();
          };
          A.$("[data-del]", tr).onclick = async () => {
            if (await A.confirm(`Supprimer « ${s.name} » définitivement, avec son historique de tarifs ?`)) {
              await A.api("deleteSubscription", s.id);
              A.toast("Abonnement supprimé");
              A.refresh();
            }
          };
        });
      };
      q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 180); };
      cat.onchange = run; st.onchange = run; so.onchange = run;
      run();
    },
  };
})(window.Zenith);
