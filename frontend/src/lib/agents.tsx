import { Calculator, Globe2, ShieldAlert, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";

export const AGENT_META: Record<string, { Icon: LucideIcon; color: string }> = {
  bull: { Icon: TrendingUp, color: "var(--a-bull)" },
  bear: { Icon: TrendingDown, color: "var(--a-bear)" },
  quant: { Icon: Calculator, color: "var(--a-quant)" },
  macro: { Icon: Globe2, color: "var(--a-macro)" },
  risk: { Icon: ShieldAlert, color: "var(--a-risk)" },
};

export function AgentBadge({ name, size = 18 }: { name: string; size?: number }) {
  const m = AGENT_META[name];
  if (!m) return null;
  return (
    <span className="agent-badge" style={{ background: m.color }} aria-hidden="true">
      <m.Icon size={size} strokeWidth={2.2} />
    </span>
  );
}
