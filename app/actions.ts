"use server";

import { cache } from "react";
import OpenAI from "openai";
import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { renderPrompt } from "@/prompts";
import { getFullAIModelConfig } from "@/app/ai-config-actions";

async function createOpenAIClientFromConfigId(configId: string): Promise<{ client: OpenAI; modelId: string } | { error: string }> {
  const config = await getFullAIModelConfig(configId);
  if (!config) return { error: "AI 配置不存在" };
  if (!config.apiKey?.trim()) return { error: "请先配置 API Key" };
  return {
    client: new OpenAI({
      apiKey: config.apiKey.trim(),
      baseURL: config.baseURL?.trim() || undefined,
    }),
    modelId: config.modelId?.trim() || "MiniMax-M2.1-lightning",
  };
}

export type AIGeneratedQuestion = {
  title: string;
  content: string;
  category: string;
  difficulty: number;
  answer_hint: string;
};

/** 尝试修复常见 JSON 格式问题（尾部逗号、注释等） */
function tryFixJson(s: string): string {
  return s
    .replace(/,\s*([}\]])/g, "$1") // 尾部逗号
    .replace(/\/\*[\s\S]*?\*\//g, "") // 块注释
    .replace(/\/\/[^\n]*/g, ""); // 行注释
}

function parseAIResponse(text: string): { questions: AIGeneratedQuestion[]; parseError?: string; rawPreview?: string } {
  const raw = text.trim();
  let jsonStr = raw;

  // 提取 JSON：多种方式尝试
  const codeBlockMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1].trim();
  }
  // 若当前没有数组/对象结构，从全文提取
  if (!jsonStr.startsWith("[") && !jsonStr.startsWith("{")) {
    const arrayMatch = raw.match(/\[[\s\S]*\]/);
    if (arrayMatch) jsonStr = arrayMatch[0];
    else {
      const objectMatch = raw.match(/\{[\s\S]*\}/);
      if (objectMatch) jsonStr = objectMatch[0];
    }
  }

  const rawPreview = raw.length > 400 ? raw.slice(0, 400) + "..." : raw;

  const parseAttempts = [jsonStr, tryFixJson(jsonStr), tryFixJson(raw)];
  for (const attempt of parseAttempts) {
    if (!attempt?.trim()) continue;
    const result = tryParse(attempt);
    if (result.questions.length > 0) return result;
  }

  return {
    questions: [],
    parseError: "JSON 解析失败",
    rawPreview,
  };
}

function tryParse(jsonStr: string): { questions: AIGeneratedQuestion[] } {
  try {
    const parsed = JSON.parse(jsonStr);
    // 支持 { questions: [...] } 或 { data: [...] } 或直接 [...]
    let arr: unknown[] = [];
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === "object") {
      arr = (parsed.questions ?? parsed.data ?? parsed.list ?? parsed.items ?? parsed.question ?? [parsed]) as unknown[];
      if (!Array.isArray(arr)) arr = [arr];
    }

    const questions = arr
      .filter((q: unknown): q is Record<string, unknown> => q != null && typeof q === "object")
      .map((q: Record<string, unknown>) => {
        const content = String(q.content ?? q.question ?? q.text ?? "");
        if (!content) return null;
        const rawTitle = String(q.title ?? "").trim();
        const title = rawTitle || content.trim().slice(0, 10) || "未命名题目";
        return {
          title,
          content,
          category: String(q.category ?? q.type ?? "其他"),
          difficulty: Math.min(5, Math.max(1, Number(q.difficulty ?? q.level ?? 1) || 1)),
          answer_hint: String(q.answer_hint ?? q.answerHint ?? q.answer ?? q.hint ?? ""),
        };
      })
      .filter((q): q is AIGeneratedQuestion => q !== null);

    return { questions };
  } catch {
    return { questions: [] };
  }
}

export type JobDescriptionRecord = {
  id: string;
  title: string;
  company: string | null;
  requirements: string;
  techStack: string | null;
  createdAt: Date;
};

export async function parseJDImage(params: {
  base64Image: string;
  configId: string;
}): Promise<{ id?: string; jd?: JobDescriptionRecord; error?: string }> {
  const { base64Image, configId } = params;
  const result = await createOpenAIClientFromConfigId(configId);
  if ("error" in result) return { error: result.error };
  const { client, modelId } = result;
  const dataUrl = base64Image.startsWith("data:") ? base64Image : `data:image/jpeg;base64,${base64Image}`;

  try {
    const { system, user } = renderPrompt("jd-parse", {});

    const completion = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: system! },
        {
          role: "user",
          content: [
            { type: "text", text: user ?? "请解析这张招聘要求图片，并只返回 JSON。" },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      max_tokens: 2048,
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return { error: "AI 未返回有效内容" };

    let jsonStr = content.trim();
    const codeBlock = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlock) jsonStr = codeBlock[1].trim();
    if (!jsonStr.startsWith("{")) {
      const m = content.match(/\{[\s\S]*\}/);
      if (m) jsonStr = m[0];
    }
    jsonStr = tryFixJson(jsonStr);

    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    const title = String(parsed.title ?? "").trim() || "未命名职位";
    const company = parsed.company != null ? String(parsed.company).trim() || null : null;
    const requirements = String(parsed.requirements ?? "").trim() || "（未解析出要求）";
    const techStack = parsed.techStack != null ? String(parsed.techStack).trim() || null : null;

    const jd = await prisma.jobDescription.create({
      data: { title, company, requirements, techStack },
    });

    revalidatePath("/jd");
    return {
      id: jd.id,
      jd: {
        id: jd.id,
        title: jd.title,
        company: jd.company,
        requirements: jd.requirements,
        techStack: jd.techStack,
        createdAt: jd.createdAt,
      },
    };
  } catch (err) {
    console.error("parseJDImage error:", err);
    return { error: err instanceof Error ? err.message : "JD 解析失败" };
  }
}

export async function getJobDescriptions(): Promise<JobDescriptionRecord[]> {
  const list = await prisma.jobDescription.findMany({ orderBy: { createdAt: "desc" } });
  return list.map((j) => ({
    id: j.id,
    title: j.title,
    company: j.company,
    requirements: j.requirements,
    techStack: j.techStack,
    createdAt: j.createdAt,
  }));
}

export async function getJobDescriptionById(id: string): Promise<JobDescriptionRecord | null> {
  const j = await prisma.jobDescription.findUnique({ where: { id } });
  if (!j) return null;
  return {
    id: j.id,
    title: j.title,
    company: j.company,
    requirements: j.requirements,
    techStack: j.techStack,
    createdAt: j.createdAt,
  };
}

export async function generateQuestionsFromResume(params: {
  configId: string;
  resumeContent: string;
}): Promise<{ questions?: AIGeneratedQuestion[]; error?: string }> {
  const { configId, resumeContent } = params;
  const aiResult = await createOpenAIClientFromConfigId(configId);
  if ("error" in aiResult) return { error: aiResult.error };
  const { client, modelId } = aiResult;
  if (!resumeContent?.trim()) return { error: "请先在设置中保存简历" };

  try {
    const { system, user } = renderPrompt("resume-questions", { resumeContent });

    const completion = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: system! },
        { role: "user", content: user! },
      ],
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return { error: "AI 未返回有效内容" };

    const { questions, parseError, rawPreview } = parseAIResponse(content);
    if (!questions.length) {
      console.error("AI 原始返回:", content);
      const preview = rawPreview || content?.slice(0, 300) || "";
      return {
        error: `无法解析 AI 返回的题目${parseError ? ` (${parseError})` : ""}。原始返回预览：${preview}`,
      };
    }

    return { questions };
  } catch (err) {
    console.error("AI generate error:", err);
    const msg = err instanceof Error ? err.message : "AI 调用失败";
    return { error: msg };
  }
}

export type Question = {
  id: string;
  title: string;
  content: string;
  category: string;
  difficulty: number;
  answer: string | null;
  source: string;
  interviewCount: number;
  isUserAnswered: boolean;
  createdAt: Date;
};

export const getQuestionById = cache(async (id: string): Promise<Question | null> => {
  const q = await prisma.question.findUnique({ where: { id } });
  if (!q) return null;
  return {
    ...q,
    difficulty: q.difficulty,
    answer: q.answer,
    source: q.source,
  };
});

export async function getQuestions(): Promise<Question[]> {
  const questions = await prisma.question.findMany({
    orderBy: { createdAt: "desc" },
  });
  return questions.map((q) => ({
    ...q,
    difficulty: q.difficulty,
    answer: q.answer,
    source: q.source,
  }));
}

export async function getQuestionCount(): Promise<number> {
  return prisma.question.count();
}

export type DashboardStats = {
  totalQuestions: number;
  preparedCount: number;
  totalInterviews: number;
  progressPercentage: number;
};

export async function getDashboardStats(): Promise<DashboardStats> {
  const [totalQuestions, preparedResult, interviewSum] = await Promise.all([
    prisma.question.count(),
    prisma.question.count({ where: { isUserAnswered: true } }),
    prisma.question.aggregate({ _sum: { interviewCount: true } }),
  ]);

  const preparedCount = preparedResult;
  const totalInterviews = interviewSum._sum.interviewCount ?? 0;
  const progressPercentage =
    totalQuestions > 0 ? Math.round((preparedCount / totalQuestions) * 100) : 0;

  return {
    totalQuestions,
    preparedCount,
    totalInterviews,
    progressPercentage,
  };
}

export async function addQuestion(formData: FormData) {
  const title = (formData.get("title") as string)?.trim() || "未命名题目";
  const content = formData.get("content") as string;
  const category = formData.get("category") as string;
  const answer = (formData.get("answer") as string) || null;
  const difficulty = parseInt((formData.get("difficulty") as string) || "1", 10) || 1;

  if (!content?.trim() || !category?.trim()) {
    return { error: "请填写题目标题、内容和分类" };
  }

  await prisma.question.create({
    data: {
      title,
      content: content.trim(),
      category: category.trim(),
      answer: answer?.trim() || null,
      difficulty: Math.min(5, Math.max(1, difficulty)),
      source: "手动录入",
    },
  });

  revalidatePath("/questions");
  return { success: true };
}

export async function updateQuestion(params: {
  id: string;
  title: string;
  content: string;
  category: string;
}): Promise<{ success?: boolean; error?: string }> {
  const { id, title, content, category } = params;
  if (!id?.trim()) return { error: "题目 ID 无效" };
  if (!title?.trim() || !content?.trim() || !category?.trim()) return { error: "请填写题目标题、内容和分类" };

  try {
    await prisma.question.update({
      where: { id },
      data: {
        title: title.trim(),
        content: content.trim(),
        category: category.trim(),
        isUserAnswered: true,
      },
    });
    revalidatePath("/questions");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "更新失败" };
  }
}

export async function deleteQuestion(id: string): Promise<{ success?: boolean; error?: string }> {
  if (!id?.trim()) return { error: "题目 ID 无效" };

  try {
    await prisma.question.delete({ where: { id } });
    revalidatePath("/questions");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "删除失败" };
  }
}

export async function bulkUpdateCategory(
  ids: string[],
  newCategory: string
): Promise<{ success?: boolean; error?: string }> {
  if (!ids?.length) return { error: "请选择要修改的题目" };
  if (!newCategory?.trim()) return { error: "请输入新分类" };

  try {
    await prisma.question.updateMany({
      where: { id: { in: ids } },
      data: { category: newCategory.trim() },
    });
    revalidatePath("/questions");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "批量更新失败" };
  }
}

export async function bulkDeleteQuestions(
  ids: string[]
): Promise<{ success?: boolean; error?: string }> {
  if (!ids?.length) return { error: "请选择要删除的题目" };

  try {
    await prisma.question.deleteMany({ where: { id: { in: ids } } });
    revalidatePath("/questions");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "批量删除失败" };
  }
}

export async function addQuestionsFromAI(
  questions: Array<{ title: string; content: string; category: string; difficulty: number; answer: string | null }>
) {
  if (!questions?.length) return { error: "没有可保存的题目" };

  await prisma.question.createMany({
    data: questions.map((q) => ({
      title: (q.title?.trim() || "未命名题目"),
      content: q.content.trim(),
      category: q.category.trim(),
      difficulty: Math.min(5, Math.max(1, q.difficulty)),
      answer: q.answer?.trim() || null,
      source: "AI生成",
    })),
  });

  revalidatePath("/questions");
  return { success: true };
}

// Resume (单例)
export async function getResume(): Promise<string | null> {
  const resume = await prisma.resume.findFirst({ orderBy: { updatedAt: "desc" } });
  return resume?.content ?? null;
}

export type InterviewReport = {
  evaluation_expression: string;
  evaluation_content: string;
  refined_answer: string;
};

export async function generateInterviewReport(params: {
  chatHistory: Array<{ role: string; content: string }>;
  questionId: string;
  questionContent: string;
  configId: string;
}): Promise<{ report?: InterviewReport; error?: string }> {
  const { chatHistory, questionId, questionContent, configId } = params;
  const aiResult = await createOpenAIClientFromConfigId(configId);
  if ("error" in aiResult) return { error: aiResult.error };
  const { client, modelId } = aiResult;
  if (!chatHistory?.length) return { error: "对话记录为空" };

  const chatText = chatHistory
    .map((m) => `【${m.role === "user" ? "候选人" : "面试官"}】\n${m.content}`)
    .join("\n\n");

  try {
    const { system, user } = renderPrompt("interview-report", {
      questionContent,
      chatText,
    });

    const completion = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: system! },
        { role: "user", content: user! },
      ],
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return { error: "AI 未返回有效内容" };

    let jsonStr = content.trim();
    const codeBlock = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlock) jsonStr = codeBlock[1].trim();
    if (!jsonStr.startsWith("{")) {
      const m = content.match(/\{[\s\S]*\}/);
      if (m) jsonStr = m[0];
    }
    jsonStr = tryFixJson(jsonStr);

    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    const report: InterviewReport = {
      evaluation_expression: String(parsed.evaluation_expression ?? ""),
      evaluation_content: String(parsed.evaluation_content ?? ""),
      refined_answer: String(parsed.refined_answer ?? ""),
    };

    await prisma.question.update({
      where: { id: questionId },
      data: { interviewCount: { increment: 1 } },
    });
    revalidatePath("/questions");
    revalidatePath(`/questions/${questionId}`);
    revalidatePath(`/interview/${questionId}`);

    return { report };
  } catch (err) {
    console.error("generateInterviewReport error:", err);
    return { error: err instanceof Error ? err.message : "生成报告失败" };
  }
}

export async function updateQuestionAnswer(
  id: string,
  answer: string
): Promise<{ success?: boolean; error?: string }> {
  if (!id?.trim()) return { error: "题目 ID 无效" };

  try {
    await prisma.question.update({
      where: { id },
      data: {
        answer: answer.trim() || null,
        isUserAnswered: true,
      },
    });
    revalidatePath("/questions");
    revalidatePath(`/interview/${id}`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "保存失败" };
  }
}

export async function updateQuestionContentAndAnswer(params: {
  id: string;
  title: string;
  content: string;
  answer: string | null;
  category: string;
}): Promise<{ success?: boolean; error?: string }> {
  const { id, title, content, answer, category } = params;
  if (!id?.trim()) return { error: "题目 ID 无效" };
  if (!title?.trim()) return { error: "请填写题目标题" };
  if (!content?.trim()) return { error: "请填写题目内容" };
  if (!category?.trim()) return { error: "请填写分类" };

  try {
    await prisma.question.update({
      where: { id },
      data: {
        title: title.trim(),
        content: content.trim(),
        answer: answer?.trim() || null,
        category: category.trim(),
        isUserAnswered: true,
      },
    });
    revalidatePath("/questions");
    revalidatePath(`/questions/${id}`);
    revalidatePath(`/interview/${id}`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "保存失败" };
  }
}

/** 语音转写后处理：加标点 / AI 润色 */
export async function formatVoiceTranscript(params: {
  rawText: string;
  enableBeautify: boolean;
  configId: string;
}): Promise<{ text?: string; error?: string }> {
  const { rawText, enableBeautify, configId } = params;
  if (!rawText?.trim()) return { error: "文本为空" };
  const aiResult = await createOpenAIClientFromConfigId(configId);
  if ("error" in aiResult) return { error: aiResult.error };
  const { client, modelId } = aiResult;

  const { system, user } = renderPrompt("voice-transcript", {
    rawText: rawText.trim(),
    mode: enableBeautify ? "beautify" : "punctuation",
  });

  try {
    const completion = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: system! },
        { role: "user", content: user! },
      ],
    });

    let responseText = completion.choices[0]?.message?.content?.trim();
    if (!responseText) return { error: "AI 未返回有效内容" };
    // 剔除 <think> 到 </think> 之间的所有内容（包含跨行）
    let cleanText = responseText.replace(/<think>[\s\S]*?<\/think>/g, "");
    // 剔除可能残留的孤立标签和首尾空格
    cleanText = cleanText.replace(/<think>/g, "").replace(/<\/think>/g, "").trim();
    if (!cleanText) return { error: "AI 未返回有效内容" };
    return { text: cleanText };
  } catch (err) {
    console.error("formatVoiceTranscript error:", err);
    return { error: err instanceof Error ? err.message : "AI 处理失败" };
  }
}

export async function saveResume(content: string, structuredData?: string) {
  const existing = await prisma.resume.findFirst({ orderBy: { updatedAt: "desc" } });
  const data: { content: string; structuredData?: string | null } = { content };
  if (structuredData !== undefined) {
    data.structuredData = structuredData;
  }
  if (existing) {
    await prisma.resume.update({ where: { id: existing.id }, data });
  } else {
    await prisma.resume.create({ data });
  }
  revalidatePath("/profile");
  return { success: true };
}

export async function getResumeWithStructuredData(): Promise<{
  content: string | null;
  structuredData: string | null;
}> {
  const resume = await prisma.resume.findFirst({ orderBy: { updatedAt: "desc" } });
  return {
    content: resume?.content ?? null,
    structuredData: resume?.structuredData ?? null,
  };
}

export async function parseResumeText(params: {
  resumeText: string;
  configId: string;
}): Promise<{ structuredData?: Record<string, unknown>; error?: string }> {
  const { resumeText, configId } = params;
  if (!resumeText?.trim()) return { error: "简历文本为空" };

  const result = await createOpenAIClientFromConfigId(configId);
  if ("error" in result) return { error: result.error };
  const { client, modelId } = result;

  try {
    const { system } = renderPrompt("resume-parse", {});
    const { buildTextUserMessage } = await import("@/prompts/resume-parse/v1");
    const userMessage = buildTextUserMessage(resumeText);

    const completion = await client.chat.completions.create({
      model: modelId,
      messages: [
        { role: "system", content: system! },
        userMessage,
      ],
      max_tokens: 4096,
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return { error: "AI 未返回有效内容" };

    let jsonStr = content.trim();
    const codeBlock = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (codeBlock) jsonStr = codeBlock[1].trim();
    if (!jsonStr.startsWith("{")) {
      const m = content.match(/\{[\s\S]*\}/);
      if (m) jsonStr = m[0];
    }
    jsonStr = tryFixJson(jsonStr);

    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;

    // 保存结构化数据到 Resume 记录
    const existing = await prisma.resume.findFirst({ orderBy: { updatedAt: "desc" } });
    if (existing) {
      await prisma.resume.update({
        where: { id: existing.id },
        data: { structuredData: JSON.stringify(parsed) },
      });
    }

    revalidatePath("/profile");
    return { structuredData: parsed };
  } catch (err) {
    console.error("parseResumeText error:", err);
    return { error: err instanceof Error ? err.message : "简历解析失败" };
  }
}
