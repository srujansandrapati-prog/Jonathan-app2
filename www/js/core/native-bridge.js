import { toast } from './ui.js';

const getCap = () => window.Capacitor || null;
const getPlugin = (name) => getCap()?.Plugins?.[name] || null;

function getWebVoicesAsync() {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth) return resolve([]);
    const existing = synth.getVoices();
    if (existing.length > 0) return resolve(existing);

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve(synth.getVoices());
    };
    synth.onvoiceschanged = finish;
    setTimeout(finish, 450);
  });
}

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

    if ('speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      synth.cancel();

      const voices = await getWebVoicesAsync();
      const shortLang = lang.split('-')[0].toLowerCase();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(`${shortLang}-`)) ||
        voices.find((v) => v.lang.toLowerCase() === shortLang);

      if (shortLang === 'te' && !matchedVoice) {
        toast('Telugu voice not installed on device.', 3500);
      }

      return new Promise((resolve) => {
        setTimeout(() => {
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = matchedVoice ? matchedVoice.lang : lang;
          if (matchedVoice) utter.voice = matchedVoice;
          utter.rate = rate;
          utter.onend = resolve;
          utter.onerror = resolve;
          synth.speak(utter);
        }, 60);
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
      if (SR.requestPermissions) {
        const perm = await SR.requestPermissions();
        if (perm?.speechRecognition && perm.speechRecognition !== 'granted') {
          throw new Error('Microphone permission denied');
        }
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

  async startNativeAlarm(payload) {
    const JonathanAlarm = getPlugin('JonathanAlarm');
    if (JonathanAlarm?.startRinging) {
      return JonathanAlarm.startRinging(payload);
    }
    return { simulated: true };
  },

  async stopNativeAlarm() {
    const JonathanAlarm = getPlugin('JonathanAlarm');
    if (JonathanAlarm?.stopRinging) {
      return JonathanAlarm.stopRinging();
    }
    return { simulated: true };
  },


  onNativeAlarmTrigger(callback) {
    try {
      const JonathanAlarm = getPlugin('JonathanAlarm');
      if (JonathanAlarm?.addListener) {
        JonathanAlarm.addListener('alarmTriggered', callback);
      }
      if (JonathanAlarm?.checkPendingTrigger) {
        JonathanAlarm.checkPendingTrigger()
          .then((res) => {
            if (res && (res.alarmId || res.slotId)) {
              callback(res);
            }
          })
          .catch(() => {});
      }
    } catch (_) {
      // Ignore native bridge startup errors on non-native environments
    }

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('alarmId') || params.get('slotId')) {
        callback({
          alarmId: params.get('alarmId'),
          slotId: params.get('slotId'),
          mode: params.get('mode') || 'alarm'
        });
      }
    } catch (_) { /* ignore */ }
  }
};
