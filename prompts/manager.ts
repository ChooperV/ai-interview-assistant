/**
 * 模板管理器：注册、加载、渲染、变量校验、日志
 */

import type {
  PromptModule,
  PromptTemplate,
  RenderedPrompt,
} from "./config";
import { ACTIVE_VERSIONS } from "./config";

const registry = new Map<string, PromptTemplate>();

function key(module: PromptModule, version: string): string {
  return `${module}@${version}`;
}

/** 注册模板（由各模块 v1.ts 在加载时调用） */
export function registerTemplate(template: PromptTemplate): void {
  const k = key(template.meta.module, template.meta.version);
  registry.set(k, template);
}

/** 获取已注册的模板 */
export function getTemplate(
  module: PromptModule,
  version?: string
): PromptTemplate | undefined {
  const ver = version ?? ACTIVE_VERSIONS[module];
  return registry.get(key(module, ver));
}

/**
 * 渲染指定模块的 prompt。
 * @param module 功能模块
 * @param vars 变量对象（需包含该模板 requiredVars 中的全部键）
 * @param options 可选 version，不传则使用 ACTIVE_VERSIONS
 * @returns RenderedPrompt
 * @throws 缺少必填变量时抛错
 */
export function renderPrompt(
  module: PromptModule,
  vars: Record<string, unknown>,
  options?: { version?: string }
): RenderedPrompt {
  const version = options?.version ?? ACTIVE_VERSIONS[module];
  const template = getTemplate(module, version);

  if (!template) {
    throw new Error(
      `[prompts] 未找到模板: ${module}${version ? `@${version}` : ""}`
    );
  }

  const missing = template.requiredVars.filter(
    (name) => vars[name] === undefined || vars[name] === null
  );
  if (missing.length > 0) {
    throw new Error(
      `[prompts] 缺少必填变量: ${missing.join(", ")} (模块: ${module}@${version})`
    );
  }

  const result = template.render(vars);

  if (typeof process !== "undefined" && process.env?.NODE_ENV !== "test") {
    const systemLen = result.system?.length ?? 0;
    const userLen = result.user?.length ?? 0;
    console.info(
      `[prompts] render ${module}@${version} system=${systemLen} user=${userLen}`
    );
  }

  return result;
}
