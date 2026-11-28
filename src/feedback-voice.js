import { request } from './accounts.js';

export function createVoiceSession({ changed, append }) {
  let phase = 'idle', problem = '', progress = '', started = 0, seconds = 0;
  let generation = 0, parts = [], jobId, stream, recorder, timer, clock, controller;
  let totalBytes = 0, finishing = false;

  function notify(next, message = '') {
    phase = next;
    problem = message;
    changed();
  }

  function release() {
    clearTimeout(timer);
    clearInterval(clock);
    stream?.getTracks().forEach(track => track.stop());
    stream = recorder = null;
  }

  function reset() {
    generation++;
    controller?.abort();
    finishing = true;
    if (recorder?.state === 'recording') recorder.stop();
    release();
    parts = [];
    totalBytes = seconds = 0;
    progress = '';
    notify('idle');
  }

  async function transcribe(operation) {
    progress = 'Préparation de la transcription…';
    controller = new AbortController();
    notify('processing');
    try {
      for (let index = 0; index < parts.length; index++) {
        const part = parts[index];
        if (part.result) continue;
        progress = `Transcription ${index + 1} sur ${parts.length}`;
        changed();
        const result = await request('/api/feedback/transcribe', {
          method: 'POST', body: part.blob, signal: controller.signal,
          headers: { 'Content-Type': part.blob.type, 'X-Audio-Duration': String(part.seconds), 'X-Feedback-Job': jobId, 'X-Feedback-Part': String(index) }
        });
        if (operation !== generation) return;
        part.result = result;
      }
      progress = 'Assemblage de la dictée…';
      changed();
      const result = await request('/api/feedback/voice-complete', { method: 'POST', data: { jobId, count: parts.length }, signal: controller.signal });
      if (operation !== generation) return;
      append(result.cleanedMessage, result.originalMessage ?? result.cleanedMessage);
      parts = [];
      progress = '';
      notify('ready', result.warning);
    } catch (error) {
      if (operation === generation) notify('retry', error instanceof TypeError ? 'Connexion perdue. Votre prise est disponible pour réessayer.' : error.message);
    }
  }

  function stop() {
    finishing = true;
    clearTimeout(timer);
    if (recorder?.state === 'recording') recorder.stop();
  }

  async function start() {
    if (phase !== 'idle' && phase !== 'ready') return;
    const operation = ++generation;
    finishing = false;
    parts = [];
    totalBytes = seconds = 0;
    jobId = crypto.randomUUID();
    notify('requesting');
    try {
      const settings = await request('/api/feedback/capabilities');
      if (operation !== generation) return;
      if (!settings.available) throw new Error('La transcription vocale est indisponible. Vous pouvez écrire votre retour.');
      if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) throw new Error('Ce navigateur ne permet pas l’enregistrement audio.');
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('Format audio non pris en charge par ce navigateur.');
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (operation !== generation) { media.getTracks().forEach(track => track.stop()); return; }
      stream = media;
      started = performance.now();
      const elapsed = () => (performance.now() - started) / 1000;
      function recordPart() {
        const chunks = [];
        const partStart = performance.now();
        let partBytes = 0;
        const value = new MediaRecorder(media, { mimeType, audioBitsPerSecond: 64000 });
        recorder = value;
        value.ondataavailable = ({ data }) => {
          if (operation !== generation || !data.size) return;
          chunks.push(data);
          partBytes += data.size;
          totalBytes += data.size;
          if (partBytes >= settings.maxBytes - 131072 || totalBytes >= settings.maxTotalBytes - 131072) stop();
        };
        value.onerror = stop;
        value.onstop = () => {
          if (operation !== generation) return;
          clearTimeout(timer);
          const partSeconds = Math.min(settings.segmentSeconds, Math.max(0.1, (performance.now() - partStart) / 1000));
          if (partBytes) parts.push({ blob: new Blob(chunks, { type: value.mimeType }), seconds: partSeconds });
          if (!finishing && elapsed() < settings.maxSeconds) {
            try { recordPart(); return; } catch { finishing = true; }
          }
          release();
          if (parts.length) void transcribe(operation);
          else notify('idle', 'Aucun son n’a été enregistré.');
        };
        value.start(500);
        timer = setTimeout(() => {
          if (elapsed() >= settings.maxSeconds) finishing = true;
          if (value.state === 'recording') value.stop();
        }, Math.min(settings.segmentSeconds, Math.max(0.1, settings.maxSeconds - elapsed())) * 1000);
      }
      media.getAudioTracks().forEach(track => track.addEventListener('ended', stop, { once: true }));
      recordPart();
      clock = setInterval(() => {
        const next = Math.floor(elapsed());
        if (next === seconds) return;
        seconds = next;
        changed(true);
      }, 200);
      notify('recording');
    } catch (error) {
      if (operation !== generation) return;
      release();
      const message = error.name === 'NotAllowedError' ? 'Autorisez le microphone dans les réglages de votre navigateur.' : error.name === 'NotFoundError' ? 'Aucun microphone disponible.' : error.message;
      notify('idle', message);
    }
  }

  return {
    start, stop, reset,
    retry: () => transcribe(generation),
    recover() {
      const recovered = parts.filter(part => part.result).map(part => part.result);
      if (!recovered.length) return;
      append(recovered.map(result => result.cleanedMessage).join('\n\n'), recovered.map(result => result.originalMessage ?? result.cleanedMessage).join('\n\n'));
      reset();
      notify('ready', 'Les passages déjà transcrits ont été récupérés.');
    },
    get status() {
      return { phase, problem, progress, seconds, canRecover: parts.some(part => part.result), busy: ['requesting', 'recording', 'processing'].includes(phase), active: !['idle', 'ready'].includes(phase) };
    }
  };
}
