// Formulaires (fenêtres modales) : abonnement, résiliation
(function (A) {
  const esc = A.esc;
  const num = (v) => {
    const n = parseFloat(String(v ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  };
  const val = (f, k) => (f.elements[k] ? f.elements[k].value : "");
  const fail = (modal, err) => (A.$(".form-error", modal).textContent = A.errMsg(err));

  const footer = (label) =>
    `<div class="form-error" role="alert"></div>
     <div class="modal-foot"><button type="button" class="btn" data-cancel>Annuler</button><button class="btn primary">${label}</button></div>`;

  /* ================= Abonnement ================= */
  A.openSubscriptionForm = (sub = null) => {
    const s = sub || {};
    const catOptions = `<option value="">Sans catégorie</option>` +
      A.state.categories.map((c) => `<option value="${c.id}" ${String(s.category_id) === String(c.id) ? "selected" : ""}>${esc(c.emoji)} ${esc(c.name)}</option>`).join("");
    const cycleOptions = A.state.meta.cycles
      .map((c) => `<option value="${c.months}" ${(s.cycle_months || 1) === c.months ? "selected" : ""}>${esc(c.label)}</option>`).join("");

    A.openModal({
      title: sub ? "Modifier l'abonnement" : "Nouvel abonnement",
      wide: true,
      html: `<form novalidate>
        <label class="field"><span>Nom</span><input type="text" name="name" maxlength="100" placeholder="Ex. : Netflix, Assurance habitation…" value="${esc(s.name || "")}" /></label>
        <div class="row">
          <label class="field"><span>Catégorie</span><select name="category_id">${catOptions}</select></label>
          <label class="field"><span>Périodicité</span><select name="cycle_months">${cycleOptions}</select></label>
        </div>
        <div class="row">
          <label class="field"><span>Montant à chaque échéance</span><input type="number" name="amount" min="0" step="0.01" placeholder="0,00" value="${s.amount ?? ""}" /></label>
          <label class="field"><span>Premier prélèvement</span><input type="date" name="start_date" value="${esc(s.start_date || A.today())}" /></label>
        </div>
        ${sub ? `<div class="subbox" id="price-box" hidden>
          <div class="radio-row">
            <label><input type="radio" name="price_mode" value="change" checked /> Changement de tarif</label>
            <label><input type="radio" name="price_mode" value="fix" /> Correction d'une erreur de saisie</label>
          </div>
          <label class="field" id="eff-field" style="margin:0"><span>Nouveau tarif applicable à partir du</span><input type="date" name="price_effective" value="${A.today()}" /></label>
          <div class="hint">Un changement de tarif est conservé dans l'historique et sert à calculer les hausses.</div>
        </div>` : ""}
        <div class="row">
          <label class="field"><span>Moyen de paiement</span><input type="text" name="payment_method" maxlength="60" placeholder="Ex. : CB Visa, prélèvement…" value="${esc(s.payment_method || "")}" /></label>
          <label class="field"><span>Site de gestion (https://…)</span><input type="text" name="url" maxlength="300" value="${esc(s.url || "")}" /></label>
        </div>
        <div class="subbox">
          <div class="row">
            <label class="field" style="margin:0"><span>Fin d'engagement</span><input type="date" name="commitment_end" value="${esc(s.commitment_end || "")}" /></label>
            <label class="field" style="margin:0"><span>Préavis de résiliation (jours)</span><input type="number" name="notice_days" min="0" step="1" placeholder="Ex. : 30" value="${s.notice_days ?? ""}" /></label>
          </div>
          <label style="display:flex;align-items:center;gap:8px;margin-top:10px"><input type="checkbox" name="auto_renew" ${s.auto_renew === false ? "" : "checked"} style="width:auto" /> <span>Reconduction tacite (renouvelé automatiquement)</span></label>
        </div>
        <label class="field"><span>Essai gratuit jusqu'au (facultatif)</span><input type="date" name="trial_end" value="${esc(s.trial_end || "")}" />
          <div class="hint">Le premier prélèvement aura lieu à cette date, et Zenith te prévient avant.</div></label>
        <label class="field"><span>Notes</span><textarea name="notes" maxlength="1000">${esc(s.notes || "")}</textarea></label>
        ${footer(sub ? "Enregistrer" : "Ajouter")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;

        if (sub) {
          const box = A.$("#price-box", modal);
          const syncPrice = () => {
            const changed = Math.abs((num(val(f, "amount")) || 0) - sub.amount) > 0.004;
            box.hidden = !changed;
            A.$("#eff-field", modal).style.display = val(f, "price_mode") === "change" ? "" : "none";
          };
          f.elements.amount.oninput = syncPrice;
          f.querySelectorAll("[name=price_mode]").forEach((r) => (r.onchange = syncPrice));
          syncPrice();
        }

        f.onsubmit = async (e) => {
          e.preventDefault();
          const amount = num(val(f, "amount"));
          if (!(amount >= 0)) return (A.$(".form-error", modal).textContent = "Saisis un montant valide (0 si c'est gratuit).");
          const data = {
            name: val(f, "name"), category_id: val(f, "category_id") || null, amount,
            cycle_months: val(f, "cycle_months"), start_date: val(f, "start_date"),
            payment_method: val(f, "payment_method"), url: val(f, "url"),
            commitment_end: val(f, "commitment_end") || null, notice_days: val(f, "notice_days"),
            auto_renew: f.elements.auto_renew.checked, trial_end: val(f, "trial_end") || null, notes: val(f, "notes"),
          };
          try {
            if (sub) {
              data.price_mode = val(f, "price_mode") || "fix";
              data.price_effective = val(f, "price_effective");
              await A.api("updateSubscription", sub.id, data);
            } else await A.api("addSubscription", data);
            close();
            A.toast(sub ? "Abonnement modifié" : "Abonnement ajouté");
            A.refresh();
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };

  /* ================= Résiliation ================= */
  A.openCancelForm = (sub) => {
    A.openModal({
      title: `Résilier « ${sub.name} »`,
      html: `<form novalidate>
        <label class="field"><span>Date de fin effective</span><input type="date" name="date" value="${A.today()}" /></label>
        <div class="hint">Aucun prélèvement n'est compté à partir de cette date. Tu gardes l'abonnement dans la liste « Résiliés » et tu vois l'économie réalisée.</div>
        ${sub.commitment_end && sub.commitment_end > A.today() ? `<div class="warn" style="margin-top:12px">⚠️ Engagement jusqu'au ${esc(A.fmtDate(sub.commitment_end))}${sub.notice_days ? ` (préavis de ${sub.notice_days} jours)` : ""} : des frais ou des prélèvements peuvent encore s'appliquer.</div>` : ""}
        ${footer("Confirmer la résiliation")}
      </form>`,
      onMount(modal, close) {
        const f = A.$("form", modal);
        A.$("[data-cancel]", modal).onclick = close;
        f.onsubmit = async (e) => {
          e.preventDefault();
          try {
            await A.api("cancelSubscription", { id: sub.id, date: val(f, "date") });
            close();
            A.toast("Abonnement résilié");
            A.refresh();
          } catch (err) { fail(modal, err); }
        };
      },
    });
  };
})(window.Zenith);
