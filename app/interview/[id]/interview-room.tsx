"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { Editor, type EditorApi } from "@/components/Editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toast } from "@/components/ui/toast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Loader2, Mic, Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import type { Question } from "@/app/actions";
import {
  formatVoiceTranscript,
  generateInterviewReport,
  updateQuestionAnswer,
  type InterviewReport,
} from "@/app/actions";
import {
  saveInterviewSession,
  loadInterviewSession,
  clearInterviewSession,
  type StoredMessage,
  type InterviewDifficulty,
} from "@/lib/interview-session";
import { initSpeechVoices, speakText, stopSpeech } from "@/lib/speech";
import { getInterviewSystemPrompt } from "@/lib/interview-prompts";
import { AIModelSelector } from "@/components/ai-model-selector";
import { getDefaultAIModelConfigId } from "@/app/ai-config-actions";

const HEADER_HEIGHT_PX = 56; // py-3 约 56px

type Props = { question: Question; resume: string; jdId?: string | null };

export function InterviewRoom({ question, resume, jdId = null }: Props) {
  const [mounted, setMounted] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const configRef = useRef<{
    configId: string | null;
    difficulty: InterviewDifficulty;
    jdId?: string;
  }>({
    configId: null,
    difficulty: "low",
    jdId: jdId ?? undefined,
  });
  if (typeof jdId !== "undefined") configRef.current.jdId = jdId ?? undefined;

  const hasApiConfig = !!selectedConfigId;

  useEffect(() => {
    configRef.current.configId = selectedConfigId;
  }, [selectedConfigId]);

  const [difficulty, setDifficulty] = useState<InterviewDifficulty>("low");

  const { messages, sendMessage, status, error: chatError, setMessages } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: () => ({
        question: question.content,
        resume,
        difficulty: configRef.current.difficulty,
        jdId: configRef.current.jdId || undefined,
        configId: configRef.current.configId ?? undefined,
      }),
    }),
    onFinish: ({ message, isAbort, isDisconnect, isError }) => {
      if (isAbort || isDisconnect || isError || !voiceOutputRef.current) return;
      if (message.role !== "assistant") return;
      const text = message.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("");
      if (!text.trim()) return;
      setIsSpeaking(true);
      speakText(text, () => setIsSpeaking(false));
    },
  });

  const [input, setInput] = useState("");
  const [inputHtml, setInputHtml] = useState("");
  const [interviewEnded, setInterviewEnded] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [report, setReport] = useState<InterviewReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [refinedAnswer, setRefinedAnswer] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isFormatting, setIsFormatting] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [aiFallbackToast, setAiFallbackToast] = useState<string | null>(null);
  const [isVoiceOutputEnabled, setIsVoiceOutputEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const editorApiRef = useRef<EditorApi | null>(null);
  const voiceOutputRef = useRef(true);
  voiceOutputRef.current = isVoiceOutputEnabled;

  const {
    isListening,
    interimTranscript,
    error: speechError,
    supported: speechSupported,
    startListening,
    stopListening,
    clearError: clearSpeechError,
  } = useSpeechRecognition();

  const handleMicClick = () => {
    if (isListening) {
      stopListening();
      return;
    }
    stopSpeech();
    startListening((transcript) => {
      const raw = transcript.trim();
      if (!raw) return;
      const api = editorApiRef.current;
      if (!api) return;
      api.focus();
      const singleLine = raw.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
      const html = `<p>${singleLine}</p>`;
      api.insertContent(html);
    });
  };

  const handleSmartFormat = async () => {
    const api = editorApiRef.current;
    if (!api || !configRef.current.configId) return;
    const text = api.getText().trim();
    if (!text) return;

    setIsFormatting(true);
    setAiFallbackToast(null);

    const result = await formatVoiceTranscript({
      rawText: text,
      enableBeautify: false,
      configId: configRef.current.configId,
    });

    setIsFormatting(false);
    if (result.text) {
      const singleLine = result.text.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
      const html = `<p>${singleLine}</p>`;
      api.setContent(html);
    } else {
      setAiFallbackToast("AI 处理失败，请重试");
    }
  };

  useEffect(() => {
    setMounted(true);
    getDefaultAIModelConfigId().then((id) => {
      if (id) setSelectedConfigId(id);
    });
  }, []);

  useEffect(() => {
    configRef.current.difficulty = difficulty;
  }, [difficulty]);

  // 恢复未完成的面试
  useEffect(() => {
    if (!mounted || typeof window === "undefined") return;
    const session = loadInterviewSession(question.id);
    if (session?.messages?.length) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setMessages(session.messages as any);
      if (session.difficulty) {
        setDifficulty(session.difficulty);
        configRef.current.difficulty = session.difficulty;
      }
    }
  }, [mounted, question.id, setMessages]);

  // 持久化面试对话（结束面试前）
  useEffect(() => {
    if (!mounted || interviewEnded || messages.length === 0) return;
    const toStore: StoredMessage[] = messages.map((m) => ({
      id: m.id,
      role: m.role,
      parts: m.parts.map((p) => ({ ...p })),
    }));
    saveInterviewSession(question.id, toStore, difficulty);
  }, [mounted, interviewEnded, question.id, messages, difficulty]);

  useEffect(() => {
    const cleanup = initSpeechVoices();
    return () => {
      stopSpeech();
      cleanup();
    };
  }, []);

  /** 合并换行和多余空白为单行，避免非预期换行 */
  const normalizeToSingleLine = (s: string) =>
    s.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = normalizeToSingleLine(input);
    if (!text || status === "streaming") return;
    sendMessage({ text });
    setInput("");
    setInputHtml("");
  };

  const handleEditorSubmit = (ed: EditorApi) => {
    const text = normalizeToSingleLine(ed.getText());
    if (!text || status === "streaming") return;
    sendMessage({ text });
    setInput("");
    setInputHtml("");
  };

  const handleEndInterview = async () => {
    if (interviewEnded) return;
    setInterviewEnded(true);
    clearInterviewSession(question.id);
    setReportLoading(true);
    setReportError(null);

    const chatHistory = messages.map((msg) => {
      const content = msg.parts
        .filter((p): p is { type: "text"; text: string } => p.type === "text")
        .map((p) => p.text)
        .join("");
      return { role: msg.role, content };
    });

    const currentConfigId = configRef.current.configId;
    if (!currentConfigId) {
      setReportError("请先在设置中配置 AI 模型并选择使用的模型");
      setReportLoading(false);
      setInterviewEnded(false);
      return;
    }
    const result = await generateInterviewReport({
      chatHistory,
      questionId: question.id,
      questionContent: question.content,
      configId: currentConfigId,
    });

    setReportLoading(false);
    if (result.error) {
      setReportError(result.error);
      setInterviewEnded(false);
      return;
    }
    if (result.report) {
      setReport(result.report);
      setRefinedAnswer(result.report.refined_answer);
    }
  };

  const stopVoice = () => {
    stopSpeech();
    setIsSpeaking(false);
  };

  const handleSaveAnswer = async () => {
    if (!refinedAnswer.trim()) return;
    const result = await updateQuestionAnswer(question.id, refinedAnswer);
    if (result.error) {
      setReportError(result.error);
      return;
    }
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2000);
  };

  const lastAssistantMsg = messages.filter((m) => m.role === "assistant").pop();
  const lastAssistantMsgId = lastAssistantMsg?.id;
  const lastAssistantText = lastAssistantMsg?.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("") ?? "";

  const handleBubbleVoiceClick = () => {
    if (isSpeaking || (typeof window !== "undefined" && window.speechSynthesis?.speaking)) {
      stopVoice();
    } else if (lastAssistantText.trim()) {
      setIsSpeaking(true);
      speakText(lastAssistantText, () => setIsSpeaking(false));
    }
  };

  const renderMessageList = () => (
    <>
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`flex ${
            msg.role === "user" ? "justify-end" : "justify-start"
          }`}
        >
          <div className="flex items-end gap-1.5">
            {msg.role === "assistant" && msg.id === lastAssistantMsgId && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
                onClick={handleBubbleVoiceClick}
                title={isSpeaking ? "停止播报" : "语音播报"}
                aria-label={isSpeaking ? "停止播报" : "语音播报"}
              >
                {isSpeaking ? (
                  <Square className="size-4 fill-current text-destructive" />
                ) : (
                  <Volume2 className="size-4" />
                )}
              </Button>
            )}
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                msg.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted"
              }`}
            >
              <div className="space-y-1 text-sm break-words">
                {msg.parts.map((part, i) => {
                  if (part.type === "text") {
                    return (
                      <p
                        key={`${msg.id}-${i}`}
                        className="whitespace-pre-wrap break-words"
                      >
                        {part.text}
                      </p>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          </div>
        </div>
      ))}
      {status === "streaming" && (
        <div className="flex justify-start">
          <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-2.5">
            <span className="inline-block h-4 w-2 animate-pulse rounded-full bg-muted-foreground/50" />
          </div>
        </div>
      )}
    </>
  );

  const renderReportCard = () =>
    report && (
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">面试复盘报告</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="review">
            <TabsList>
              <TabsTrigger value="review">点评</TabsTrigger>
              <TabsTrigger value="answer">整理后的答案</TabsTrigger>
            </TabsList>
            <TabsContent value="review" className="mt-4 space-y-4">
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">
                  表达技巧
                </p>
                <p className="whitespace-pre-wrap text-sm">
                  {report.evaluation_expression || "—"}
                </p>
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">
                  内容深度
                </p>
                <p className="whitespace-pre-wrap text-sm">
                  {report.evaluation_content || "—"}
                </p>
              </div>
            </TabsContent>
            <TabsContent value="answer" className="mt-4 space-y-4">
              <Textarea
                value={refinedAnswer}
                onChange={(e) => setRefinedAnswer(e.target.value)}
                placeholder="整理后的答案"
                rows={8}
                className="resize-none"
              />
              <Button
                size="sm"
                onClick={handleSaveAnswer}
                disabled={saveSuccess}
              >
                {saveSuccess ? "保存成功" : "保存为该题参考答案"}
              </Button>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    );

  if (!mounted) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-muted-foreground">加载中...</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-muted/30">
      {/* 固定顶部栏：返回 + 标题 + 结束面试 */}
      <header
        className="fixed left-0 right-0 top-0 z-50 flex items-center justify-between gap-4 border-b bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/60"
        style={{ height: HEADER_HEIGHT_PX }}
      >
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/questions/${question.id}`} className="flex items-center gap-1.5" aria-label="返回题目详情">
              <ArrowLeft className="size-4" />
              返回
            </Link>
          </Button>
          <h1 className="text-lg font-semibold">模拟面试</h1>
          {messages.length > 0 && (
            <Badge variant="secondary" className="text-xs font-normal">
              难度：{difficulty === "low" ? "低" : difficulty === "medium" ? "中" : "高"}
            </Badge>
          )}
          <AIModelSelector
            value={selectedConfigId}
            onChange={setSelectedConfigId}
            placeholder="选择面试官模型"
            id="interview-model"
          />
        </div>
        <div className="flex items-center gap-4">
          {hasApiConfig && (
            <div className="flex items-center gap-1.5">
              <Switch
                id="voice-output"
                checked={isVoiceOutputEnabled}
                onCheckedChange={(checked) => {
                  if (!checked) stopVoice();
                  setIsVoiceOutputEnabled(checked);
                }}
              />
              <Label
                htmlFor="voice-output"
                className="text-xs text-muted-foreground cursor-pointer whitespace-nowrap"
              >
                🔊 语音播报
              </Label>
            </div>
          )}
          {!interviewEnded && messages.length > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleEndInterview}
              disabled={status === "streaming"}
            >
              结束面试
            </Button>
          )}
        </div>
      </header>

      {/* 左侧：固定题目卡片（仅桌面端） */}
      <aside
        className="fixed left-0 top-14 bottom-0 hidden w-[30%] overflow-y-auto border-r bg-background p-4 md:block"
      >
        <Card className="flex flex-col overflow-hidden">
          <CardHeader className="shrink-0 pb-2">
            <Badge variant="secondary" className="w-fit">
              {question.category}
            </Badge>
            <h2 className="mt-2 text-sm font-medium">面试题目</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">
              {question.content}
            </p>
            <div>
              <Button
                variant="ghost"
                size="sm"
                className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setShowAnswer((v) => !v)}
              >
                {showAnswer ? "收起参考答案" : "查看参考答案"}
              </Button>
              {showAnswer && (
                <div className="mt-2 rounded-lg border bg-muted/50 p-3">
                  <p className="whitespace-pre-wrap text-xs leading-relaxed">
                    {question.answer || "暂无参考答案"}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </aside>

      {/* 移动端：题目卡片在顶部流式展示 */}
      <div className="shrink-0 block border-b bg-background p-4 md:hidden">
        <Card>
          <CardHeader className="shrink-0 pb-2">
            <Badge variant="secondary" className="w-fit">
              {question.category}
            </Badge>
            <h2 className="mt-2 text-sm font-medium">面试题目</h2>
          </CardHeader>
          <CardContent className="max-h-[40vh] space-y-4 overflow-y-auto">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">
              {question.content}
            </p>
            <div>
              <Button
                variant="ghost"
                size="sm"
                className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setShowAnswer((v) => !v)}
              >
                {showAnswer ? "收起参考答案" : "查看参考答案"}
              </Button>
              {showAnswer && (
                <div className="mt-2 rounded-lg border bg-muted/50 p-3">
                  <p className="whitespace-pre-wrap text-xs leading-relaxed">
                    {question.answer || "暂无参考答案"}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 右侧：聊天区域 */}
      <main
        className="flex flex-1 min-h-0 flex-col overflow-hidden pt-14 md:ml-[30%]"
      >
          {reportLoading && (
            <div className="flex flex-1 items-center justify-center p-8">
              <p className="text-muted-foreground">正在生成面试复盘报告...</p>
            </div>
          )}
          {(reportError || chatError) && (
            <div className="mx-4 mt-4 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
              {reportError || chatError?.message}
            </div>
          )}
          {speechError && (
            <Toast
              message={speechError}
              onClose={clearSpeechError}
              variant="destructive"
            />
          )}
          {aiFallbackToast && (
            <Toast
              message={aiFallbackToast}
              onClose={() => setAiFallbackToast(null)}
              variant="default"
            />
          )}
          <div className={`flex-1 min-h-0 overflow-y-auto p-4 ${reportLoading ? "hidden" : ""}`}>
            <div className="mx-auto max-w-2xl space-y-4">
              {messages.length === 0 && !report && (
                <div className="space-y-4">
                  {hasApiConfig && (
                    <div className="rounded-lg border bg-muted/30 p-4">
                      <p className="mb-3 text-sm font-medium text-foreground">面试难度</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant={difficulty === "low" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setDifficulty("low")}
                        >
                          低
                        </Button>
                        <Button
                          variant={difficulty === "medium" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setDifficulty("medium")}
                        >
                          中
                        </Button>
                        <Button
                          variant={difficulty === "high" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setDifficulty("high")}
                        >
                          高
                        </Button>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {difficulty === "low" && "面试官专业中肯，适度追问和挑战"}
                        {difficulty === "medium" && "面试官严格深入，挖掘逻辑与依据"}
                        {difficulty === "high" && "面试官严厉苛刻，模拟高压面试"}
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-3 h-7 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setShowPrompt((v) => !v)}
                      >
                        {showPrompt ? "收起" : "查看完整"} Prompt
                      </Button>
                      {showPrompt && (
                        <pre className="mt-3 max-h-64 overflow-auto rounded border bg-background p-3 text-xs leading-relaxed whitespace-pre-wrap break-words">
                          {getInterviewSystemPrompt(question.content, resume, difficulty)}
                        </pre>
                      )}
                    </div>
                  )}
                  <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                    {!hasApiConfig ? (
                      <>
                        请先在
                        <Link href="/settings" className="underline">
                          设置
                        </Link>
                        中配置 API Key 后再开始模拟面试。
                      </>
                    ) : (
                      "面试官已就绪，请开始回答题目。支持富文本编辑，Enter 发送。"
                    )}
                  </div>
                </div>
              )}

              {/* 面试结束后：报告在上，对话记录在下 */}
              {interviewEnded && report ? (
                <>
                  {renderReportCard()}
                  {hasApiConfig && (
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setShowPrompt((v) => !v)}
                      >
                        {showPrompt ? "收起" : "查看完整"} Prompt
                      </Button>
                      {showPrompt && (
                        <pre className="mt-3 max-h-64 overflow-auto rounded border bg-background p-3 text-xs leading-relaxed whitespace-pre-wrap break-words">
                          {getInterviewSystemPrompt(question.content, resume, difficulty)}
                        </pre>
                      )}
                    </div>
                  )}
                  <h3 className="text-sm font-medium text-muted-foreground">
                    📜 面试对话记录
                  </h3>
                  {renderMessageList()}
                </>
              ) : (
                <>
                  {messages.length > 0 && hasApiConfig && (
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setShowPrompt((v) => !v)}
                      >
                        {showPrompt ? "收起" : "查看完整"} Prompt
                      </Button>
                      {showPrompt && (
                        <pre className="mt-3 max-h-64 overflow-auto rounded border bg-background p-3 text-xs leading-relaxed whitespace-pre-wrap break-words">
                          {getInterviewSystemPrompt(question.content, resume, difficulty)}
                        </pre>
                      )}
                    </div>
                  )}
                  {renderMessageList()}
                </>
              )}
            </div>
          </div>

          <div className={`shrink-0 border-t bg-background p-4 ${reportLoading || interviewEnded ? "hidden" : ""}`}>
            {isListening && (
              <div className="mx-auto mb-2 max-w-2xl rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-2.5 text-sm max-h-32 overflow-y-auto overflow-x-hidden">
                <span className="flex items-start gap-2">
                  <span className="relative mt-0.5 flex size-2.5 shrink-0">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-blue-500 opacity-75" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-blue-500" />
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    <span className="font-medium text-blue-700 dark:text-blue-400">
                      正在倾听:{" "}
                    </span>
                    <span className="text-blue-600 dark:text-blue-300">
                      {interimTranscript || "..."}
                    </span>
                  </span>
                </span>
              </div>
            )}
            <form
              onSubmit={handleSubmit}
              className="mx-auto flex max-w-2xl gap-2 items-end"
            >
              <div className="flex-1 min-w-0">
                <Editor
                  value={inputHtml}
                  onChange={(html) => {
                    setInputHtml(html);
                    const tmp = document.createElement("div");
                    tmp.innerHTML = html;
                    setInput(tmp.textContent || tmp.innerText || "");
                  }}
                  placeholder="输入你的回答...（Enter 发送，Shift+Enter 换行）"
                  disabled={status === "streaming" || interviewEnded}
                  minHeight="min-h-[44px]"
                  maxHeight="max-h-[120px]"
                  textSizeClass="prose prose-sm"
                  onSubmit={handleEditorSubmit}
                  submitKey="Enter"
                  className="flex-1"
                  showToolbar={true}
                  editorApiRef={editorApiRef}
                />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                {hasApiConfig && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    onClick={handleSmartFormat}
                    disabled={
                      status === "streaming" ||
                      isFormatting ||
                      !input.trim()
                    }
                    title="对当前输入框内容进行 AI 加标点/排版"
                    aria-label="智能排版"
                  >
                    {isFormatting ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      "智能排版"
                    )}
                  </Button>
                )}
                <div className="flex gap-2">
                  {speechSupported && !interviewEnded && (
                    <Button
                      type="button"
                      variant={isListening ? "destructive" : "outline"}
                      size="icon"
                      className={cn("size-10 shrink-0", isListening && "animate-pulse")}
                      onClick={handleMicClick}
                      disabled={status === "streaming" || !hasApiConfig}
                      title={isListening ? "停止录音" : "语音输入"}
                      aria-label={isListening ? "停止录音" : "语音输入"}
                    >
                      <Mic className="size-5" />
                    </Button>
                  )}
                  <Button
                    type="submit"
                    disabled={!input.trim() || status === "streaming" || !hasApiConfig || interviewEnded}
                  >
                    发送
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </main>
    </div>
  );
}
