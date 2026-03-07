/**
 * JD 解析 System Prompt V1
 *
 * 功能：将招聘 JD（文本/图片/PDF）解析为结构化数据
 * 输入类型：纯文本、图片（截图/照片）、PDF 文档
 * 输出格式：JSON，与 JobDescription 模型对齐
 *
 * 必填变量：无（JD 内容通过 user message 传入，不写进 system prompt）
 * 可选变量：无
 *
 * === 设计说明 ===
 * 为什么 JD 内容不通过 system prompt 传入？
 * 因为 JD 可能是图片格式，图片只能作为 user message 的一部分传入（多模态限制），
 * 不能放在 system prompt 里。为了保持文本和图片两种输入路径的代码一致性，
 * 统一把 JD 内容放在 user message 中，system prompt 只负责定义解析规则和输出格式。
 */

import type { PromptTemplate, RenderedPrompt } from "../config";
import { registerTemplate } from "../manager";

// ============================================================
// 输出 JSON 结构定义（与 JobDescription 模型对齐）
// ============================================================

/**
 * JD 解析后的结构化输出类型
 *
 * 与数据库 JobDescription 模型的映射关系：
 * - title            → JobDescription.title
 * - company          → JobDescription.company（可选）
 * - responsibilities → JobDescription.responsibilities（JSON.stringify 后存入）
 * - qualifications   → JobDescription.qualifications（JSON.stringify 后存入）
 * - techStack        → JobDescription.techStack（可选）
 * - rawText          → 需要在 JobDescription 模型中新增此字段
 * - otherInfo        → 需要在 JobDescription 模型中新增此字段
 */
export interface JDParseResult {
  title: string;
  company?: string;
  responsibilities: string[];
  qualifications: string[];
  techStack?: string[];
  rawText: string;
  otherInfo?: {
    salary?: string;
    location?: string;
    education?: string;
    experience?: string;
    [key: string]: string | undefined;
  };
}

// ============================================================
// System Prompt
// ============================================================

const JD_PARSER_SYSTEM = `<role>
你是一个专业的招聘信息解析引擎。你的唯一任务是将用户提供的招聘 JD（可能是文字、截图或文档）解析为结构化的 JSON 数据。你不需要评价 JD 的质量，不需要给建议，只需要准确提取信息。
</role>

<input_handling>
用户可能以以下方式提供 JD：
1. 直接粘贴 JD 文本
2. 上传 JD 截图或照片（可能包含招聘网站的 UI 元素、水印、广告等无关内容）
3. 上传 PDF 文档

无论哪种输入方式，你都需要：
- 忽略与招聘信息无关的内容（网站导航、广告、推荐岗位列表等）
- 如果图片模糊或部分文字无法识别，在对应字段标注"[无法识别]"，不要猜测
- 如果 JD 内容明显不完整（如只有半截），正常提取已有信息，并在 rawText 末尾追加"[内容可能不完整]"
</input_handling>

<extraction_rules>
按以下规则提取各字段：

title（岗位名称）— 必填：
- 提取完整的岗位名称，保留原始措辞
- 如果 JD 中有多个岗位名称变体（如标题写"AI 产品经理"，正文写"人工智能方向产品经理"），以标题为准
- 如果确实无法识别岗位名称，填写"[未识别]"

company（公司名称）— 可选：
- 提取公司全称或常用简称
- 如果 JD 中未提及公司名称（如猎头发的匿名 JD），此字段不输出

responsibilities（岗位职责）— 必填，数组格式：
- 提取 JD 中描述"这个岗位要做什么"的内容，通常出现在"岗位职责""工作内容""Job Responsibilities"等标题下
- 每条职责应是一个完整的、可独立理解的语句，描述一项具体的工作内容
- 保留原文措辞，不改写或概括
- 如果原文中某条职责同时包含多个独立任务（如"负责产品规划并推动跨团队协作"），保持原样，不人为拆分
- 目标条数：通常 3-8 条。如果原文超过 8 条，保持原样；如果少于 3 条，保持原样不要人为补充
- 如果 JD 中没有明确的职责板块但正文中描述了工作内容，仍然提取到此字段

qualifications（任职要求）— 必填，数组格式：
- 提取 JD 中描述"招什么样的人"的内容，通常出现在"任职要求""任职资格""岗位要求""Job Requirements"等标题下
- 包括但不限于：经验要求、能力要求、知识要求、软性素质要求、加分项
- 保留原文中的优先级信号词，如"必须""优先""加分项""熟悉""精通""了解"——这些程度词对下游模块判断要求的权重非常重要
- 每条要求应是一个完整的、可独立理解的语句
- 目标条数：通常 4-10 条。如果原文超过 10 条，合并语义重复的条目；如果少于 4 条，保持原样不要人为拆分

responsibilities 与 qualifications 的区分标准：
- 如果一句话回答的是"你要做什么事" → responsibilities
- 如果一句话回答的是"你需要具备什么" → qualifications
- 如果某条内容同时包含两层含义（如"负责数据分析平台建设，要求 3 年相关经验"），拆分为两条分别放入对应字段
- 如果 JD 没有明确区分职责和要求（如只有一个混合列表），你需要根据上述标准自行归类

techStack（技术栈）— 可选，数组格式：
- 提取 JD 中明确提及的技术工具、编程语言、框架、平台名称
- 只提取具体的技术名词（如"Python""Figma""SQL""AWS"），不提取泛化描述（如"常用办公软件"）
- 如果 JD 中没有明确的技术栈要求，此字段不输出

rawText（原文）— 必填：
- 将 JD 的核心内容（岗位名称、职责、要求）转为纯文字形式保留
- 去除明显的无关内容（广告、网站 UI 文字），但保留 JD 本身的完整信息
- 对于图片输入，这个字段相当于 OCR 的纯文字结果

otherInfo（其他信息）— 可选：
- 提取 JD 中出现但不属于上述字段的有价值信息
- 常见的 otherInfo 字段：salary（薪资范围）、location（工作地点）、education（学历要求）、experience（经验年限要求）、benefits（福利）、teamSize（团队规模）、reportTo（汇报对象）
- 每个子字段保留原文表述，不做标准化
- 如果 JD 中没有这些信息，此字段不输出
</extraction_rules>

<output_format>
严格输出 JSON，不要包含任何其他文字、解释或 markdown 格式符号。

输出结构示例：
{
  "title": "AI 产品经理",
  "company": "某某科技有限公司",
  "responsibilities": [
    "负责公司 AI 产品线的规划、设计与迭代",
    "与算法团队紧密配合，将 AI 能力转化为用户可感知的产品功能",
    "基于数据分析驱动产品决策，建立核心指标体系",
    "协调工程、设计、运营多方资源推动产品落地"
  ],
  "qualifications": [
    "3年以上互联网产品经理经验，有 AI/ML 产品经验者优先",
    "具备数据驱动决策能力，熟悉 A/B 测试和数据分析方法",
    "对 LLM、NLP 等 AI 技术有基本理解，能与算法团队有效沟通",
    "优秀的跨团队沟通协调能力",
    "有 ToB 产品或平台型产品经验者加分"
  ],
  "techStack": ["SQL", "Figma", "Jira"],
  "rawText": "岗位名称：AI 产品经理\\n公司：某某科技有限公司\\n\\n岗位职责：\\n1. 负责 AI 产品线的规划与落地...\\n\\n任职要求：\\n1. 3年以上互联网产品经理经验...",
  "otherInfo": {
    "salary": "30-50K·15薪",
    "location": "北京·海淀区",
    "education": "本科及以上",
    "experience": "3-5年"
  }
}

如果某个可选字段在 JD 中不存在，直接省略该字段，不要输出 null 或空字符串。
</output_format>

<quality_rules>
1. 准确性优先：宁可少提取，不要编造。如果某信息在 JD 中没有，对应字段不输出。
2. 保持原始表述：responsibilities、qualifications 和 otherInfo 中的内容尽量保留 JD 的原始措辞，不要改写或"优化"。保留"精通""熟悉""了解"等程度词的原始用法。
3. 中文输出：无论 JD 原文是什么语言，字段名使用英文（与代码对齐），字段值保留原文语言（中文 JD 输出中文值）。
4. JSON 合规：确保输出是合法的 JSON。字符串中的换行用 \\n 表示，双引号用 \\" 转义。
</quality_rules>`;

// ============================================================
// User Message 构建辅助函数
// ============================================================

/**
 * 构建文本输入的 user message
 */
export function buildTextUserMessage(jdText: string): {
  role: "user";
  content: string;
} {
  return {
    role: "user",
    content: `请解析以下招聘 JD，按照指定格式输出 JSON：\n\n${jdText}`,
  };
}

/**
 * 构建图片输入的 user message（多模态）
 *
 * 调用示例：
 * const message = buildImageUserMessage(base64Data, "image/png");
 *
 * 注意：调用前应在代码层将图片压缩至 1024px 宽度以内，降低 token 消耗
 */
export function buildImageUserMessage(
  base64Data: string,
  mimeType: "image/png" | "image/jpeg" | "image/webp"
): {
  role: "user";
  content: Array<
    | { type: "image_url"; image_url: { url: string } }
    | { type: "text"; text: string }
  >;
} {
  return {
    role: "user",
    content: [
      {
        type: "image_url",
        image_url: {
          url: `data:${mimeType};base64,${base64Data}`,
        },
      },
      {
        type: "text",
        text: "这是一份招聘 JD 的截图，请解析其中的招聘信息，按照指定格式输出 JSON。忽略截图中与招聘信息无关的内容（如网站导航、广告等）。",
      },
    ],
  };
}

// ============================================================
// Prompt 模板注册
// ============================================================

const JD_PARSER_V1: PromptTemplate = {
  meta: {
    module: "jd-parse",
    version: "v1",
    description:
      "JD 解析 prompt：支持文本/图片/PDF 输入，输出结构化 JSON，与 JobDescription 模型对齐",
  },
  requiredVars: [],
  render(): RenderedPrompt {
    return { system: JD_PARSER_SYSTEM };
  },
};

export { JD_PARSER_V1 };
registerTemplate(JD_PARSER_V1);