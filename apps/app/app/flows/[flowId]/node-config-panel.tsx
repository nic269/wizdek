"use client";

import { apiClient } from "@repo/api/client";
import { Button, Check, Input, Trash2 } from "@repo/design-system";
import type { FlowIssue } from "@repo/flows/definition";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { type ConfigFormProps, Field } from "../../lib/form-parts";
import { asCategory, CATEGORY_GROUPS } from "../node-visuals";
import { AddTagsForm } from "./config-forms/add-tags-form";
import {
  ExportCsvForm,
  FetchCustomersForm,
} from "./config-forms/customer-export-forms";
import { FindOrderForm } from "./config-forms/find-order-form";
import { FunctionActionForm } from "./config-forms/function-action-form";
import { GenericForm } from "./config-forms/generic-form";
import { FilterForm, IfForm } from "./config-forms/if-form";
import { ParseCsvForm } from "./config-forms/parse-csv-form";
import { ShopifyGraphqlForm } from "./config-forms/shopify-graphql-form";
import { SwitchForm } from "./config-forms/switch-form";
import { TriggerManualForm } from "./config-forms/trigger-manual-form";
import { TriggerScheduleForm } from "./config-forms/trigger-schedule-form";
import { TriggerWebhookForm } from "./config-forms/trigger-webhook-form";
import type { CanvasNode } from "./flow-definition-mapping";
import { type FlowAction, FUNCTION_ACTION } from "./function-actions";
import { SidePanel } from "./side-panel";
import { fieldTemplate, TemplateHelp } from "./template-input";
import type { NodeType } from "./use-flow-editor";
import { issueText } from "./validation-panel";

/** Node types with a hand-made form; every other type gets the generic one. */
const BESPOKE_FORMS: Record<string, ComponentType<ConfigFormProps>> = {
  "data.exportCsv": ExportCsvForm,
  "data.parseCsv": ParseCsvForm,
  "logic.filter": FilterForm,
  "logic.if": IfForm,
  "logic.switch": SwitchForm,
  "shopify.addTags": AddTagsForm,
  "shopify.fetchCustomers": FetchCustomersForm,
  "shopify.findOrder": FindOrderForm,
  "shopify.graphql": ShopifyGraphqlForm,
  "trigger.manual": TriggerManualForm,
  "trigger.schedule": TriggerScheduleForm,
  "trigger.webhook": TriggerWebhookForm,
};

/**
 * Field names of the last item this node received in the flow's latest run.
 * Empty until the flow has run; templates are then typed by hand.
 */
const useSampleFields = (flowId: string, nodeId: string): string[] => {
  const [fields, setFields] = useState<string[]>([]);
  useEffect(() => {
    let isCurrent = true;
    setFields([]);
    (async () => {
      const runs = await apiClient.flows.runs.list({ flowId, limit: 1 });
      const runId = runs.data[0]?.id;
      if (!runId) {
        return;
      }
      const items = await apiClient.flows.runs.items.list({
        limit: 1,
        nodeId,
        runId,
      });
      const input = items.data[0]?.input;
      if (isCurrent && input && typeof input === "object") {
        setFields(Object.keys(input).filter((key) => !key.startsWith("$")));
      }
    })().catch(() => {
      // Sample fields are a convenience; the form works without them.
    });
    return () => {
      isCurrent = false;
    };
  }, [flowId, nodeId]);
  return fields;
};

/** The settings panel while no step is selected. */
export function NothingSelected({ onClose }: { onClose: () => void }) {
  return (
    <SidePanel
      label="Step settings"
      onClose={onClose}
      side="right"
      subtitle="Nothing selected"
      title="Step settings"
    >
      <p className="text-wz-fg-4 px-4 py-6 text-[13px]">
        Select a step on the canvas to edit it.
      </p>
    </SidePanel>
  );
}

/** A field of an earlier step, copied as a template on click. */
const FieldChip = ({ field }: { field: string }) => {
  const [copied, setCopied] = useState(false);
  const template = fieldTemplate(field);
  return (
    <button
      aria-label={`Copy ${template}`}
      className="border-wz-border bg-wz-surface hover:border-wz-border-3 inline-flex h-[26px] items-center gap-1.5 rounded-[7px] border px-2 font-mono text-xs"
      onClick={() => {
        navigator.clipboard
          .writeText(template)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          })
          .catch(() => undefined);
      }}
      type="button"
    >
      {copied ? <Check className="text-wz-green-2 size-3" /> : null}
      {field}
    </button>
  );
};

export function NodeConfigPanel({
  action,
  canManage,
  flowId,
  issues,
  node,
  nodeType,
  onChange,
  moves,
  onClose,
  onRemove,
}: {
  canManage: boolean;
  flowId: string;
  /** Move up and down, where the step is edited from the outline. */
  moves?: ReactNode;
  action: FlowAction | undefined;
  issues: FlowIssue[];
  node: CanvasNode;
  nodeType: NodeType | undefined;
  onChange: (patch: {
    config?: Record<string, unknown>;
    name?: string;
  }) => void;
  onClose: () => void;
  onRemove: () => void;
}) {
  const sampleFields = useSampleFields(flowId, node.id);
  const Form = BESPOKE_FORMS[node.data.nodeType];
  const category = asCategory(nodeType?.category, node.data.nodeType);
  const formProps: ConfigFormProps = {
    config: node.data.config,
    disabled: !canManage,
    onChange: (config) => onChange({ config }),
  };

  let fields = <GenericForm {...formProps} schema={nodeType?.configSchema} />;
  if (node.data.nodeType === FUNCTION_ACTION) {
    fields = <FunctionActionForm action={action} {...formProps} />;
  } else if (Form) {
    fields = <Form {...formProps} />;
  }

  return (
    <SidePanel
      footer={
        canManage ? (
          <div className="flex items-center gap-1">
            {moves}
            <Button
              className="text-wz-red-3 hover:text-wz-red-2 px-2"
              onClick={onRemove}
              type="button"
              variant="ghost"
            >
              <Trash2 aria-hidden="true" />
              Delete
            </Button>
          </div>
        ) : null
      }
      label="Step settings"
      onClose={onClose}
      side="right"
      subtitle={`${CATEGORY_GROUPS.find(({ id }) => id === category)?.label ?? ""} · ${nodeType?.label ?? node.data.nodeType}`}
      testId="node-config-panel"
      title="Step settings"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3.5">
        <Field label="Step name">
          <Input
            aria-label="Step name"
            disabled={!canManage}
            maxLength={120}
            onChange={(event) => onChange({ name: event.target.value })}
            value={node.data.name}
          />
        </Field>
        {fields}
        {issues.length > 0 ? (
          <ul className="text-wz-red-3 flex flex-col gap-0.5 text-xs">
            {issues.map((issue) => (
              <li key={`${issue.code}-${issue.path ?? ""}-${issue.message}`}>
                {issueText(issue)}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium">
            Fields from previous steps
          </span>
          {sampleFields.length > 0 ? (
            <>
              <span className="text-wz-fg-4 text-xs">
                Click to copy a field, then paste it into any input above.
              </span>
              <div className="flex flex-wrap gap-1.5">
                {sampleFields.map((field) => (
                  <FieldChip field={field} key={field} />
                ))}
              </div>
            </>
          ) : (
            <TemplateHelp />
          )}
        </div>
      </div>
    </SidePanel>
  );
}
