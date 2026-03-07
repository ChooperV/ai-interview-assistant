import { streamText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { convertToModelMessages } from "ai";
import { renderPrompt } from "@/prompts";
import { getJobDescriptionById } from "@/app/actions";
import { getFullAIModelConfig } from "@/app/ai-config-actions";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { messages, configId, question, resume, difficulty, jdId } = body;

    if (!configId) {
      return Response.json(
        { error: "请先在设置中配置 AI 模型" },
        { status: 400 }
      );
    }

    const config = await getFullAIModelConfig(configId);
    if (!config) {
      return Response.json(
        { error: "AI 配置不存在" },
        { status: 400 }
      );
    }
    if (!config.apiKey?.trim()) {
      return Response.json(
        { error: "请先在设置中配置 API Key" },
        { status: 400 }
      );
    }

    const provider = createOpenAICompatible({
      name: "openai-compatible",
      baseURL: config.baseURL?.trim() || "https://api.minimax.io/v1",
      apiKey: config.apiKey.trim(),
    });

    const modelId = config.modelId?.trim() || "MiniMax-M2.1-lightning";
    const difficultyLevel = difficulty === "high" ? "high" : difficulty === "medium" ? "medium" : "low";

    let jobTitle = "（未指定岗位）";
    let requirements = "（无招聘要求）";
    let company: string | undefined;
    let techStack: string | undefined;

    if (typeof jdId === "string" && jdId.trim()) {
      const jd = await getJobDescriptionById(jdId.trim());
      if (jd) {
        jobTitle = jd.title?.trim() || jobTitle;
        requirements = jd.requirements?.trim() || requirements;
        company = jd.company?.trim() || undefined;
        techStack = jd.techStack?.trim() || undefined;
      }
    }

    const { system: systemPrompt } = renderPrompt("mock-interview", {
      question: question ?? "",
      resume: resume ?? "",
      difficulty: difficultyLevel,
      jobTitle,
      requirements,
      ...(company ? { company } : {}),
      ...(techStack ? { techStack } : {}),
    });

    const result = streamText({
      model: provider(modelId),
      system: systemPrompt,
      messages: await convertToModelMessages(messages ?? []),
    });

    return result.toUIMessageStreamResponse();
  } catch (err) {
    console.error("Chat API error:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "聊天请求失败" },
      { status: 500 }
    );
  }
}
