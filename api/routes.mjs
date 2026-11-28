import { isIP } from 'node:net';
import { createFeedbackService, feedbackVoiceRoute, validateFeedbackInput } from './feedback-ai.mjs';
import { digest, error, hashPassword, normalizeEmail, sessionDuration, verifyPassword } from './store.mjs';
import { journalData } from '../src/journal-data.js';

const statuses = ['Nouveau', 'En cours', 'Traité', 'Archivé'];
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const tokenFormat = /^[A-Za-z0-9_-]{43}$/;

export function sendJson(response, status, data) {
  if (response.destroyed) return;
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(data));
}

async function readJson(request, limit = 4096) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) throw error(415, 'Envoi JSON requis.');
  if (Number(request.headers['content-length']) > limit) throw error(413, 'Requête trop volumineuse.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > limit) throw error(413, 'Requête trop volumineuse.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw error(400, 'Requête invalide.'); }
}

function clientIp(request, behindProxy) {
  const remote = request.socket.remoteAddress;
  const forwarded = request.headers['x-forwarded-for']?.split(',').at(-1)?.trim();
  return behindProxy && ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(remote) && forwarded && isIP(forwarded) ? forwarded : remote;
}

function rateLimiter() {
  const limits = new Map();
  return (key, max, window) => {
    const now = Date.now();
    if (limits.size >= 512) for (const [name, entry] of limits) if (entry.until <= now) limits.delete(name);
    if (!limits.has(key) && limits.size >= 4096) throw error(429, 'Service occupé. Réessayez plus tard.');
    let entry = limits.get(key);
    if (!entry || entry.until <= now) { entry = { count: 0, until: now + window }; limits.set(key, entry); }
    if (entry.count >= max) throw error(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
    entry.count++;
  };
}

function analysisFields(result) {
  return {
    cleanedMessage: result.cleanedMessage, cleanupStatus: result.cleanupStatus,
    summary: result.summary, analysisStatus: result.analysisStatus,
    analysisIssue: result.analysisIssue, analysisModel: result.analysisModel
  };
}

function whileConnected(response, work) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  response.once('close', cancel);
  return work(controller.signal).finally(() => response.off('close', cancel));
}

export function createApi({ store, origin, apiKey, fetchImpl, transcriptionModel, textModel }) {
  const secure = origin.startsWith('https:');
  const cookie = secure ? '__Host-bebesuivi' : 'bebesuivi-dev';
  const cookieParts = `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  const provider = createFeedbackService({ apiKey, fetchImpl, transcriptionModel, textModel, getSettings: () => ({ maxSeconds: store.voiceSeconds() }) });
  const limit = rateLimiter();
  const pendingSubmissions = new Set();
  let passwordOperations = 0;
  let audioOperations = 0;
  async function passwordOperation(work) {
    if (passwordOperations >= 4) throw error(429, 'Service occupé. Réessayez dans un instant.');
    passwordOperations++;
    try { return await work(); } finally { passwordOperations--; }
  }
  function setSession(response, session) {
    response.setHeader('Set-Cookie', `${cookie}=${session?.token ?? ''}; ${cookieParts}; Max-Age=${session ? sessionDuration / 1000 : 0}`);
    sendJson(response, 200, { account: session?.account ?? null });
  }
  return async function route(request, response, url) {
    const method = request.method;
    const { pathname } = url;
    if (method !== 'GET' && request.headers.origin !== origin) throw error(403, 'Origine de la requête refusée.');
    const ip = clientIp(request, secure);
    const secret = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
    const sessionHash = tokenFormat.test(secret ?? '') ? digest(secret) : null;
    const account = sessionHash ? store.session(sessionHash) : null;
    if (pathname === '/api/session' && method === 'GET') return sendJson(response, 200, { account });
    if (pathname === '/api/session/login' && method === 'POST') {
      limit(`login:${ip}`, 24, 15 * 60_000);
      const input = await readJson(request);
      let email;
      try { email = normalizeEmail(input.email); } catch { throw error(401, 'Adresse e-mail ou mot de passe incorrect.'); }
      limit(`login-email:${ip}:${email}`, 8, 15 * 60_000);
      const candidate = store.byEmail(email);
      const valid = await passwordOperation(() => verifyPassword(input.password, candidate?.password));
      if (!valid || candidate.disabled) throw error(401, 'Adresse e-mail ou mot de passe incorrect.');
      if (sessionHash) store.logout(sessionHash);
      return setSession(response, store.login(candidate.id, candidate.password));
    }
    if (pathname === '/api/session/logout' && method === 'POST') {
      if (sessionHash) store.logout(sessionHash);
      return setSession(response, null);
    }
    if (pathname === '/api/invitation' && method === 'POST') {
      limit(`invite:${ip}`, 24, 15 * 60_000);
      const input = await readJson(request);
      const hash = typeof input.token === 'string' && tokenFormat.test(input.token) ? digest(input.token) : '';
      const email = hash && store.inviteInfo(hash);
      if (!email) throw error(404, 'Ce lien est invalide, expiré ou déjà utilisé.');
      if (input.password === undefined) return sendJson(response, 200, { email });
      const password = await passwordOperation(() => hashPassword(input.password));
      const session = store.activate(hash, password);
      if (sessionHash) store.logout(sessionHash);
      return setSession(response, session);
    }
    if (!account) throw error(401, 'Connectez-vous pour continuer.');
    if (pathname.startsWith('/api/admin/') && account.role !== 'admin') throw error(403, 'Accès réservé à l’administration.');
    const ensureSession = () => {
      if (!store.session(sessionHash)) throw error(401, 'Votre session a expiré.');
    };
    if (pathname === '/api/journal' && method === 'GET') {
      const version = url.searchParams.get('since');
      const since = version === null ? undefined : Number(version);
      if (since !== undefined && (!Number.isSafeInteger(since) || since < 0)) throw error(400, 'Révision invalide.');
      return sendJson(response, 200, store.journal(account.id, since));
    }
    if (pathname === '/api/journal' && method === 'PUT') {
      limit(`journal:${account.id}`, 120, 60_000);
      const { revision, state } = await readJson(request, 20_971_520);
      if (!Number.isSafeInteger(revision) || revision < 0) throw error(400, 'Révision invalide.');
      let snapshot;
      try { snapshot = journalData(state); } catch (problem) { throw error(400, problem.message); }
      ensureSession();
      return sendJson(response, 200, store.saveJournal(account, revision, snapshot));
    }
    const inspectedAccount = pathname.match(/^\/api\/admin\/accounts\/([^/]+)\/journal$/)?.[1];
    if (inspectedAccount && method === 'GET') {
      if (!uuid.test(inspectedAccount)) throw error(400, 'Compte invalide.');
      limit(`inspect:${account.id}`, 120, 60_000);
      return sendJson(response, 200, store.inspectJournal(account, inspectedAccount));
    }
    if (pathname === '/api/admin/accounts' && method === 'GET') return sendJson(response, 200, { accounts: store.accounts() });
    if (pathname === '/api/admin/accounts' && method === 'POST') {
      limit(`admin-invites:${account.id}`, 30, 60_000);
      const { email } = await readJson(request);
      ensureSession();
      const invitation = store.invite(email);
      return sendJson(response, 201, { email: invitation.email, expiresAt: invitation.expiresAt, link: `${origin}/#invitation=${invitation.token}` });
    }
    const adminAccountId = pathname.match(/^\/api\/admin\/accounts\/([^/]+)$/)?.[1];
    if (adminAccountId && method === 'PATCH') {
      const { disabled } = await readJson(request);
      if (!uuid.test(adminAccountId) || typeof disabled !== 'boolean') throw error(400, 'Compte invalide.');
      ensureSession();
      store.setDisabled(adminAccountId, disabled);
      return sendJson(response, 200, { ok: true });
    }
    if (pathname === '/api/admin/feedback-settings') {
      if (method === 'GET') return sendJson(response, 200, { maxMinutes: store.voiceSeconds() / 60 });
      if (method === 'PUT') {
        const { maxMinutes } = await readJson(request);
        if (!Number.isInteger(maxMinutes) || maxMinutes < 5 || maxMinutes > 60) throw error(400, 'Choisissez une durée de 5 à 60 minutes.');
        ensureSession();
        store.setVoiceSeconds(maxMinutes * 60);
        return sendJson(response, 200, { maxMinutes });
      }
    }
    if (pathname === '/api/notifications' && method === 'GET') return sendJson(response, 200, store.notifications(account));
    if (pathname === '/api/notifications/read' && method === 'POST') {
      const { id } = await readJson(request);
      if (id !== undefined && (typeof id !== 'string' || !uuid.test(id))) throw error(400, 'Notification invalide.');
      ensureSession();
      store.markRead(account, id);
      return sendJson(response, 200, { ok: true });
    }
    if (pathname === '/api/feedback/transcribe') {
      if (audioOperations >= 4) throw error(429, 'Le service vocal est occupé. Réessayez dans un instant.');
      audioOperations++;
      try { await feedbackVoiceRoute({ request, response, url, context: { user: account, capabilities: { canSendFeedback: true } }, service: provider, sendJson }); }
      finally { audioOperations--; }
      return;
    }
    if (await feedbackVoiceRoute({ request, response, url, context: { user: account, capabilities: { canSendFeedback: true } }, service: provider, sendJson })) return;
    if (pathname === '/api/feedback' && method === 'GET') {
      const offset = Number(url.searchParams.get('offset') ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0) throw error(400, 'Page invalide.');
      return sendJson(response, 200, store.listFeedback(account, offset));
    }
    if (pathname === '/api/feedback' && method === 'POST') {
      const input = await readJson(request, 2_000_000);
      validateFeedbackInput(input);
      if (typeof input.id !== 'string' || !uuid.test(input.id)) throw error(400, 'Identifiant de retour invalide.');
      const previous = store.submittedFeedback(account, input.id);
      if (previous) return sendJson(response, 200, previous);
      if (pendingSubmissions.has(input.id)) throw error(409, 'Ce retour est encore en cours d’envoi. Réessayez dans un instant.');
      limit(`submit:${account.id}`, 10, 60_000);
      const { type, area } = input;
      const message = input.message.trim();
      pendingSubmissions.add(input.id);
      try {
        const result = await whileConnected(response, signal => provider.prepare(account.id, message, { area, type, signal }));
        ensureSession();
        const record = { type, area, message, version: typeof input.version === 'string' ? input.version.slice(0, 40) : '', originalMessage: input.originalMessage?.trim() || message, originalKind: input.originalKind ?? 'written', ...analysisFields(result) };
        return sendJson(response, 201, store.createFeedback(account, input.id, record));
      } finally { pendingSubmissions.delete(input.id); }
    }
    const feedbackRoute = pathname.match(/^\/api\/feedback\/([^/]+)(\/analyse)?$/);
    if (feedbackRoute && uuid.test(feedbackRoute[1])) {
      const [, id, analyse] = feedbackRoute;
      const record = store.getFeedback(account, id);
      if (!analyse && method === 'GET') return sendJson(response, 200, record);
      if (analyse && method === 'POST') {
        const analysis = await whileConnected(response, signal => provider.prepare(account.id, record.message, { area: record.area, type: record.type, signal, fresh: true }));
        if (analysis.analysisStatus === 'unavailable' && analysis.cleanupStatus === 'unavailable') throw error(503, 'La synthèse est indisponible. Le retour enregistré est conservé.');
        ensureSession();
        return sendJson(response, 200, store.updateAnalysis(account, id, record.updatedAt, analysisFields(analysis)));
      }
    }
    const adminFeedbackId = pathname.match(/^\/api\/admin\/feedback\/([^/]+)$/)?.[1];
    if (adminFeedbackId && uuid.test(adminFeedbackId)) {
      if (method === 'DELETE') { store.deleteFeedback(adminFeedbackId); return sendJson(response, 200, { ok: true }); }
      if (method === 'PATCH') {
        const { status, reply } = await readJson(request, 65_536);
        if (!statuses.includes(status) || typeof reply !== 'string' || reply.length > 10_000) throw error(400, 'Statut ou réponse invalide.');
        ensureSession();
        return sendJson(response, 200, store.updateFeedback(account, adminFeedbackId, status, reply.trim()));
      }
    }
    throw error(404, 'Page introuvable.');
  };
}
