/**
 * 语音播报工具：过滤 <think> 标签后播报纯文本
 */

/** 剔除 <think> 标签及其包含的所有内容 */
function stripThinkTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** 高质量中文声音名称关键词（按优先级） */
const PREFERRED_VOICE_KEYWORDS = [
  "Xiaoxiao", // Windows 神经网络声音
  "Tingting",
  "Kyoko", // Mac 高质量声音
  "Google 普通话",
  "Google Mandarin",
  "Premium", // 高级声音
];

function matchesPreferredVoice(name: string): boolean {
  const lower = name.toLowerCase();
  return PREFERRED_VOICE_KEYWORDS.some(
    (kw) => lower.includes(kw.toLowerCase())
  );
}

/** 中文语言代码 */
const ZH_LANGS = ["zh-CN", "zh-HK", "zh-TW"];

function isChineseLang(lang: string): boolean {
  return ZH_LANGS.includes(lang) || lang.startsWith("zh");
}

/** 从声音列表中智能选择最佳中文声音 */
function selectBestChineseVoice(
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  const zhVoices = voices.filter((v) => isChineseLang(v.lang));
  if (zhVoices.length === 0) return null;

  // 1. 优先匹配已知高质量声音
  const preferred = zhVoices.find((v) => matchesPreferredVoice(v.name));
  if (preferred) return preferred;

  // 2. 退而求其次：优先 zh-CN，其次 zh-HK、zh-TW
  const preferredLang =
    zhVoices.find((v) => v.lang === "zh-CN") ||
    zhVoices.find((v) => v.lang === "zh-HK") ||
    zhVoices.find((v) => v.lang === "zh-TW");
  if (preferredLang) return preferredLang;

  // 3. 任意中文语音
  return zhVoices[0];
}

/** 模块级缓存：Chrome 异步加载 voices 后存入 */
let cachedVoices: SpeechSynthesisVoice[] = [];

function getVoices(): SpeechSynthesisVoice[] {
  if (cachedVoices.length > 0) return cachedVoices;
  const fresh = window.speechSynthesis.getVoices();
  if (fresh.length > 0) cachedVoices = fresh;
  return cachedVoices;
}

/**
 * 初始化语音列表（解决 Chrome 异步加载 voices 的坑）
 * 组件挂载时调用，返回清理函数
 */
export function initSpeechVoices(): () => void {
  if (typeof window === "undefined" || !window.speechSynthesis) return () => {};

  const updateCache = () => {
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) cachedVoices = voices;
  };

  updateCache();
  window.speechSynthesis.addEventListener("voiceschanged", updateCache);

  return () => {
    window.speechSynthesis.removeEventListener("voiceschanged", updateCache);
  };
}

/**
 * 播报文本（过滤 <think> 标签）
 * @param text 原始文本，可能包含 <think>...</think>
 * @param onEnd 播报结束时的回调（含取消、错误）
 */
export function speakText(text: string, onEnd?: () => void): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  const cleanText = stripThinkTags(text);
  if (!cleanText) return;

  try {
    window.speechSynthesis.cancel();
  } catch {
    // 忽略 cancel 可能抛出的异常
  }
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = "zh-CN";

  const voices = getVoices();
  const voice = selectBestChineseVoice(voices);
  if (voice) utterance.voice = voice;

  utterance.rate = 1.05;
  utterance.pitch = 1.0;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

/** 停止当前播报 */
export function stopSpeech(): void {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // 忽略 cancel 可能抛出的异常
  }
}
