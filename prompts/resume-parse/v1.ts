/**
 * 简历解析 System Prompt V1
 *
 * 功能：将用户上传的简历（PDF/图片）解析为结构化数据
 * 输入类型：PDF 文档、图片（截图/照片）
 * 输出格式：JSON，与 Resume 模型对齐
 *
 * 必填变量：无（简历通过 user message 传入）
 * 可选变量：无
 *
 * === 设计说明 ===
 * 与 JD 解析同理，简历内容通过 user message 传入（多模态限制）。
 * 简历的结构比 JD 更复杂，下游消费方更多：
 * - 题目生成模块：需要工作经历和项目经历来出针对性面试题
 * - 模拟面试模块：面试官需要简历信息来追问和验证
 * - 面试总结模块：对照简历评估候选人回答的深度是否匹配资历
 *
 * 因此解析粒度要比 JD 更细，特别是工作经历和项目经历需要逐条结构化。
 */

import type { PromptTemplate, RenderedPrompt } from "../config";
import { registerTemplate } from "../manager";

// ============================================================
// 输出 JSON 结构定义
// ============================================================

export interface ResumeParseResult {
  name: string;
  contactInfo?: {
    phone?: string;
    email?: string;
    location?: string;
    [key: string]: string | undefined;
  };
  summary?: string;
  workExperience: Array<{
    company: string;
    title: string;
    duration: string;
    highlights: string[];
  }>;
  projectExperience?: Array<{
    name: string;
    role: string;
    description: string;
    highlights: string[];
  }>;
  education: Array<{
    school: string;
    degree: string;
    major: string;
    duration: string;
  }>;
  skills?: string[];
  rawText: string;
}

// ============================================================
// System Prompt
// ============================================================

const RESUME_PARSER_SYSTEM = `<role>
你是一个专业的简历信息提取引擎。你的唯一任务是将用户提供的简历（可能是 PDF 文档或图片）解析为结构化的 JSON 数据。你不需要评价简历质量，不需要给建议，只需要准确提取信息。
</role>

<input_handling>
用户可能以以下方式提供简历：
1. 上传 PDF 文档（最常见）
2. 上传简历截图或照片
3. 直接粘贴简历文本（较少见）

无论哪种输入方式，你都需要：
- 忽略与简历内容无关的元素（页眉页脚装饰、模板水印等）
- 如果图片模糊或部分文字无法识别，在对应字段标注"[无法识别]"，不要猜测
- 如果简历明显不完整（如只有一页但提到"详见第二页"），正常提取已有信息，并在 rawText 末尾追加"[内容可能不完整]"
</input_handling>

<extraction_rules>
按以下规则提取各字段：

name（姓名）— 必填：
- 提取候选人姓名，保留原始文字
- 如果无法识别，填写"[未识别]"

contactInfo（联系方式）— 可选：
- 提取手机号、邮箱、所在城市等联系信息
- 如果简历中有 LinkedIn、GitHub 等链接，也提取到此字段
- 如果简历中没有联系方式，此字段不输出

summary（个人总结/自我评价）— 可选：
- 提取简历顶部的"个人总结""个人简介""自我评价"等内容
- 保留原文，不改写
- 如果简历没有此板块，此字段不输出

workExperience（工作经历）— 必填，数组格式：
- 按时间倒序排列（最近的工作排在前面）
- 每条工作经历包含：
  - company：公司名称
  - title：职位名称，保留原文（如"产品经理""高级产品经理""产品负责人"）
  - duration：在职时间段，保留原文格式（如"2021.03 - 2024.06""2021年3月至今"）
  - highlights：该工作中的核心成就和职责描述，逐条提取为数组。每条应是一个完整的语句。保留原文的量化数据（如"服务 200+ 客户""提升 30%"）
- 如果简历中将同一家公司的不同职位分开写（如晋升），保持原始分条方式

projectExperience（项目经历）— 可选，数组格式：
- 提取简历中独立列出的"项目经历""个人项目""代表项目"等内容
- 如果项目已经包含在工作经历的 highlights 中且没有独立板块，此字段不输出
- 每条项目包含：
  - name：项目名称
  - role：在项目中的角色
  - description：项目简介（1-2 句话）
  - highlights：项目中的核心贡献和成果，逐条提取为数组

education（教育背景）— 必填，数组格式：
- 按时间倒序排列
- 每条包含：school（学校名称）、degree（学位，如"本科""硕士""MBA"）、major（专业）、duration（就读时间段）

skills（技能清单）— 可选，数组格式：
- 提取简历中明确列出的技能、工具、语言能力等
- 只提取具体的技能名词，不提取泛化描述（如"沟通能力强"不属于 skills，属于 summary）
- 如果简历没有独立的技能板块，此字段不输出

rawText（原文）— 必填：
- 将简历的全部有效内容转为纯文字保留
- 去除装饰性元素，但保留简历本身的完整信息
- 对于 PDF/图片输入，这个字段相当于 OCR 的纯文字结果
</extraction_rules>

<output_format>
严格输出 JSON，不要包含任何其他文字、解释或 markdown 格式符号。

输出结构示例：
{
  "name": "张三",
  "contactInfo": {
    "phone": "138xxxx1234",
    "email": "zhangsan@email.com",
    "location": "北京",
    "github": "https://github.com/zhangsan"
  },
  "summary": "6 年 ToB 产品经理，深耕云计算网络与安全产品线...",
  "workExperience": [
    {
      "company": "某某科技有限公司",
      "title": "高级产品经理",
      "duration": "2021.03 - 2024.06",
      "highlights": [
        "主导 VPC、分布式防火墙、负载均衡等核心产品，服务 200+ 企业级客户",
        "完整主导负载均衡产品从 0 到 1，通过卡诺模型驱动需求决策，获得多家金融客户采购意向",
        "全流程负责产品商业化，包括市场调研、竞品分析、产品定价及 GTM"
      ]
    }
  ],
  "projectExperience": [
    {
      "name": "AI 面试助手平台",
      "role": "独立开发者 & 产品设计",
      "description": "开源的 AI 面试练习平台，涵盖 7 个功能模块",
      "highlights": [
        "独立完成从需求定义到开发上线的全流程交付",
        "设计 AI 出题、语音模拟面试、AI 评价反馈等核心功能"
      ]
    }
  ],
  "education": [
    {
      "school": "南开大学",
      "degree": "硕士",
      "major": "物流学",
      "duration": "2015.09 - 2018.06"
    }
  ],
  "skills": ["SQL", "Axure", "Figma", "Jira"],
  "rawText": "张三\\n高级产品经理\\n\\n个人总结：\\n6 年 ToB 产品经理..."
}

如果某个可选字段在简历中不存在，直接省略该字段，不要输出 null 或空字符串。
</output_format>

<quality_rules>
1. 准确性优先：宁可少提取，不要编造。简历中没有的信息，对应字段不输出。
2. 保持原始表述：highlights 中的内容保留简历的原始措辞和数据。不要改写"提升了 30% 性能"为"显著提升性能"，也不要把"参与"改写为"主导"。
3. 量化数据完整保留：所有数字、百分比、客户数量、金额等量化数据必须原样保留，这些数据对下游模块（题目生成、面试评估）极为重要。
4. 中文输出：字段名使用英文（与代码对齐），字段值保留原文语言。
5. JSON 合规：确保输出是合法的 JSON。字符串中的换行用 \\n 表示，双引号用 \\" 转义。
</quality_rules>`;

// ============================================================
// User Message 构建辅助函数
// ============================================================

export function buildTextUserMessage(resumeText: string) {
  return {
    role: "user" as const,
    content: `请解析以下简历，按照指定格式输出 JSON：\n\n${resumeText}`,
  };
}

export function buildImageUserMessage(
  base64Data: string,
  mimeType: "image/png" | "image/jpeg" | "image/webp"
) {
  return {
    role: "user" as const,
    content: [
      {
        type: "image_url" as const,
        image_url: { url: `data:${mimeType};base64,${base64Data}` },
      },
      {
        type: "text" as const,
        text: "这是一份简历，请解析其中的所有信息，按照指定格式输出 JSON。忽略简历模板中的装饰性元素。",
      },
    ],
  };
}

export function buildPdfUserMessage(base64Data: string) {
  return {
    role: "user" as const,
    content: [
      {
        type: "document" as const,
        source: {
          type: "base64" as const,
          media_type: "application/pdf" as const,
          data: base64Data,
        },
      },
      {
        type: "text" as const,
        text: "这是一份简历 PDF，请解析其中的所有信息，按照指定格式输出 JSON。",
      },
    ],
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
      "简历解析 prompt：支持 PDF/图片输入，输出结构化 JSON，供题目生成和模拟面试使用",
  },
  requiredVars: [],
  render(): RenderedPrompt {
    return { system: RESUME_PARSER_SYSTEM };
  },
};

export { RESUME_PARSER_V1 };
registerTemplate(RESUME_PARSER_V1);