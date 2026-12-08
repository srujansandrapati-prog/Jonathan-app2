const getCap = () => window.Capacitor || null;
const getPlugin = (name) => getCap()?.Plugins?.[name] || null;

export const nativeBridge = {
  isNative() {
    return Boolean(getCap()?.isNativePlatform?.());
  },

  platform() {
    return getCap()?.getPlatform?.() || 'web';
  },

  async haptic(style = 'LIGHT') {
    const Haptics = getPlugin('Haptics');
    if (Haptics?.impact) {
      try {
        await Haptics.impact({ style });
        return;
      } catch (_) { /* ignore */ }
    }
    if (navigator.vibrate) navigator.vibrate(15);
  },

  async speak(text, lang = 'en-IN', rate = 1.0) {
    if (!text) return;
    const TTS = getPlugin('TextToSpeech');

    if (TTS?.speak) {
      await TTS.stop().catch(() => {});
      return TTS.speak({
        text,
        lang,
        rate,
        pitch: 1.0,
        volume: 1.0,
        category: 'ambient'
      });
    }

    // Browser fallback
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      return new Promise((resolve) => {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang;
        utter.rate = rate;
        utter.onend = resolve;
        utter.onerror = resolve;
        window.speechSynthesis.speak(utter);
      });
    }
  },

  async stopSpeaking() {
    const TTS = getPlugin('TextToSpeech');
    if (TTS?.stop) {
      await TTS.stop().catch(() => {});
    } else if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  },

  async listen(lang = 'en-IN') {
    const SR = getPlugin('SpeechRecognition');

    if (SR?.start) {
      const perm = await SR.requestPermissions();
      if (perm.speechRecognition !== 'granted') {
        throw new Error('Microphone permission denied');
      }
      const result = await SR.start({
        language: lang,
        maxResults: 1,
        prompt: lang.startsWith('te') ? 'మాట్లాడండి...' : 'Listening...',
        partialResults: false,
        popup: false
      });
      return result?.matches?.[0] || '';
    }

    // Browser fallback
    const WebSR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!WebSR) {
      throw new Error('Speech recognition is unavailable in this browser.');
    }

    return new Promise((resolve, reject) => {
      const rec = new WebSR();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => resolve(e.results?.[0]?.[0]?.transcript || '');
      rec.onerror = (e) => reject(new Error(e.error || 'Voice recognition failed'));
      rec.start();
    });
  },

  /**
   * Connects to our Phase 6 custom Android Java plugin (`JonathanAlarm`).
   * Safely no-ops with metadata in browser testing.
   */
  async scheduleNativeAlarm(alarmPayload) {
    const JonathanAlarm = getPlugin('JonathanAlarm');
    if (JonathanAlarm?.schedule) {
      return JonathanAlarm.schedule(alarmPayload);
    }
    return { simulated: true, id: alarmPayload.id };
  },

  async cancelNativeAlarm(id) {
    const JonathanAlarm = getPlugin('JonathanAlarm');
    if (JonathanAlarm?.cancel) {
      return JonathanAlarm.cancel({ id });
    }
    return { simulated: true, id };
  },

  /**
   * Listens for Android lock-screen alarm / slot reminder intents on app resume.
   */
  onNativeAlarmTrigger(callback) {
    const JonathanAlarm = getPlugin('JonathanAlarm');
    if (JonathanAlarm?.addListener) {
      JonathanAlarm.addListener('alarmTriggered', callback);
    }
    // Also check URL hash/query for deep-link launch
    const params = new URLSearchParams(window.location.search);
    if (params.get('alarmId') || params.get('slotId')) {
      callback({
        alarmId: params.get('alarmId'),
        slotId: params.get('slotId'),
        mode: params.get('mode') || 'alarm'
      });
    }
  }
};
