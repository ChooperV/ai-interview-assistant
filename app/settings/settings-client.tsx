"use client";

import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getAIModelConfigList,
  createAIModelConfig,
  updateAIModelConfig,
  deleteAIModelConfig,
  setDefaultAIModelConfigAction,
  testAIModelConnection,
  migrateAIModelConfigs,
  type AIModelConfigSafe,
} from "@/app/ai-config-actions";

export function SettingsClient() {
  const [configs, setConfigs] = useState<AIModelConfigSafe[]>([]);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testConfigId, setTestConfigId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ alias: "", baseURL: "", apiKey: "", modelId: "" });

  async function loadConfigs() {
    const list = await getAIModelConfigList();

    // 一次性迁移：如果数据库为空，尝试从 localStorage 迁移
    if (list.length === 0 && typeof window !== "undefined") {
      const raw = localStorage.getItem("ai_model_configs");
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Array<{
            alias: string;
            baseURL: string;
            apiKey: string;
            modelId: string;
            isDefault?: boolean;
          }>;
          if (Array.isArray(parsed) && parsed.length > 0) {
            await migrateAIModelConfigs(parsed);
            localStorage.removeItem("ai_model_configs");
            localStorage.removeItem("minimax_api_key");
            localStorage.removeItem("minimax_base_url");
            localStorage.removeItem("minimax_model_name");
            const migrated = await getAIModelConfigList();
            setConfigs(migrated);
            if (migrated.length > 0) {
              const def = migrated.find((c) => c.isDefault) ?? migrated[0];
              setTestConfigId(def.id);
            }
            return;
          }
        } catch { /* ignore */ }
      }
    }

    setConfigs(list);
    if (list.length > 0 && !testConfigId) {
      const def = list.find((c) => c.isDefault) ?? list[0];
      setTestConfigId(def.id);
    }
  }

  useEffect(() => {
    loadConfigs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleTestConnection() {
    if (!testConfigId) {
      setTestResult("请先添加并选择一条配置");
      return;
    }
    setTestResult(null);
    setTesting(true);
    const result = await testAIModelConnection(testConfigId);
    setTesting(false);
    if (result.error) {
      setTestResult(`❌ ${result.error}`);
    } else {
      setTestResult(`✅ 连接成功！AI 回复: ${result.message}`);
    }
  }

  async function handleAddConfig() {
    if (!form.alias.trim() || !form.apiKey.trim()) return;
    await createAIModelConfig({
      alias: form.alias.trim(),
      baseURL: form.baseURL.trim() || "https://api.minimax.io/v1",
      apiKey: form.apiKey.trim(),
      modelId: form.modelId.trim() || "MiniMax-M2.1-lightning",
    });
    setForm({ alias: "", baseURL: "", apiKey: "", modelId: "" });
    await loadConfigs();
  }

  function startEdit(c: AIModelConfigSafe) {
    setEditingId(c.id);
    setForm({ alias: c.alias, baseURL: c.baseURL, apiKey: "", modelId: c.modelId });
  }

  async function saveEdit() {
    if (!editingId) return;
    await updateAIModelConfig(editingId, {
      alias: form.alias.trim() || undefined,
      baseURL: form.baseURL.trim() || undefined,
      apiKey: form.apiKey.trim() || undefined,
      modelId: form.modelId.trim() || undefined,
    });
    setEditingId(null);
    setForm({ alias: "", baseURL: "", apiKey: "", modelId: "" });
    await loadConfigs();
  }

  async function handleDelete(id: string) {
    await deleteAIModelConfig(id);
    if (testConfigId === id) setTestConfigId(null);
    await loadConfigs();
  }

  async function handleSetDefault(id: string) {
    await setDefaultAIModelConfigAction(id);
    await loadConfigs();
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle>模型配置中心</CardTitle>
        <CardDescription>
          添加、编辑多个 AI 模型（支持 MiniMax、Poe 等兼容 OpenAI 接口的平台）。配置保存在本地数据库，API Key 不会发送到浏览器。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 新增/编辑 */}
        <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
          <Label className="text-sm font-medium">{editingId ? "编辑模型" : "新增模型"}</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              placeholder="别名（如 Poe Claude）"
              value={form.alias}
              onChange={(e) => setForm((f) => ({ ...f, alias: e.target.value }))}
            />
            <Input
              placeholder="Base URL"
              value={form.baseURL}
              onChange={(e) => setForm((f) => ({ ...f, baseURL: e.target.value }))}
            />
            <Input
              type="password"
              placeholder={editingId ? "API Key（留空则不修改）" : "API Key"}
              value={form.apiKey}
              onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
            />
            <Input
              placeholder="Model ID"
              value={form.modelId}
              onChange={(e) => setForm((f) => ({ ...f, modelId: e.target.value }))}
            />
          </div>
          <div className="flex gap-2">
            {editingId ? (
              <>
                <Button size="sm" onClick={saveEdit}>保存修改</Button>
                <Button size="sm" variant="ghost" onClick={() => { setEditingId(null); setForm({ alias: "", baseURL: "", apiKey: "", modelId: "" }); }}>取消</Button>
              </>
            ) : (
              <Button size="sm" onClick={handleAddConfig} disabled={!form.alias.trim() || !form.apiKey.trim()}>
                <Plus className="size-4 mr-1" />
                添加
              </Button>
            )}
          </div>
        </div>

        {/* 列表 */}
        <div className="space-y-2">
          <Label className="text-sm font-medium">已保存的模型</Label>
          {configs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">暂无配置，请在上方添加。</p>
          ) : (
            <ul className="space-y-2">
              {configs.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium">{c.alias}</span>
                    {c.isDefault && (
                      <span className="ml-2 text-xs text-muted-foreground">默认</span>
                    )}
                    <p className="text-xs text-muted-foreground truncate">
                      {c.baseURL} · {c.modelId}
                      {c.apiKeySet ? "" : " · API Key 未设置"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon-xs" title="设为默认" onClick={() => handleSetDefault(c.id)} disabled={c.isDefault}>
                      <Star className={c.isDefault ? "size-4 fill-amber-500 text-amber-500" : "size-4"} />
                    </Button>
                    <Button variant="ghost" size="icon-xs" title="编辑" onClick={() => startEdit(c)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon-xs" title="删除" onClick={() => handleDelete(c.id)} className="text-destructive hover:text-destructive">
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 测试连接 */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <select
            value={testConfigId ?? ""}
            onChange={(e) => setTestConfigId(e.target.value || null)}
            className="h-8 rounded-md border border-input bg-transparent px-3 py-1 text-sm"
          >
            <option value="">选择要测试的模型</option>
            {configs.map((c) => (
              <option key={c.id} value={c.id}>{c.alias}</option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={handleTestConnection} disabled={testing || configs.length === 0}>
            {testing ? "测试中..." : "测试连接"}
          </Button>
        </div>
        {testResult && (
          <p className={`text-sm ${testResult.startsWith("✅") ? "text-green-600" : "text-destructive"}`}>
            {testResult}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
