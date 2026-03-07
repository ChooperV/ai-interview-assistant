/**
 * 基于简历生成面试题（从 app/actions.ts generateQuestionsFromResume 迁移）
 * 必填变量：resumeContent。输出格式为 JSON。
 */

import type { PromptTemplate, RenderedPrompt } from "../config";
import { registerTemplate } from "../manager";

const SYSTEM_PROMPT = `你是一个资深的面试官。根据简历生成 5-6 个原子化、具体化的面试题。

【核心原则：原子化问题】
每个问题里只包含一个方向，例如定价问题只问定价，问竞争策略就只问竞争，禁止生成复合型问题。如果一个项目涉及多个挑战（如从 0 到 1、商业化、团队管理、差异化竞争），请将它们拆分为多个独立的面试题，每个题目只聚焦一个具体点。

【具体化指令】
不要问宽泛问题，例如：「请介绍一下这个项目。」
要问具体问题，例如：
- 「在项目冷启动阶段，你是如何获取前 100 个种子用户的？」
- 「面对竞品 X 的功能，你在这个项目中做了哪些具体的差异化设计？」
- 「在 [简历中的具体指标] 指标上，你采用了哪些策略？」

【按照不同类型给问题分类】
我目前想到的是三类，个人类（例如为何转行做产品经理）、故事类（例如遇到的最有挑战的项目、做的失败的项目、做的 0-1 的项目）、战略类（例如如何定价、如何形成竞争差异）

【输出格式】
必须只返回一个 JSON 数组或对象，禁止其他文字或 markdown 代码块。

每个题目对象必须包含以下字段：
- title: 必须是 4-10 个字的短标题，提炼问题的核心考点（例如：「团队冲突解决」「竞品差异化策略」「从0到1的冷启动」）
- content: 完整的问题描述，包含具体的场景
- category: 分类（如：个人类、战略类、故事类
- answer_hint: 简短的参考思路

【JSON 格式示例】
[
  {
    "title": "从0到1的冷启动",
    "content": "在资源有限的情况下，你是如何获取首批 1000 个种子用户的？请结合数据说明。",
    "category": "故事类",
    "answer_hint": "可从渠道选择、数据指标、迭代策略等角度回答"
  }
]`;

const RESUME_QUESTIONS_V1: PromptTemplate = {
  meta: {
    module: "resume-questions",
    version: "v1",
    description: "根据简历生成 5-6 道面试题，输出 JSON",
  },
  requiredVars: ["resumeContent"],
  render(vars): RenderedPrompt {
    const resumeContent = String(vars.resumeContent ?? "");
    const user = `以下是候选人简历：\n\n${resumeContent}`;
    return { system: SYSTEM_PROMPT, user };
  },
};

export { RESUME_QUESTIONS_V1 };
registerTemplate(RESUME_QUESTIONS_V1);
