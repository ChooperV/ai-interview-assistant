import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { getResumeWithStructuredData, getJobDescriptions } from "@/app/actions";
import { ProfileClient } from "./profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const [resumeData, jdList] = await Promise.all([
    getResumeWithStructuredData(),
    getJobDescriptions(),
  ]);

  return (
    <div className="container py-8">
      <div className="mb-6 flex items-center gap-4">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/" className="flex items-center gap-1.5" aria-label="返回首页">
            <ArrowLeft className="size-4" />
            返回首页
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold">我的资料</h1>
      </div>
      <ProfileClient
        initialResume={resumeData.content ?? ""}
        initialStructuredData={resumeData.structuredData}
        initialJDList={jdList}
      />
    </div>
  );
}
