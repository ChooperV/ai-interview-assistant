/**
 * 简历解析 System Prompt V1
 *
 * 功能：将简历文本（PDF 提取）解析为结构化数据
 * 输入类型：纯文本（PDF 提取后的文字内容）
 * 输出格式：JSON，与 ResumeParseResult 对齐
 *
 * 必填变量：无（简历内容通过 user message 传入，不写进 system prompt）
 */

import type { PromptTemplate, RenderedPrompt } from "../config";
import { registerTemplate } from "../manager";

// ============================================================
// 输出 JSON 结构定义
// ============================================================

export interface ResumeParseResult {
  [key: string]: unknown;
}

// ============================================================
// System Prompt
// ============================================================

const RESUME_PARSER_SYSTEM = ``;

// ============================================================
// User Message 构建辅助函数
// ============================================================

export function buildTextUserMessage(resumeText: string): {
  role: "user";
  content: string;
} {
  return {
    role: "user",
    content: `请解析以下简历，按照指定格式输出 JSON：\n\n${resumeText}`,
  };
}

// ============================================================
// Prompt 模板注册
// ============================================================

const RESUME_PARSER_V1: PromptTemplate = {
  meta: {
    module: "resume-parse",
    version: "v1",
    description:
      "简历解析 prompt：将 PDF 提取的文本解析为结构化 JSON",
  },
  requiredVars: [],
  render(): RenderedPrompt {
    return { system: RESUME_PARSER_SYSTEM };
  },
};

export { RESUME_PARSER_V1 };
registerTemplate(RESUME_PARSER_V1);
