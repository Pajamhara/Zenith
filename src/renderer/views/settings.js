// Réglages : notifications avant un prélèvement, un préavis de résiliation ou la fin d'un essai gratuit
(function (A) {
  const KIND = { payment: ["💳", "Prélèvement"], notice: ["✉️", "Préavis"], commitment: ["📅", "Fin d'engagement"], trial: ["🎁", "Essai gratuit"] };

  A.views.settings = {
    async render(root) {
      const [s, preview] = await Promise.all([A.api("getReminderSettings"), A.api("reminderPreview")]);
      root.innerHTML = `
        <div class="page-head"><h1>Réglages</h1></div>
        <section class="card">
          <div class="card-head"><h2>Notifications</h2></div>
          ${s.supported ? "" : `<div class="warn">Les notifications ne sont pas disponibles sur ce système.</div>`}
          <label style="display:flex;align-items:center;gap:10px;margin-bottom:16px"><input type="checkbox" id="enabled" style="width:auto" ${s.enabled ? "checked" : ""} /> <b>Me prévenir par une notification</b></label>
          <div class="row" id="lead">
            <label class="field"><span>Prélèvement : prévenir</span><div class="lead"><input type="number" id="paymentDays" min="0" max="30" value="${s.paymentDays}" /> <span class="muted">jour(s) avant</span></div></label>
            <label class="field"><span>Préavis de résiliation : prévenir</span><div class="lead"><input type="number" id="noticeDays" min="0" max="60" value="${s.noticeDays}" /> <span class="muted">jour(s) avant</span></div></label>
            <label class="field"><span>Fin d'essai gratuit : prévenir</span><div class="lead"><input type="number" id="trialDays" min="0" max="30" value="${s.trialDays}" /> <span class="muted">jour(s) avant</span></div></label>
          </div>
          <div class="hint" style="margin-bottom:14px">« 0 jour » : seulement le jour même. Chaque rappel n'est envoyé qu'une fois.</div>
          <div class="head-actions"><button class="btn primary" id="save">Enregistrer</button><button class="btn" id="test" ${s.supported ? "" : "disabled"}>Envoyer une notification de test</button></div>
          <div class="subbox" style="margin-top:18px">
            <b>Pour ne rien manquer</b>
            <div class="hint" style="margin-top:4px">Zenith envoie les notifications tant qu'il tourne en arrière-plan. Ferme simplement la fenêtre (il reste dans la zone de notification) et, dans le menu de son icône, coche « Lancer au démarrage de l'ordinateur ».</div>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2>Prochains rappels</h2><span class="muted">${preview.filter((i) => i.inWindow).length} à envoyer dans la fenêtre choisie</span></div>
          ${preview.length ? preview.map((i) => `<div class="pay-row ${i.inWindow ? "" : "off"}"><span class="item-name">${KIND[i.kind][0]} ${A.esc(i.title)}<small>${A.esc(i.body)}</small></span>
            <span>${i.sent ? `<span class="badge good">Envoyé</span>` : i.inWindow ? `<span class="badge accent">À envoyer</span>` : `<span class="badge">Plus tard</span>`}</span></div>`).join("")
            : `<div class="empty" style="padding:18px">Aucun rappel prévu pour le moment.</div>`}
        </section>`;

      const read = () => ({
        enabled: A.$("#enabled", root).checked,
        paymentDays: A.$("#paymentDays", root).value, noticeDays: A.$("#noticeDays", root).value, trialDays: A.$("#trialDays", root).value,
      });
      const toggle = () => { root.querySelectorAll("#lead input").forEach((i) => (i.disabled = !A.$("#enabled", root).checked)); };
      A.$("#enabled", root).onchange = toggle; toggle();
      A.$("#save", root).onclick = async () => { await A.api("setReminderSettings", read()); A.toast("Réglages enregistrés"); A.refresh(); };
      A.$("#test", root).onclick = async () => { if (await A.api("testNotification")) A.toast("Notification envoyée"); else A.toast("Notifications indisponibles sur ce système."); };
    },
  };
})(window.Zenith);
