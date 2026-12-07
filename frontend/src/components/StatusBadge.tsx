import type { ReactNode } from "react";

const statusTones: Record<string, string> = {
  PENDING: "status-pending", IN_PROGRESS: "status-pending",
  ACCEPTED: "status-success", VERIFIED: "status-success", COMPLETED: "status-success",
  REJECTED: "status-danger", DISPUTED: "status-danger",
};

export function StatusBadge({ status, children }: { status: string; children: ReactNode }) {
  return <span className={`status ${statusTones[status] ?? "status-neutral"}`}>{children}</span>;
}
