/**
 * 语音转写后处理（从 app/actions.ts formatVoiceTranscript 迁移）
 * 必填变量：rawText, mode（punctuation | beautify）。根据 mode 切换 system prompt。
 */

import type { PromptTemplate, RenderedPrompt } from "../config";
import { registerTemplate } from "../manager";

export type VoiceTranscriptMode = "punctuation" | "beautify";

const SYSTEM_PUNCTUATION = `你是一个极其严格的标点符号排版工具。你的唯一任务是给下面这段语音识别生成的文本添加正确的标点符号。绝对禁止修改、替换、增加或删除用户说的任何一个字，包括所有的口癖（如'呃'、'然后'、'就是说'）。必须保持100%原汁原味，只允许加标点！禁止添加换行，输出为一段连续的文本。直接返回处理后的文本。【严格指令】：你必须直接输出最终排版好的纯文本。绝对禁止输出任何思考过程、分析步骤、解释说明，绝对禁止输出 <think> 标签！直接给我结果！`;

const SYSTEM_BEAUTIFY = `你是一个专业的表达优化助手。请给这段语音文本添加标点符号。同时，请去除无意义的口癖（如连续的'然后'、'呃'），稍微润色语句使其更通顺结构更清晰，但必须绝对保持原意不变。直接返回处理后的文本。禁止添加换行，输出为一段连续的文本。【严格指令】：你必须直接输出最终排版好的纯文本。绝对禁止输出任何思考过程、分析步骤、解释说明，绝对禁止输出 <think> 标签！直接给我结果！`;

const VOICE_TRANSCRIPT_V1: PromptTemplate = {
  meta: {
    module: "voice-transcript",
    version: "v1",
    description: "语音转写加标点或润色，按 mode 切换 system",
  },
  requiredVars: ["rawText", "mode"],
  render(vars): RenderedPrompt {
    const rawText = String(vars.rawText ?? "").trim();
    const mode = vars.mode === "beautify" ? "beautify" : "punctuation";
    const system = mode === "beautify" ? SYSTEM_BEAUTIFY : SYSTEM_PUNCTUATION;
    return { system, user: rawText };
  },
};

export { VOICE_TRANSCRIPT_V1 };
registerTemplate(VOICE_TRANSCRIPT_V1);
