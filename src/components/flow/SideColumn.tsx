import type { PatientIdentity, RecordedAnswers } from "@/components/app/AppState";
import type { BookletReview, FollowUpQuestion, PatientInput } from "@/lib/contracts";
import { ContentsRail, type ContentsItem } from "./ContentsRail";
import { ProfileBox } from "./ProfileBox";
import { QuestionsRecap } from "./QuestionsRecap";

interface Props {
  input: PatientInput;
  review: BookletReview | null;
  identity: PatientIdentity;
  questions: FollowUpQuestion[];
  answers: RecordedAnswers;
  contents: ContentsItem[];
  onEdit?: () => void;
  onGo?: (id: string) => void;
}

/** The left column of the form, of the booklet check and of the answer: patient, questions, contents. */
export function SideColumn({ input, review, identity, questions, answers, contents, onEdit, onGo }: Props) {
  return (
    <div data-side className="sticky top-6 flex max-h-[calc(100vh-48px)] w-[240px] flex-none flex-col gap-4 self-start overflow-y-auto">
      <ProfileBox input={input} review={review} identity={identity} {...(onEdit ? { onEdit } : {})} />
      <QuestionsRecap questions={questions} answers={answers} />
      <ContentsRail items={contents} {...(onGo ? { onGo } : {})} />
    </div>
  );
}
