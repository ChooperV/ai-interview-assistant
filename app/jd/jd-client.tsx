"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Toast } from "@/components/ui/toast";
import { Loader2, ImageUp, FileText } from "lucide-react";
import { parseJDImage, type JobDescriptionRecord } from "@/app/actions";
import { AIModelSelector } from "@/components/ai-model-selector";
import { getDefaultAIModelConfigId } from "@/app/ai-config-actions";

type Props = { initialList: JobDescriptionRecord[] };

/**
 * 将图片压缩到指定最大宽度，返回 data URL
 */
function resizeImage(dataUrl: string, maxWidth: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxWidth) {
        resolve(dataUrl);
        return;
      }
      const scale = maxWidth / img.width;
      const canvas = document.createElement("canvas");
      canvas.width = maxWidth;
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function JDClient({ initialList }: Props) {
  const router = useRouter();
  const [list, setList] = useState<JobDescriptionRecord[]>(initialList);
  const [parsing, setParsing] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant?: "default" | "destructive" } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getDefaultAIModelConfigId().then((id) => {
      if (id) setSelectedConfigId(id);
    });
  }, []);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      setToast({ message: "请上传图片文件（如 JPEG、PNG）", variant: "destructive" });
      return;
    }
    if (!selectedConfigId) {
      setToast({ message: "请先在「AI 模型设置」中添加 AI 模型", variant: "destructive" });
      return;
    }

    setParsing(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      // 压缩到 1536px 宽度以内，降低传输体积和 token 消耗
      const resized = await resizeImage(dataUrl, 1536);

      const result = await parseJDImage({
        base64Image: resized,
        configId: selectedConfigId,
      });

      if (result.error) {
        setToast({ message: `解析失败：${result.error}`, variant: "destructive" });
        return;
      }
      if (result.jd) {
        setList((prev) => [result.jd!, ...prev]);
        setToast({ message: "JD 解析成功，已加入列表" });
        router.refresh();
      }
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : "JD 解析失败，请重试",
        variant: "destructive",
      });
    } finally {
      setParsing(false);
    }
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function onFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">上传 JD 截图</CardTitle>
          <p className="text-sm text-muted-foreground">
            拖拽或点击上传招聘要求截图，AI 将解析为结构化文本并保存。
          </p>
          <div className="pt-2">
            <AIModelSelector
              value={selectedConfigId}
              onChange={setSelectedConfigId}
              placeholder="选择解析模型"
              id="jd-parse-model"
            />
          </div>
        </CardHeader>
        <CardContent>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="上传 JD 图片"
            onChange={onFileInputChange}
          />
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => !parsing && fileInputRef.current?.click()}
            className={`flex min-h-[140px] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed transition-colors ${
              dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-muted-foreground/50 hover:bg-muted/50"
            } ${parsing ? "pointer-events-none opacity-80" : ""}`}
          >
            {parsing ? (
              <>
                <Loader2 className="size-10 animate-spin text-muted-foreground" />
                <span className="text-sm text-muted-foreground">AI 正在解析 JD...</span>
              </>
            ) : (
              <>
                <ImageUp className="size-10 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">拖拽图片到此处，或点击选择</span>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">已保存的 JD</CardTitle>
          <p className="text-sm text-muted-foreground">在题目详情页可选择「要投递的 JD」后开始模拟面试</p>
        </CardHeader>
        <CardContent>
          {list.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">暂无 JD，请先上传截图解析</p>
          ) : (
            <ul className="space-y-3">
              {list.map((jd) => (
                <li key={jd.id}>
                  <Card className="overflow-hidden">
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <FileText className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{jd.title}</p>
                          {jd.company && (
                            <p className="mt-0.5 text-sm text-muted-foreground">{jd.company}</p>
                          )}
                          <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                            {jd.requirements}
                          </p>
                          {jd.techStack && (
                            <p className="mt-1 text-xs text-muted-foreground">技能栈：{jd.techStack}</p>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {toast && (
        <Toast
          message={toast.message}
          variant={toast.variant}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(file);
  });
}
