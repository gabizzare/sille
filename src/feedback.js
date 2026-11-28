import { escapeHtml as esc, request } from './accounts.js';
import { createVoiceSession } from './feedback-voice.js';

const categories = { Bug: 'Problème', Amelioration: 'Amélioration', Question: 'Question' };
const areas = ['Accueil', 'Tétées', 'Biberons', 'Sommeil', 'Journal', 'Statistiques', 'Routines', 'Réglages', 'Compte', 'Autre'];
const statuses = ['Nouveau', 'En cours', 'Traité', 'Archivé'];
const notificationLabels = { new: 'Nouveau retour reçu', reply: 'Une réponse à votre retour', status: 'Le statut de votre retour a changé' };
const formatDate = time => new Date(time).toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short' });
const voiceTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const options = (values, selected) => values.map(([value, label]) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
const button = (action, label, extra = '') => `<button type="button" class="support-secondary" data-support="${action}" ${extra}>${label}</button>`;
const textBlock = (title, text) => text ? `<section class="support-text"><h3>${title}</h3><p>${esc(text)}</p></section>` : '';

function summaryMarkup(entry) {
  if (!entry.summary || entry.analysisStatus === 'unavailable') return '<p class="support-muted">Synthèse automatique indisponible.</p>';
  const { title, context, observed, expected, steps, requests, uncertainties } = entry.summary;
  const details = [['Contexte', context], ['Constat', observed], ['Attendu', expected], ['Étapes', steps], ['Demandes', requests], ['À clarifier', uncertainties]];
  return `<section class="support-summary"><h3>${esc(title)}</h3>${entry.analysisStatus === 'partial' ? '<p>Synthèse partielle.</p>' : ''}<dl>${details.filter(([, value]) => value?.length && value !== 'Non precise.').map(([label, value]) => `<dt>${label}</dt><dd>${Array.isArray(value) ? `<ul>${value.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : esc(value)}</dd>`).join('')}</dl></section>`;
}

export function createFeedbackPanel({ panel, resume, onUnauthorized, logout, context, toast, legacyAvailable, importLegacy, openJournal }) {
  let account = null, open = false, tab = 'inbox', detail = null, entries = [], more = false, notifications = { items: [], count: 0 };
  let accounts = [], invitation = '', maxMinutes = 30, opener, busy = false, message = '', draftId, generation = 0, polling = false;
  const newDraft = () => ({ text: '', original: '', area: context(), type: 'Bug' });
  let draft = newDraft();
  const voice = createVoiceSession({ changed: onVoiceChange, append(transcript, original) {
    draft.original = [draft.original || draft.text, original].filter(Boolean).join('\n\n');
    draft.text = [draft.text, transcript].filter(Boolean).join('\n\n');
  } });
  const pending = () => Boolean(draft.text.trim() || voice.status.active || (tab === 'compose' && busy));

  function onVoiceChange(clockOnly) {
    const status = voice.status;
    const label = status.phase === 'recording' ? `Retour en cours · ${voiceTime(status.seconds)}` : status.phase === 'processing' ? 'Transcription en cours' : status.phase === 'retry' ? 'Reprendre la transcription' : status.phase === 'requesting' ? 'Ouverture du microphone' : pending() ? 'Reprendre le retour' : '';
    resume.hidden = !account || open || !label;
    resume.textContent = label;
    resume.classList.toggle('recording', status.phase === 'recording');
    if (clockOnly) { const clock = panel.querySelector('[data-voice-clock]'); if (clock) clock.textContent = voiceTime(status.seconds); }
    else if (tab === 'compose') render();
  }

  function updateBadge() {
    document.querySelectorAll('[data-support-badge]').forEach(element => {
      element.hidden = notifications.count === 0;
      element.textContent = notifications.count > 99 ? '99+' : String(notifications.count);
      element.parentElement.setAttribute('aria-label', notifications.count ? `Notifications (${notifications.count} non lues)` : 'Notifications');
    });
  }

  async function refreshNotifications() {
    if (!account || polling || !navigator.onLine) return;
    const operation = generation;
    polling = true;
    try {
      const fresh = await request('/api/notifications');
      if (operation !== generation) return;
      notifications = fresh;
      updateBadge();
      if (open && tab === 'notifications' && !busy) render();
    } catch (error) { if (operation === generation && error.status === 401) onUnauthorized(); }
    finally { polling = false; }
  }

  function compose() {
    const status = voice.status;
    const locked = busy || status.busy || status.phase === 'retry';
    let voiceControls = button('voice-start', 'Dicter un retour', locked ? 'disabled' : '');
    if (status.phase === 'recording') voiceControls = `<span class="support-live" aria-live="off">● <span data-voice-clock>${voiceTime(status.seconds)}</span></span>${button('voice-stop', 'Arrêter et transcrire')}${button('close', 'Mettre en arrière-plan')}`;
    if (status.phase === 'processing' || status.phase === 'requesting') voiceControls = `<span role="status">${esc(status.progress || 'Ouverture du microphone…')}</span>${button('close', 'Mettre en arrière-plan')}`;
    if (status.phase === 'retry') voiceControls = `${button('voice-retry', 'Réessayer la transcription')}${status.canRecover ? button('voice-recover', 'Récupérer les passages transcrits') : ''}`;
    if (status.active) voiceControls += button('voice-cancel', 'Abandonner la prise');
    return `<form data-support-form="compose" class="support-form"><div class="support-fields">
      <label>Type<select name="type">${options(Object.entries(categories), draft.type)}</select></label>
      <label>Écran<select name="area">${options(areas.map(area => [area, area]), draft.area)}</select></label></div>
      <label>Votre retour<textarea name="text" rows="7" maxlength="100000" placeholder="Qu’avez-vous observé ou que voudriez-vous améliorer ?" ${busy ? 'disabled' : ''}>${esc(draft.text)}</textarea></label>
      <p class="support-muted">Le retour est transmis à l’administration après votre validation. OpenAI peut traiter la dictée et le texte pour les transcrire ou les résumer. Évitez d’y inclure des informations personnelles sur votre enfant.</p>
      <div class="support-actions">${voiceControls}</div>${status.problem ? `<p class="support-error" role="status">${esc(status.problem)}</p>` : ''}
      <div class="support-actions"><button class="support-primary" type="submit" ${locked || !draft.text.trim() ? 'disabled' : ''}>${busy ? 'Envoi…' : draftId ? 'Réessayer l’envoi' : 'Envoyer le retour'}</button>${button('draft-clear', 'Effacer le brouillon', !pending() || busy ? 'disabled' : '')}</div></form>`;
  }

  function inbox() {
    if (!detail) return `<div class="support-actions">${button('compose', pending() ? 'Reprendre le retour' : 'Nouveau retour')}</div>
      ${entries.length ? `<ul class="support-list">${entries.map(entry => `<li><button type="button" data-support="detail" data-id="${esc(entry.id)}"><strong>${esc(entry.analysisStatus !== 'unavailable' && (entry.title || entry.summary?.title) || `${categories[entry.type]} · ${entry.area}`)}</strong><span>${esc(entry.status)} · ${formatDate(entry.createdAt)}${account.role === 'admin' ? ` · ${esc(entry.author)}` : ''}</span></button></li>`).join('')}</ul>` : '<p class="empty-state">Aucun retour pour le moment.</p>'}${more ? button('more', 'Voir les retours précédents') : ''}`;
    const entry = detail;
    const canManage = account.role === 'admin';
    return `${button('back', 'Tous les retours')}
      <h3 class="support-detail-title">${esc(categories[entry.type])} · ${esc(entry.area)}</h3>
      <p class="support-muted">${esc(entry.status)} · ${formatDate(entry.createdAt)}${entry.version ? ` · Version ${esc(entry.version)}` : ''}${canManage ? ` · ${esc(entry.author)}` : ''}</p>
      ${summaryMarkup(entry)}
      ${textBlock('Message envoyé', entry.message)}
      ${entry.cleanupStatus !== 'unavailable' && entry.cleanedMessage !== entry.message ? textBlock('Message nettoyé', entry.cleanedMessage) : ''}
      ${entry.originalMessage ? `<details class="support-text"><summary>${entry.originalKind === 'transcript' ? 'Transcription originale' : 'Texte original'}</summary><p>${esc(entry.originalMessage)}</p></details>` : ''}
      ${textBlock('Réponse de l’administration', entry.reply)}
      ${canManage ? `<form data-support-form="reply" class="support-form"><label>Statut<select name="status">${options(statuses.map(status => [status, status]), entry.status)}</select></label><label>Réponse<textarea name="reply" rows="3" maxlength="10000">${esc(entry.reply)}</textarea></label><button class="support-primary" type="submit">Enregistrer</button></form>` : ''}
      <div class="support-actions">${button('analyse', 'Nettoyer et résumer')}${canManage ? button('delete', 'Supprimer ce retour') : ''}</div>`;
  }

  function accountContent() {
    return `<p class="support-muted">${esc(account.email)}</p>${account.role === 'admin' ? `
      <form data-support-form="invite" class="support-form"><label>Adresse e-mail à inviter<input type="email" name="email" autocomplete="off" maxlength="254" required></label><button class="support-primary" type="submit">Créer un lien d’invitation</button></form>
      ${invitation ? `<div class="support-summary"><strong>Lien personnel valable trois jours</strong><input type="text" readonly aria-label="Lien d’invitation" value="${esc(invitation)}">${button('copy', 'Copier le lien')}</div>` : ''}
      ${accounts.length ? `<ul class="support-list">${accounts.map(person => `<li class="support-account-row"><span><strong>${esc(person.email)}</strong><small>${person.role === 'admin' ? 'Administration' : person.disabled ? 'Désactivé' : person.activated ? 'Actif' : 'En attente d’activation'}</small></span>${person.role === 'tester' ? `<div class="support-actions">${button('inspect-account', 'Voir le journal', `data-id="${esc(person.id)}" aria-label="Voir le journal de ${esc(person.email)}"`)}${button('toggle-account', person.disabled ? 'Réactiver' : 'Désactiver', `data-id="${esc(person.id)}"`)}</div>` : ''}</li>`).join('')}</ul>` : ''}
      <form data-support-form="voice-settings" class="support-form"><label>Durée maximale d’une dictée en minutes<input name="maxMinutes" type="number" min="5" max="60" required value="${maxMinutes}"></label><button class="support-primary" type="submit">Enregistrer la durée</button></form>` : ''}
      <div class="support-actions">${legacyAvailable() ? button('legacy', 'Récupérer l’ancien journal local') : ''}${button('logout', 'Se déconnecter')}</div>`;
  }

  function notificationContent() {
    return `${notifications.count ? button('read-all', 'Tout marquer comme lu') : ''}${notifications.items.length ? `<ul class="support-list">${notifications.items.map(item => `<li><button type="button" data-support="notification" data-id="${esc(item.id)}"><strong>${item.readAt ? '' : '<span class="support-unread" aria-label="Non lu"></span>'}${notificationLabels[item.kind] ?? 'Retour mis à jour'}</strong><span>${formatDate(item.createdAt)}</span></button></li>`).join('')}</ul>` : '<p class="empty-state">Aucune notification.</p>'}`;
  }

  function render() {
    if (!open || !account) return;
    const focused = panel.contains(document.activeElement) ? document.activeElement : null;
    const name = focused?.name;
    const selection = focused?.tagName === 'TEXTAREA' ? [focused.selectionStart, focused.selectionEnd] : null;
    const scroll = panel.querySelector('.support-content')?.scrollTop ?? 0;
    const menu = [['inbox', 'Retours'], ['notifications', 'Notifications'], ['account', account.role === 'admin' ? 'Administration' : 'Mon compte']];
    panel.innerHTML = `<header class="support-heading"><h2 id="support-title">${tab === 'compose' ? 'Votre retour' : 'Assistance'}</h2>${button('close', 'Fermer')}</header><nav class="support-tabs" aria-label="Assistance">${menu.map(([key, label]) => button(key, label, (key === tab || key === 'inbox' && tab === 'compose') ? 'aria-current="page"' : '')).join('')}</nav>
      <div class="support-content">${message ? `<p class="support-message" role="status">${esc(message)}</p>` : ''}${tab === 'compose' ? compose() : tab === 'notifications' ? notificationContent() : tab === 'account' ? accountContent() : inbox()}</div>`;
    if (busy) panel.querySelectorAll('input, select, textarea, button:not([data-support="close"])').forEach(control => { control.disabled = true; });
    panel.querySelector('.support-content').scrollTop = scroll;
    if (name) {
      const replacement = [...panel.querySelectorAll('[name]')].find(element => element.name === name);
      replacement?.focus({ preventScroll: true });
      if (selection) replacement?.setSelectionRange(...selection);
    }
  }

  async function perform(work) {
    if (busy) return;
    const operation = generation;
    busy = true;
    message = '';
    render();
    try { await work(() => operation === generation); }
    catch (error) {
      if (operation !== generation) return;
      if (error.status === 401) onUnauthorized();
      message = error instanceof TypeError ? 'Cette action nécessite une connexion. Vous pouvez réessayer.' : error.message;
    } finally { if (operation === generation) { busy = false; render(); onVoiceChange(true); } }
  }

  function selectTab(next, trigger) {
    if (!account) return;
    if (!open) opener = trigger || document.activeElement;
    if (next === 'compose' && !pending()) draft = newDraft();
    const needsFocus = !open;
    open = true;
    tab = next;
    detail = null;
    message = '';
    panel.hidden = false;
    onVoiceChange(true);
    render();
    if (needsFocus) panel.querySelector('[data-support="close"]')?.focus();
    if (next === 'inbox') void perform(async current => {
      const page = await request('/api/feedback');
      if (current()) { entries = page.items; more = page.more; }
    });
    if (next === 'notifications') void refreshNotifications();
    if (next === 'account' && account.role === 'admin') void perform(async current => {
      const [list, settings] = await Promise.all([request('/api/admin/accounts'), request('/api/admin/feedback-settings')]);
      if (current()) { accounts = list.accounts; maxMinutes = settings.maxMinutes; }
    });
  }

  function close(focus = true) {
    open = false;
    panel.hidden = true;
    panel.innerHTML = '';
    onVoiceChange(true);
    if (focus) {
      const safeTarget = opener?.isConnected && !opener.hidden ? opener : document.querySelector('[data-action="feedback-open"]');
      safeTarget?.focus();
    }
    opener = null;
  }

  panel.addEventListener('input', event => {
    const field = event.target;
    if (field.form?.dataset.supportForm !== 'compose') return;
    draft[field.name] = field.value;
    const submit = field.form.querySelector('[type=submit]');
    submit.disabled = busy || voice.status.active || !draft.text.trim();
    const clear = field.form.querySelector('[data-support="draft-clear"]');
    clear.disabled = busy || !pending();
  });
  panel.addEventListener('submit', event => {
    const form = event.target;
    if (!form.dataset.supportForm) return;
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    void perform(async current => {
      switch (form.dataset.supportForm) {
        case 'compose': {
          if (voice.status.active || !draft.text.trim()) return;
          draftId ??= crypto.randomUUID();
          const entry = await request('/api/feedback', { method: 'POST', data: { id: draftId, area: draft.area, type: draft.type, message: draft.text, originalMessage: draft.original || draft.text, originalKind: draft.original ? 'transcript' : 'written', version: '1.3.0' } });
          if (!current()) return;
          draft = newDraft(); draftId = null;
          entries = [entry, ...entries.filter(item => item.id !== entry.id)];
          tab = 'inbox'; detail = entry;
          voice.reset();
          toast('Retour envoyé. Merci !');
          break;
        }
        case 'invite': {
          const result = await request('/api/admin/accounts', { method: 'POST', data });
          if (!current()) return;
          invitation = result.link;
          const list = await request('/api/admin/accounts');
          if (current()) accounts = list.accounts;
          break;
        }
        case 'voice-settings': {
          const result = await request('/api/admin/feedback-settings', { method: 'PUT', data: { maxMinutes: Number(data.maxMinutes) } });
          if (current()) { maxMinutes = result.maxMinutes; message = 'Durée enregistrée.'; }
          break;
        }
        case 'reply': {
          if (!detail) return;
          const result = await request(`/api/admin/feedback/${detail.id}`, { method: 'PATCH', data });
          if (current()) { detail = result; entries = entries.map(item => item.id === result.id ? result : item); message = 'Retour mis à jour.'; }
          break;
        }
      }
    });
  });

  panel.addEventListener('click', event => {
    const control = event.target.closest('[data-support]');
    if (!control) return;
    const { support: action, id } = control.dataset;
    if (action === 'close') { close(); return; }
    if (busy) return;
    if (['inbox', 'compose', 'account', 'notifications'].includes(action)) { selectTab(action); return; }
    if (action === 'voice-start') { void voice.start(); return; }
    if (action === 'voice-stop') { voice.stop(); return; }
    if (action === 'voice-retry') { void voice.retry(); return; }
    if (action === 'voice-cancel' && confirm('Abandonner cet audio ? Le texte saisi est conservé.')) voice.reset();
    if (action === 'voice-recover' && confirm('Récupérer le texte disponible et abandonner les segments non transcrits ?')) voice.recover();
    if (action === 'draft-clear' && confirm('Effacer ce brouillon et l’audio associé ?')) { draft = newDraft(); draftId = null; voice.reset(); }
    if (action === 'back') { selectTab('inbox'); return; }
    if (action === 'copy') { void navigator.clipboard.writeText(invitation).then(() => toast('Lien copié.'), () => toast('Sélectionnez le lien pour le copier.')); return; }
    const confirmed = action === 'delete' ? confirm('Supprimer définitivement ce retour ?') : action === 'logout' && pending() ? confirm('Abandonner le retour en cours et se déconnecter ?') : action === 'legacy' ? confirm('Copier ici le journal créé avant les comptes sur cet appareil ?') : true;
    if (!confirmed) return;
    void perform(async current => {
      switch (action) {
        case 'detail': {
          const entry = await request(`/api/feedback/${id}`);
          if (current()) detail = entry;
          break;
        }
        case 'notification': {
          const item = notifications.items.find(item => item.id === id);
          if (!item) return;
          const entry = await request(`/api/feedback/${item.feedbackId}`);
          if (!current()) return;
          await request('/api/notifications/read', { method: 'POST', data: { id } });
          if (current()) { tab = 'inbox'; detail = entry; void refreshNotifications(); }
          break;
        }
        case 'read-all':
          await request('/api/notifications/read', { method: 'POST', data: {} });
          if (current()) { notifications.count = 0; notifications.items = notifications.items.map(item => ({ ...item, readAt: item.readAt ?? Date.now() })); updateBadge(); }
          break;
        case 'more': {
          const page = await request(`/api/feedback?offset=${entries.length}`);
          if (current()) { entries = [...entries, ...page.items.filter(item => !entries.some(entry => entry.id === item.id))]; more = page.more; }
          break;
        }
        case 'analyse': {
          if (!detail) return;
          const result = await request(`/api/feedback/${detail.id}/analyse`, { method: 'POST' });
          if (current()) { detail = result; entries = entries.map(item => item.id === result.id ? result : item); message = 'Traitement actualisé.'; }
          break;
        }
        case 'delete': {
          if (!detail) return;
          const id = detail.id;
          await request(`/api/admin/feedback/${id}`, { method: 'DELETE' });
          if (current()) { entries = entries.filter(item => item.id !== id); detail = null; void refreshNotifications(); }
          break;
        }
        case 'toggle-account': {
          const person = accounts.find(item => item.id === id);
          if (!person) return;
          await request(`/api/admin/accounts/${id}`, { method: 'PATCH', data: { disabled: !person.disabled } });
          const list = await request('/api/admin/accounts');
          if (current()) accounts = list.accounts;
          break;
        }
        case 'inspect-account': {
          const result = await request(`/api/admin/accounts/${id}/journal`);
          if (current()) { close(false); openJournal(result); }
          break;
        }
        case 'legacy': await importLegacy(); break;
        case 'logout': await logout(); break;
      }
    });
  });

  panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
  resume.addEventListener('click', () => selectTab('compose', resume));
  window.addEventListener('beforeunload', event => { if (pending()) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('online', refreshNotifications);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshNotifications(); });
  setInterval(refreshNotifications, 30_000);
  return {
    open: selectTab, updateBadge,
    usesMicrophone: () => ['requesting', 'recording'].includes(voice.status.phase),
    setAccount(next) {
      ++generation;
      account = next;
      busy = false;
      detail = null;
      tab = 'inbox';
      entries = []; accounts = []; more = false;
      message = invitation = '';
      maxMinutes = 30;
      notifications = { items: [], count: 0 };
      draft = newDraft(); draftId = null;
      close(false);
      voice.reset();
      updateBadge();
      if (account) void refreshNotifications();
    }
  };
}
