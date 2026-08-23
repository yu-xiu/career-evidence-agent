import { BookOpen, Brain, Briefcase, HelpCircle, Mic, Target } from "lucide-react";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import type { Page } from "../types";

const FEATURES: {
  id: Page;
  num: string;
  title: string;
  desc: string;
  icon: typeof Brain;
}[] = [
  {
    id: "memory",
    num: "01",
    title: "Career Memory",
    desc: "Keep projects, roles, and skills in one place. Every other feature reads from it, so you never retell your history from scratch.",
    icon: BookOpen,
  },
  {
    id: "analysis",
    num: "02",
    title: "Evidence Analysis",
    desc: "Drop in a resume and a job description. The agent pulls out each requirement, searches your memory, and scores the match, with every step visible as it runs.",
    icon: Brain,
  },
  {
    id: "analysis",
    num: "03",
    title: "Evidence Map & Gaps",
    desc: "Requirement by requirement: what your resume shows, what your memory shows, and the best project to talk about. Missing skills come back ranked, each with a next action.",
    icon: Target,
  },
  {
    id: "analysis",
    num: "04",
    title: "Evidence Follow-ups",
    desc: "Nothing gets invented. When a requirement looks thin, the agent asks you directly. Answer yes with details and the match upgrades, say no and it stays an honest gap.",
    icon: HelpCircle,
  },
  {
    id: "interview",
    num: "05",
    title: "Mock Interview",
    desc: "Technical and behavioral questions built from your memory and the JD. Answer one at a time and get a score, what worked, and what to fix.",
    icon: Mic,
  },
  {
    id: "applied",
    num: "06",
    title: "Application Tracker",
    desc: "Log applications and every interview round, including the questions you were actually asked. Turn them into a prep plan for the next round.",
    icon: Briefcase,
  },
];

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

export function FeaturesPage({ setPage }: { setPage: (p: Page) => void }) {
  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">FEATURES</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          What DaResume does
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-xl">
          An agentic system that maps job requirements to verified career evidence, then helps you close gaps and
          rehearse under interview conditions.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 min-w-0">
        {FEATURES.map((f) => {
          const Icon = f.icon;
          return (
            <button
              type="button"
              key={f.num}
              onClick={() => setPage(f.id)}
              className="bg-card rounded-xl border border-border p-6 sm:p-7 text-left min-w-0 flex flex-col group hover:border-primary/25 transition-colors"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div className="flex items-center justify-between mb-6">
                <Mono className="text-[11px] text-muted-foreground">{f.num}</Mono>
                <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
                  <Icon size={15} className="text-primary" />
                </div>
              </div>
              <Display className="text-xl font-bold block mb-3 text-foreground group-hover:text-primary transition-colors">
                {f.title}
              </Display>
              <p className="text-sm text-muted-foreground leading-relaxed flex-1">{f.desc}</p>
              <Mono className="text-[10px] text-primary tracking-widest mt-6 opacity-0 group-hover:opacity-100 transition-opacity">
                OPEN →
              </Mono>
            </button>
          );
        })}
      </div>
    </PageShell>
  );
}
