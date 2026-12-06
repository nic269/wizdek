"use client";

import { CircleCheck, TriangleAlert } from "@repo/design-system";
import type { FlowIssue } from "@repo/flows/definition";
import { SidePanel } from "./side-panel";

/** An issue's message without the config path the server prefixes it with. */
export const issueText = (issue: FlowIssue) =>
  issue.path && issue.message.startsWith(`${issue.path}: `)
    ? issue.message.slice(issue.path.length + 2)
    : issue.message;

/** "2 problems to fix before saving", or that everything checks out. */
export const validationSummary = (count: number) =>
  count > 0
    ? `${count} ${count === 1 ? "problem" : "problems"} to fix before saving`
    : "Everything checks out";

/** The flow's problems; choosing one opens its step. */
export function ValidationPanel({
  issues,
  nodeNames,
  onClose,
  onSelectNode,
}: {
  issues: FlowIssue[];
  /** The name of each step, by node id. */
  nodeNames: ReadonlyMap<string, string>;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
}) {
  return (
    <SidePanel
      label="Validation"
      onClose={onClose}
      side="right"
      subtitle={<span role="status">{validationSummary(issues.length)}</span>}
      title="Validation"
    >
      {issues.length === 0 ? (
        <div className="text-wz-fg-3 flex items-center gap-2 px-4.5 py-[22px] text-[13px]">
          <CircleCheck className="text-wz-green-2 size-[15px]" />
          No problems. This flow can be saved and run.
        </div>
      ) : (
        <ul
          aria-label="Validation issues"
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {issues.map((issue) => (
            <li
              key={`${issue.code}-${issue.nodeId ?? ""}-${issue.edgeId ?? ""}-${issue.path ?? ""}-${issue.message}`}
            >
              <button
                className="hover:bg-wz-active flex w-full items-start gap-2.5 rounded-[8px] p-2.5 text-left text-[13px] disabled:cursor-default disabled:hover:bg-transparent"
                disabled={!issue.nodeId}
                onClick={() => issue.nodeId && onSelectNode(issue.nodeId)}
                type="button"
              >
                <TriangleAlert className="text-wz-red-3 mt-0.5 size-[15px] flex-none" />
                <span className="flex flex-col">
                  <span className="font-medium">
                    {(issue.nodeId && nodeNames.get(issue.nodeId)) || "Flow"}
                  </span>
                  <span className="text-wz-fg-3">{issueText(issue)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}
