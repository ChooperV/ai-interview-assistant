"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Toast } from "@/components/ui/toast";
import {
  FileUp,
  Loader2,
  Sparkles,
  User,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  GraduationCap,
  FolderOpen,
  Wrench,
} from "lucide-react";
import { saveResume, parseResumeText, type JobDescriptionRecord } from "@/app/actions";
import { AIModelSelector } from "@/components/ai-model-selector";
import { getDefaultAIModelConfigId } from "@/app/ai-config-actions";
import { JDClient } from "@/app/jd/jd-client";
import type { ResumeParseResult } from "@/prompts/resume-parse/v1";

type Props = {
  initialResume: string;
  initialStructuredData: string | null;
  initialJDList: JobDescriptionRecord[];
};

export function ProfileClient({ initialResume, initialStructuredData, initialJDList }: Props) {
  const [resumeText, setResumeText] = useState(initialResume);
  const [structuredData, setStructuredData] = useState<ResumeParseResult | null>(
    initialStructuredData ? JSON.parse(initialStructuredData) : null
  );
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "uploading" | "parsing">("idle");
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

    if (!selectedConfigId) {
      setToast({ message: "请先选择 AI 模型", variant: "destructive" });
      e.target.value = "";
      return;
    }

    // Step 1: Extract text from PDF
    setStep("uploading");
    let text = "";
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/parse-resume", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "PDF 解析失败");
      text = data.text ?? "";
      setResumeText(text);
      await saveResume(text);
    } catch (err) {
      setToast({ message: err instanceof Error ? err.message : "PDF 解析失败", variant: "destructive" });
      setStep("idle");
      e.target.value = "";
      return;
    }

    // Step 2: Auto AI parse
    setStep("parsing");
    const result = await parseResumeText({ resumeText: text, configId: selectedConfigId });
    setStep("idle");
    e.target.value = "";

    if (result.error) {
      setToast({ message: result.error, variant: "destructive" });
      return;
    }
    if (result.structuredData) {
      setStructuredData(result.structuredData as unknown as ResumeParseResult);
      setToast({ message: "简历解析完成" });
      router.refresh();
    }
  }

  const isProcessing = step !== "idle";
  const stepLabel = step === "uploading" ? "提取 PDF 文本中..." : step === "parsing" ? "AI 解析简历中..." : "";

  return (
    <>
      <Tabs defaultValue="resume" className="w-full max-w-2xl">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="resume">我的简历</TabsTrigger>
          <TabsTrigger value="jd">招聘要求 (JD)</TabsTrigger>
        </TabsList>

        <TabsContent value="resume" className="mt-6 space-y-6">
          {/* Upload area */}
          <Card>
            <CardHeader>
              <CardTitle>简历管理</CardTitle>
              <CardDescription>
                选择 AI 模型后上传 PDF 简历，将自动提取文本并解析为结构化数据
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <AIModelSelector
                  value={selectedConfigId}
                  onChange={setSelectedConfigId}
                  placeholder="选择解析模型"
                  id="resume-parse-model"
                />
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
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {stepLabel}
                    </>
                  ) : (
                    <>
                      <FileUp className="size-4" />
                      {structuredData ? "重新上传简历" : "上传 PDF 简历"}
                    </>
                  )}
                </Button>
              </div>
              {isProcessing && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Sparkles className="size-4" />
                  {stepLabel}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Structured data display */}
          {structuredData && (
            <ResumeDisplay data={structuredData} />
          )}

          {/* Raw text (collapsed) */}
          {resumeText && !structuredData && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">简历原文</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="max-h-64 overflow-auto rounded border bg-muted/30 p-3 text-xs leading-relaxed whitespace-pre-wrap break-words">
                  {resumeText}
                </pre>
              </CardContent>
            </Card>
          )}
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

// ============================================================
// Structured Resume Display Component
// ============================================================

function ResumeDisplay({ data }: { data: ResumeParseResult }) {
  return (
    <div className="space-y-4">
      {/* Basic Info */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start gap-3">
            <User className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-semibold">{data.name}</h3>
              {data.summary && (
                <p className="mt-1 text-sm text-muted-foreground">{data.summary}</p>
              )}
              {data.contactInfo && (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  {data.contactInfo.phone && (
                    <span className="flex items-center gap-1">
                      <Phone className="size-3.5" />
                      {data.contactInfo.phone}
                    </span>
                  )}
                  {data.contactInfo.email && (
                    <span className="flex items-center gap-1">
                      <Mail className="size-3.5" />
                      {data.contactInfo.email}
                    </span>
                  )}
                  {data.contactInfo.location && (
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5" />
                      {data.contactInfo.location}
                    </span>
                  )}
                  {/* Render other contact fields like github, linkedin */}
                  {Object.entries(data.contactInfo)
                    .filter(([k]) => !["phone", "email", "location"].includes(k))
                    .map(([k, v]) => v ? (
                      <span key={k} className="text-xs">{k}: {v}</span>
                    ) : null)}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Work Experience */}
      {data.workExperience?.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Briefcase className="size-4 text-muted-foreground" />
              工作经历
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.workExperience.map((exp, i) => (
              <div key={i} className={i > 0 ? "border-t pt-4" : ""}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{exp.title}</p>
                    <p className="text-sm text-muted-foreground">{exp.company}</p>
                  </div>
                  <p className="shrink-0 text-xs text-muted-foreground">{exp.duration}</p>
                </div>
                {exp.highlights?.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {exp.highlights.map((h, j) => (
                      <li key={j} className="flex gap-2 text-sm text-muted-foreground">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Project Experience */}
      {data.projectExperience && data.projectExperience.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <FolderOpen className="size-4 text-muted-foreground" />
              项目经历
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.projectExperience.map((proj, i) => (
              <div key={i} className={i > 0 ? "border-t pt-4" : ""}>
                <p className="font-medium">{proj.name}</p>
                <p className="text-sm text-muted-foreground">{proj.role}</p>
                {proj.description && (
                  <p className="mt-1 text-sm text-muted-foreground">{proj.description}</p>
                )}
                {proj.highlights?.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {proj.highlights.map((h, j) => (
                      <li key={j} className="flex gap-2 text-sm text-muted-foreground">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Education */}
      {data.education?.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <GraduationCap className="size-4 text-muted-foreground" />
              教育背景
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.education.map((edu, i) => (
              <div key={i} className={`flex items-start justify-between gap-2 ${i > 0 ? "border-t pt-3" : ""}`}>
                <div>
                  <p className="font-medium">{edu.school}</p>
                  <p className="text-sm text-muted-foreground">
                    {edu.degree} · {edu.major}
                  </p>
                </div>
                <p className="shrink-0 text-xs text-muted-foreground">{edu.duration}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Skills */}
      {data.skills && data.skills.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Wrench className="size-4 text-muted-foreground" />
              技能
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {data.skills.map((skill, i) => (
                <span
                  key={i}
                  className="rounded-full border bg-muted/50 px-3 py-1 text-sm"
                >
                  {skill}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
