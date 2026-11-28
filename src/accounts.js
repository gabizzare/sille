const sessionKey = 'bebesuivi-offline-account';
const invitationPattern = /^#invitation=([\w-]{43})$/;
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export async function request(path, { method = 'GET', data, body, headers, signal } = {}) {
  const response = await fetch(path, {
    method, credentials: 'same-origin', cache: 'no-store', signal,
    headers: data === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: data === undefined ? body : JSON.stringify(data)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) throw Object.assign(new Error(payload?.error ?? 'Service BébéSuivi indisponible.'), { status: response.status });
  return payload;
}

export function accountGate(root, onChange) {
  let current = null;
  let pendingRefresh;
  let generation = 0;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('bebesuivi-session') : null;

  function cachedAccount() {
    try {
      const account = JSON.parse(localStorage.getItem(sessionKey));
      if (account?.id && account.expiresAt > Date.now()) return account;
    } catch {}
    return null;
  }

  function change(account, save = true) {
    const old = current;
    current = account;
    if (save) {
      try {
        if (account) localStorage.setItem(sessionKey, JSON.stringify(account));
        else localStorage.removeItem(sessionKey);
      } catch {}
    }
    if (old?.id !== account?.id) onChange(account);
  }

  function clearInvitation() { history.replaceState(null, '', location.pathname + location.search); }

  function showForm({ email, token, message = '' } = {}) {
    root.innerHTML = `<main id="main" class="account-gate" tabindex="-1"><section class="card account-card">
      <span class="brand-mark" aria-hidden="true">b</span>
      <h1>${token ? 'Activer votre compte' : 'Connexion à BébéSuivi'}</h1>
      <p>${token ? 'Choisissez votre mot de passe pour cette adresse invitée. Votre journal sera synchronisé avec le serveur et pourra être consulté par l’administration pour l’assistance.' : 'L’accès est réservé aux personnes invitées.'}</p>
      <form id="account-form">
        <label>Adresse e-mail<input name="email" autocomplete="username" type="email" required maxlength="254" value="${escapeHtml(email)}" ${token ? 'readonly' : ''}></label>
        <label>${token ? 'Créer un mot de passe' : 'Mot de passe'}<input name="password" type="password" autocomplete="${token ? 'new-password' : 'current-password'}" required maxlength="256" ${token ? 'minlength="12"' : ''}></label>
        ${token ? '<label>Confirmer le mot de passe<input name="confirm" type="password" autocomplete="new-password" required maxlength="256" minlength="12"></label>' : ''}
        <p class="support-error" role="alert">${escapeHtml(message)}</p>
        <button class="support-primary" type="submit">${token ? 'Activer le compte' : 'Se connecter'}</button>
        ${token ? '<button type="button" class="support-secondary" id="cancel-invite">Revenir à la connexion</button>' : ''}
      </form></section></main>`;
    root.querySelector('#cancel-invite')?.addEventListener('click', () => { clearInvitation(); void refresh(); });
    root.querySelector('#account-form').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const submit = form.querySelector('[type=submit]');
      const problem = form.querySelector('[role=alert]');
      if (token && values.get('password') !== values.get('confirm')) { problem.textContent = 'Les deux mots de passe doivent être identiques.'; return; }
      const operation = ++generation;
      submit.disabled = true;
      problem.textContent = '';
      try {
        const data = token ? { token, password: values.get('password') } : { email: values.get('email'), password: values.get('password') };
        const { account } = await request(token ? '/api/invitation' : '/api/session/login', { method: 'POST', data });
        if (operation !== generation) return;
        if (token) clearInvitation();
        change(account);
        channel?.postMessage('refresh');
      } catch (error) { problem.textContent = error instanceof TypeError ? 'La connexion requiert un accès au réseau.' : error.message; }
      finally { submit.disabled = false; }
    });
  }

  async function refresh() {
    if (pendingRefresh) return pendingRefresh;
    const operation = generation;
    const connected = async () => {
      const token = location.hash.match(invitationPattern)?.[1];
      if (token) {
        change(null, false);
        try {
          const { email } = await request('/api/invitation', { method: 'POST', data: { token } });
          if (operation === generation) showForm({ email, token });
        } catch (error) {
          if (operation !== generation) return;
          if (error.status === 404) clearInvitation();
          showForm({ message: error instanceof TypeError ? 'Connectez-vous à Internet et rechargez pour activer l’invitation.' : error.message });
        }
        return;
      }
      try {
        const { account } = await request('/api/session');
        if (operation !== generation) return;
        change(account);
        if (!account && !root.querySelector('#account-form')) showForm();
      } catch (error) {
        if (operation !== generation) return;
        const saved = error instanceof TypeError ? cachedAccount() : null;
        change(saved, false);
        if (!saved && !root.querySelector('#account-form')) showForm({ message: 'Connexion au serveur indisponible.' });
      }
    };
    pendingRefresh = connected().finally(() => { pendingRefresh = null; });
    return pendingRefresh;
  }

  channel?.addEventListener('message', () => { void refresh(); });
  return {
    refresh,
    account: () => current,
    async logout() {
      ++generation;
      await request('/api/session/logout', { method: 'POST', data: {} });
      change(null);
      showForm();
      channel?.postMessage('refresh');
    }
  };
}
