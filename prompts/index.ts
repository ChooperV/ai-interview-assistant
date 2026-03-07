/**
 * Prompt 模板统一入口：对外暴露 renderPrompt，并加载各模块模板完成注册
 */

import "./mock-interview/v1";
import "./mock-interview/v2";
import "./interview-report/v1";
import "./resume-questions/v1";
import "./voice-transcript/v1";
import "./jd-parse/v1";
import "./resume-parse/v1";

export { renderPrompt } from "./manager";
export type {
  PromptModule,
  PromptMeta,
  PromptTemplate,
  RenderedPrompt,
} from "./config";
export { ACTIVE_VERSIONS } from "./config";
