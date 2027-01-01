type RecognitionAlternative = { transcript: string };
type RecognitionResult = { 0: RecognitionAlternative; isFinal: boolean };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type RecognitionErrorEvent = { error: string };
type RecognitionInstance = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void;
};
type RecognitionConstructor = new () => RecognitionInstance;
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

export function cleanVoiceTranscript(value: string): string {
  return value.replace(/\\s+/g, ' ').trim();
}

/** Uses the browser's native speech service; no audio is stored by LifeOS. */
export function startVoiceCapture(onTranscript: (value: string) => void, onError: (message: string) => void): (() => void) | null {
  if (typeof window === 'undefined') { onError('Voice input is unavailable in this environment.'); return null; }
  const speechWindow = window as SpeechWindow;
  const Constructor = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
  if (!Constructor) { onError('Voice input is not supported in this browser. Use keyboard or iPhone dictation.'); return null; }
  const recognition = new Constructor();
  recognition.lang = 'en-IN';
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.onresult = event => {
    const chunks: string[] = [];
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      if (event.results[index].isFinal) chunks.push(event.results[index][0].transcript);
    }
    const transcript = cleanVoiceTranscript(chunks.join(' '));
    if (transcript) onTranscript(transcript);
  };
  recognition.onerror = event => onError(event.error === 'not-allowed' ? 'Microphone permission was denied. Allow microphone access and retry.' : 'Voice capture failed. Please try again.');
  recognition.onend = () => undefined;
  try { recognition.start(); }
  catch { onError('Could not start microphone. Please retry.'); return null; }
  return () => recognition.stop();
}
