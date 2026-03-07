import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { SettingsClient } from "./settings-client";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  return (
    <div className="container py-8">
      <div className="mb-6 flex items-center gap-4">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/" className="flex items-center gap-1.5" aria-label="返回首页">
            <ArrowLeft className="size-4" />
            返回首页
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold">AI 模型设置</h1>
      </div>
      <SettingsClient />
    </div>
  );
}
