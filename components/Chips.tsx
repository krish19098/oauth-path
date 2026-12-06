import type { Difficulty, Evidence, Owner, Source } from "@/lib/types";
import { DIFFICULTY_LABEL, EVIDENCE_LABEL, OWNER_LABEL } from "@/lib/markdown";

export const DifficultyChip = ({ d }: { d: Difficulty }) => <span className={`chip diff-${d}`}>{DIFFICULTY_LABEL[d]}</span>;

const EV_TITLE: Record<Evidence, string> = {
  tested: "Checked by a live HTTP request from this app",
  sourced: "Backed by a linked provider source",
  inferred: "Reasonable inference, not confirmed by a source",
};
export const EvidenceChip = ({ e }: { e: Evidence }) => (
  <span className={`chip ev-${e}`} title={EV_TITLE[e]}>
    {EVIDENCE_LABEL[e]}
  </span>
);

export const OwnerChip = ({ o }: { o: Owner }) => <span className={`chip own-${o}`}>{OWNER_LABEL[o]}</span>;

export const Refs = ({ ids, sources }: { ids: number[]; sources: Source[] }) =>
  ids.length ? (
    <span className="refs">
      {ids.map((i) => (
        <a key={i} href={sources[i]?.url} target="_blank" rel="noreferrer" title={sources[i]?.title}>
          [{i + 1}]
        </a>
      ))}
    </span>
  ) : null;
