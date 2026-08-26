import { Brain, CheckCircle2 } from "lucide-react";
import { AGENT_STAGES } from "../data/sample";
import { Mono } from "./Typography";

export function AgentWorkflowView({ stage, subtitle }: { stage: number; subtitle?: string }) {
  return (
    <div className="min-h-[480px] flex items-center justify-center">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
            <Brain size={16} className="text-primary" />
          </div>
          <div className="min-w-0">
            <Mono className="text-[10px] text-primary tracking-widest block">ANALYSIS IN PROGRESS</Mono>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {AGENT_STAGES.map((label, i) => {
            const done = i < stage;
            const active = i === stage;
            return (
              <div
                key={label}
                className={`flex items-center gap-4 p-3 rounded-lg transition-all duration-300 ${
                  active ? "bg-primary/5 border border-primary/20" : ""
                }`}
              >
                <div className="w-6 h-6 flex items-center justify-center shrink-0">
                  {done && (
                    <div
                      className="w-6 h-6 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: "rgba(5,150,105,0.12)" }}
                    >
                      <CheckCircle2 size={14} style={{ color: "#059669" }} />
                    </div>
                  )}
                  {active && (
                    <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <div className="w-3 h-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                    </div>
                  )}
                  {!done && !active && (
                    <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center">
                      <div className="w-2 h-2 rounded-full bg-muted-foreground/30" />
                    </div>
                  )}
                </div>
                <span
                  className={`text-sm transition-all ${
                    done
                      ? "text-muted-foreground line-through decoration-muted-foreground/40"
                      : active
                        ? "text-foreground font-medium"
                        : "text-muted-foreground"
                  }`}
                >
                  {label}
                </span>
                {active && <Mono className="text-[10px] text-primary ml-auto">running</Mono>}
                {done && (
                  <Mono className="text-[10px] ml-auto" style={{ color: "#059669" }}>
                    done
                  </Mono>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
