"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import OpenAI from "openai";

/** 客户端安全的配置类型（不含 apiKey） */
export type AIModelConfigSafe = {
  id: string;
  alias: string;
  baseURL: string;
  modelId: string;
  isDefault: boolean;
  apiKeySet: boolean;
  createdAt: Date;
};

/** 获取配置列表（不含 apiKey） */
export async function getAIModelConfigList(): Promise<AIModelConfigSafe[]> {
  const list = await prisma.aIModelConfig.findMany({
    orderBy: { createdAt: "asc" },
  });
  return list.map((c) => ({
    id: c.id,
    alias: c.alias,
    baseURL: c.baseURL,
    modelId: c.modelId,
    isDefault: c.isDefault,
    apiKeySet: !!c.apiKey,
    createdAt: c.createdAt,
  }));
}

/** 获取默认配置 ID */
export async function getDefaultAIModelConfigId(): Promise<string | null> {
  const def = await prisma.aIModelConfig.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
  if (def) return def.id;
  const first = await prisma.aIModelConfig.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return first?.id ?? null;
}

/** 内部函数：从 DB 读取完整配置（含 apiKey），不导出给客户端直接调用 */
export async function getFullAIModelConfig(id: string) {
  return prisma.aIModelConfig.findUnique({ where: { id } });
}

/** 新增配置 */
export async function createAIModelConfig(data: {
  alias: string;
  baseURL: string;
  apiKey: string;
  modelId: string;
  isDefault?: boolean;
}): Promise<{ id: string }> {
  const count = await prisma.aIModelConfig.count();
  const shouldBeDefault = data.isDefault ?? count === 0;

  if (shouldBeDefault) {
    await prisma.aIModelConfig.updateMany({
      data: { isDefault: false },
    });
  }

  const config = await prisma.aIModelConfig.create({
    data: {
      alias: data.alias.trim(),
      baseURL: data.baseURL.trim(),
      apiKey: data.apiKey.trim(),
      modelId: data.modelId.trim(),
      isDefault: shouldBeDefault,
    },
  });

  revalidatePath("/settings");
  return { id: config.id };
}

/** 更新配置（apiKey 为空则不更新） */
export async function updateAIModelConfig(
  id: string,
  patch: {
    alias?: string;
    baseURL?: string;
    apiKey?: string;
    modelId?: string;
  }
): Promise<{ success: boolean }> {
  const updateData: Record<string, string> = {};
  if (patch.alias?.trim()) updateData.alias = patch.alias.trim();
  if (patch.baseURL?.trim()) updateData.baseURL = patch.baseURL.trim();
  if (patch.apiKey?.trim()) updateData.apiKey = patch.apiKey.trim();
  if (patch.modelId?.trim()) updateData.modelId = patch.modelId.trim();

  await prisma.aIModelConfig.update({
    where: { id },
    data: updateData,
  });

  revalidatePath("/settings");
  return { success: true };
}

/** 删除配置 */
export async function deleteAIModelConfig(id: string): Promise<{ success: boolean }> {
  const config = await prisma.aIModelConfig.findUnique({ where: { id } });
  await prisma.aIModelConfig.delete({ where: { id } });

  // 如果删除的是默认配置，设第一条为默认
  if (config?.isDefault) {
    const first = await prisma.aIModelConfig.findFirst({ orderBy: { createdAt: "asc" } });
    if (first) {
      await prisma.aIModelConfig.update({
        where: { id: first.id },
        data: { isDefault: true },
      });
    }
  }

  revalidatePath("/settings");
  return { success: true };
}

/** 设为默认 */
export async function setDefaultAIModelConfigAction(id: string): Promise<{ success: boolean }> {
  await prisma.aIModelConfig.updateMany({ data: { isDefault: false } });
  await prisma.aIModelConfig.update({
    where: { id },
    data: { isDefault: true },
  });
  revalidatePath("/settings");
  return { success: true };
}

/** 测试连接 */
export async function testAIModelConnection(id: string): Promise<{ success?: boolean; message?: string; error?: string }> {
  const config = await prisma.aIModelConfig.findUnique({ where: { id } });
  if (!config) return { error: "配置不存在" };
  if (!config.apiKey?.trim()) return { error: "API Key 未设置" };

  try {
    const client = new OpenAI({
      apiKey: config.apiKey.trim(),
      baseURL: config.baseURL?.trim() || undefined,
    });

    const completion = await client.chat.completions.create({
      model: config.modelId?.trim() || "MiniMax-M2.1-lightning",
      messages: [{ role: "user", content: "你好，请用一句话介绍你自己。" }],
    });

    const reply = completion.choices[0]?.message?.content;
    if (reply) {
      return { success: true, message: reply.trim() };
    }
    return { success: true, message: "连接成功（无回复内容）" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "连接失败";
    return { error: msg };
  }
}

/** 批量导入配置（用于从 localStorage 迁移） */
export async function migrateAIModelConfigs(
  configs: Array<{
    alias: string;
    baseURL: string;
    apiKey: string;
    modelId: string;
    isDefault?: boolean;
  }>
): Promise<{ count: number }> {
  // 如果 DB 已有配置，跳过迁移
  const existing = await prisma.aIModelConfig.count();
  if (existing > 0) return { count: 0 };
  if (!configs.length) return { count: 0 };

  for (let i = 0; i < configs.length; i++) {
    const c = configs[i];
    await prisma.aIModelConfig.create({
      data: {
        alias: c.alias.trim(),
        baseURL: c.baseURL.trim(),
        apiKey: c.apiKey.trim(),
        modelId: c.modelId.trim(),
        isDefault: c.isDefault ?? i === 0,
      },
    });
  }

  revalidatePath("/settings");
  return { count: configs.length };
}
