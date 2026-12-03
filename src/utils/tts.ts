// Japanese Native Speech Synthesis (Web Speech API)
export function speakJapanese(text: string, rate: 0.75 | 1.0 = 1.0): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ja-JP';
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const jpVoice =
      voices.find((v) => v.lang.startsWith('ja') && /Kyoko|Otoya|Google|Microsoft/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith('ja'));
    if (jpVoice) utter.voice = jpVoice;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}
