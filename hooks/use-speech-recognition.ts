"use client";

import { useState, useRef, useCallback } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SpeechRecognition: any =
  typeof window !== "undefined"
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : undefined;

export function useSpeechRecognition() {
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<InstanceType<NonNullable<typeof SpeechRecognition>> | null>(null);
  const finalTranscriptRef = useRef("");
  const onResultRef = useRef<((transcript: string) => void) | null>(null);

  const supported = !!SpeechRecognition;

  const startListening = useCallback(
    (onTranscript: (text: string) => void) => {
      onResultRef.current = onTranscript;
      if (!SpeechRecognition) {
        setError("您的浏览器不支持语音输入，请使用 Chrome 或 Edge");
        return;
      }

      setError(null);
      setInterimTranscript("");
      finalTranscriptRef.current = "";

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "zh-CN";

      recognition.onstart = () => setIsListening(true);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onresult = (event: any) => {
        let interim = "";
        let final = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result[0].transcript;
          if (result.isFinal) {
            final += transcript;
          } else {
            interim += transcript;
          }
        }
        if (final) finalTranscriptRef.current += final;
        setInterimTranscript(interim);
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      recognition.onerror = (event: any) => {
        if (event.error === "no-speech") return;
        if (event.error === "aborted") return;
        if (event.error === "not-allowed") {
          setError("麦克风权限被拒绝，请在浏览器设置中允许访问麦克风");
          return;
        }
        if (event.error === "network") {
          setError("语音识别需要连接网络，Chrome 使用 Google 服务器");
          return;
        }
        setError(`语音识别错误: ${event.error}`);
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript("");
        const full = finalTranscriptRef.current.trim();
        const cb = onResultRef.current;
        onResultRef.current = null;
        if (full && cb) cb(full);
      };

      recognitionRef.current = recognition;
      recognition.start();
    },
    []
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    isListening,
    interimTranscript,
    error,
    supported,
    startListening,
    stopListening,
    clearError,
  };
}
