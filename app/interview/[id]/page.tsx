import { notFound } from "next/navigation";
import { getQuestionById, getResume } from "@/app/actions";
import { InterviewRoom } from "./interview-room";

export const dynamic = "force-dynamic";

export default async function InterviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ jdId?: string }>;
}) {
  const { id } = await params;
  const { jdId } = await searchParams;
  const [question, resume] = await Promise.all([
    getQuestionById(id),
    getResume(),
  ]);

  if (!question) notFound();

  return (
    <InterviewRoom
      question={question}
      resume={resume ?? ""}
      jdId={jdId ?? null}
    />
  );
}
