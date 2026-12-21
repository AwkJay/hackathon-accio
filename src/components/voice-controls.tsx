'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX } from 'lucide-react';

// REQ:BONUS.VOICE
interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechCtor = new () => SpeechRecognitionLike;

export function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/cfm_[a-zA-Z0-9_]+/g, 'confirmation code')
    .replace(/[*_#>]/g, '')
    .replace(/₹(\d+)/g, '$1 rupees')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

export function VoiceControls({
  onTranscript,
  lastAssistantText,
}: {
  onTranscript: (text: string) => void;
  lastAssistantText?: string;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [locale, setLocale] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const spokenRef = useRef('');

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const win = window as unknown as {
        SpeechRecognition?: SpeechCtor;
        webkitSpeechRecognition?: SpeechCtor;
      };
      setSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!ttsEnabled || !lastAssistantText || lastAssistantText === spokenRef.current) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    spokenRef.current = lastAssistantText;
    const clean = stripForSpeech(lastAssistantText);
    if (!clean) return;
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = locale;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }, [lastAssistantText, locale, ttsEnabled]);

  function toggleListen() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: SpeechCtor;
      webkitSpeechRecognition?: SpeechCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = locale;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        // Safety UX: voice populates input box, never bypasses preview/confirm!
        onTranscript(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setLocale((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
        title="Switch voice locale (en-IN / hi-IN)"
        className="rounded-md border border-hairline bg-paper px-1.5 py-1 font-mono text-[10px] text-ink-secondary hover:border-border-strong"
      >
        {locale}
      </button>
      <button
        type="button"
        disabled={!supported}
        onClick={toggleListen}
        aria-label={listening ? 'Stop voice input' : 'Start voice input'}
        title={
          supported
            ? listening
              ? 'Listening… click to stop'
              : 'Speak your order (populates draft only)'
            : 'Voice input requires Chrome or Edge (Web Speech API)'
        }
        className={`rounded-lg border p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
          listening
            ? 'border-crimson bg-crimson-soft text-crimson'
            : 'border-hairline bg-paper text-ink-secondary hover:border-border-strong hover:text-ink'
        }`}
      >
        {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
      </button>
      <button
        type="button"
        onClick={() => {
          if (ttsEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
          }
          setTtsEnabled((v) => !v);
        }}
        aria-label={ttsEnabled ? 'Disable spoken replies' : 'Enable spoken replies'}
        title={ttsEnabled ? 'Spoken replies ON' : 'Read Genie replies aloud'}
        className={`rounded-lg border p-2 transition-colors ${
          ttsEnabled
            ? 'border-emerald bg-emerald-soft text-emerald'
            : 'border-hairline bg-paper text-ink-secondary hover:border-border-strong hover:text-ink'
        }`}
      >
        {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
      </button>
    </div>
  );
}
