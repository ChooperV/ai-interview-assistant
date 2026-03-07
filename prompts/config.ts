/**
 * Prompt 模板类型定义与版本配置
 */

/** 功能模块标识 */
export type PromptModule =
  | "mock-interview"
  | "interview-report"
  | "resume-questions"
  | "voice-transcript"
  | "jd-parse"
  | "resume-parse";

/** 模板元信息 */
export interface PromptMeta {
  module: PromptModule;
  version: string;
  description?: string;
}

/** 渲染后的 prompt 结果（供 LLM API 使用） */
export interface RenderedPrompt {
  system?: string;
  user?: string;
}

/** 模板接口：每个模板文件导出实现该接口的对象 */
export interface PromptTemplate {
  meta: PromptMeta;
  /** 必填变量名列表，render 前会校验 */
  requiredVars: readonly string[];
  /** 根据变量渲染出 system / user 文本 */
  render: (vars: Record<string, unknown>) => RenderedPrompt;
}

/** 各模块当前启用的模板版本 */
export const ACTIVE_VERSIONS: Record<PromptModule, string> = {
  "mock-interview": "v2",
  "interview-report": "v1",
  "resume-questions": "v1",
  "voice-transcript": "v1",
  "jd-parse": "v1",
  "resume-parse": "v1",
};
