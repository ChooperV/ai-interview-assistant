"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Toast } from "@/components/ui/toast";
import { FileUp, Loader2, Sparkles } from "lucide-react";
import { saveResume, parseResumeText, type JobDescriptionRecord } from "@/app/actions";
import { AIModelSelector } from "@/components/ai-model-selector";
import { getDefaultAIModelConfigId } from "@/app/ai-config-actions";
import { JDClient } from "@/app/jd/jd-client";

type Props = {
  initialResume: string;
  initialStructuredData: string | null;
  initialJDList: JobDescriptionRecord[];
};

export function ProfileClient({ initialResume, initialStructuredData, initialJDList }: Props) {
  const [resumeText, setResumeText] = useState(initialResume);
  const [structuredData, setStructuredData] = useState<Record<string, unknown> | null>(
    initialStructuredData ? JSON.parse(initialStructuredData) : null
  );
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant?: "default" | "destructive" } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    getDefaultAIModelConfigId().then((id) => {
      if (id) setSelectedConfigId(id);
    });
  }, []);

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/parse-resume", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "PDF 解析失败");
      const text = data.text ?? "";
      setResumeText(text);
      await saveResume(text);
      setToast({ message: "PDF 文本提取成功" });
      router.refresh();
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : "PDF 解析失败", variant: "destructive" });
    } finally {
      setPdfLoading(false);
      e.target.value = "";
    }
  }

  async function handleAIParse() {
    if (!resumeText?.trim()) {
      setToast({ message: "请先上传或粘贴简历内容", variant: "destructive" });
      return;
    }
    if (!selectedConfigId) {
      setToast({ message: "请先选择 AI 模型", variant: "destructive" });
      return;
    }
    setParsing(true);
    const result = await parseResumeText({ resumeText, configId: selectedConfigId });
    setParsing(false);
    if (result.error) {
      setToast({ message: result.error, variant: "destructive" });
      return;
    }
    if (result.structuredData) {
      setStructuredData(result.structuredData);
      setToast({ message: "简历解析成功" });
      router.refresh();
    }
  }

  async function handleSave() {
    setSaving(true);
    await saveResume(resumeText);
    setSaving(false);
    setToast({ message: "简历已保存" });
    router.refresh();
  }

  return (
    <>
      <Tabs defaultValue="resume" className="w-full max-w-2xl">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="resume">我的简历</TabsTrigger>
          <TabsTrigger value="jd">招聘要求 (JD)</TabsTrigger>
        </TabsList>

        <TabsContent value="resume" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>简历管理</CardTitle>
              <CardDescription>
                上传 PDF 简历提取文本，然后使用 AI 解析为结构化数据
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* PDF 上传 */}
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf"
                  onChange={handlePdfUpload}
                  className="sr-only"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={pdfLoading}
                >
                  {pdfLoading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      提取中...
                    </>
                  ) : (
                    <>
                      <FileUp className="size-4" />
                      上传 PDF 简历
                    </>
                  )}
                </Button>
              </div>

              {/* 简历文本 */}
              <div className="space-y-2">
                <Label>简历文本</Label>
                <Textarea
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  rows={12}
                  className="font-mono text-sm"
                  placeholder="上传 PDF 或在此粘贴简历内容..."
                />
              </div>
              <Button onClick={handleSave} disabled={saving} variant="outline" size="sm">
                {saving ? "保存中..." : "保存文本"}
              </Button>

              {/* AI 解析 */}
              <div className="border-t pt-4 space-y-3">
                <Label className="text-sm font-medium">AI 解析简历</Label>
                <div className="flex items-center gap-2 flex-wrap">
                  <AIModelSelector
                    value={selectedConfigId}
                    onChange={setSelectedConfigId}
                    placeholder="选择解析模型"
                    id="resume-parse-model"
                  />
                  <Button onClick={handleAIParse} disabled={parsing || !resumeText?.trim()}>
                    {parsing ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        解析中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" />
                        AI 解析
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* 解析结果 */}
              {structuredData && (
                <div className="border-t pt-4 space-y-2">
                  <Label className="text-sm font-medium">解析结果</Label>
                  <pre className="max-h-64 overflow-auto rounded border bg-muted/30 p-3 text-xs leading-relaxed whitespace-pre-wrap break-words">
                    {JSON.stringify(structuredData, null, 2)}
                  </pre>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="jd" className="mt-6">
          <JDClient initialList={initialJDList} />
        </TabsContent>
      </Tabs>

      {toast && (
        <Toast
          message={toast.message}
          variant={toast.variant}
          onClose={() => setToast(null)}
        />
      )}
    </>
  );
}
