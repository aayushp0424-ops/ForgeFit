"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

type SpeechResultEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0?: { transcript: string } }> };
type Recognizer = {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; abort(): void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
const speechConstructor = () => {
  const browser = window as SpeechWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
};

export function VoiceFoodSearch({ onSearch }: { onSearch: (query: string) => void }) {
  const speech = useRef<Recognizer | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    setSupported(Boolean(speechConstructor()));
    return () => {
      const instance = speech.current;
      if (!instance) return;
      speech.current = null;
      instance.onend = instance.onerror = instance.onresult = null;
      try { instance.abort(); } catch { /* recognition may have already ended */ }
    };
  }, []);

  const stop = () => {
    const instance = speech.current;
    speech.current = null;
    if (instance) {
      instance.onend = instance.onerror = instance.onresult = null;
      try { instance.abort(); } catch { /* recognition may have already ended */ }
    }
    setListening(false);
  };
  const start = () => {
    const Recognition = speechConstructor();
    if (!Recognition || speech.current) return;
    setNotice("");
    try {
      const instance = new Recognition();
      instance.lang = navigator.language || "en-US";
      instance.continuous = false;
      instance.interimResults = false;
      let hasResult = false;
      let failed = false;
      instance.onresult = event => {
        if (speech.current !== instance) return;
        const text = Array.from(event.results).filter(result=>result.isFinal).map(result=>result[0]?.transcript ?? "").join(" ").trim();
        if (text) { hasResult = true; setTranscript(text); }
      };
      instance.onerror = event => {
        if (speech.current !== instance) return;
        failed = true;
        stop();
        setNotice(event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access wasn’t available. You can still type a food name."
          : event.error === "no-speech" ? "No speech detected. Try again or type a food name."
          : "Voice recognition couldn’t finish. Try again or type a food name.");
      };
      instance.onend = () => {
        if (speech.current !== instance) return;
        speech.current = null;
        setListening(false);
        if (!hasResult && !failed) setNotice("Nothing was transcribed. Try again or type a food name.");
      };
      speech.current = instance;
      instance.start();
      setListening(true);
    } catch {
      stop();
      setNotice("Your browser couldn’t start voice recognition. You can still type a food name.");
    }
  };

  return <div>
    <button className="button button-outline" type="button" aria-expanded={expanded} onClick={()=>{
      if (expanded) stop();
      setExpanded(!expanded);
    }}><Mic size={17} aria-hidden="true"/> Voice search</button>
    {expanded && <div className="panel ff-block">
      {supported ? <>
        <p>Say one food name. Your browser may process microphone audio online. Nothing is logged until you confirm a portion.</p>
        <button className="button button-outline" type="button" onClick={listening ? stop : start}>
          {listening ? "Stop listening" : "Start microphone"}
        </button>
      </> : <p>Voice recognition isn’t available in this browser. Type a food name below instead.</p>}
      <p role="status" className="tiny-muted">{listening ? "Listening…" : notice}</p>
      <label className="field"><span>Food name</span><input value={transcript} maxLength={200} onChange={event=>setTranscript(event.target.value)} placeholder="e.g. Greek yogurt"/></label>
      <button className="button button-primary" type="button" disabled={listening || transcript.trim().length < 2} onClick={()=>{
        onSearch(transcript.trim()); setExpanded(false);
      }}>Search for this food</button>
    </div>}
  </div>;
}
