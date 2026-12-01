"use client";

import { Button } from "@repo/design-system";
import { useState } from "react";
import { type ConfigFormProps, Field } from "../../../lib/form-parts";
import {
  orderedProperties,
  PropertyControl,
  type SchemaProperty,
} from "../../../lib/schema-form";
import { actionParams, type FlowAction } from "../function-actions";
import { TemplateInput } from "../template-input";

function ArgumentField({
  name,
  property,
  required,
  disabled,
  value,
  onChange,
}: {
  name: string;
  property: SchemaProperty;
  required: boolean;
  disabled: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const simpleText = property.type === "string" && !property.enum;
  const [template, setTemplate] = useState(
    typeof value === "string" && value.includes("{{")
  );
  return (
    <Field
      label={required ? `${name} *` : name}
      {...(property.description ? { hint: property.description } : {})}
    >
      {simpleText || template ? (
        <TemplateInput
          disabled={disabled}
          label={name}
          value={typeof value === "string" ? value : ""}
          {...(property.default === undefined
            ? {}
            : { placeholder: String(property.default) })}
          onChange={onChange}
        />
      ) : (
        <PropertyControl
          disabled={disabled}
          label={name}
          onChange={onChange}
          property={property}
          value={value ?? property.default}
        />
      )}
      {simpleText || disabled ? null : (
        <Button
          className="self-start"
          onClick={() => {
            setTemplate(!template);
            onChange(undefined);
          }}
          size="sm"
          type="button"
          variant="link"
        >
          {template ? "Use a value" : "Use a template"}
        </Button>
      )}
    </Field>
  );
}

export function FunctionActionForm({
  action,
  config,
  disabled,
  onChange,
}: ConfigFormProps & { action: FlowAction | undefined }) {
  const params = actionParams(config);
  if (!action) {
    return (
      <p className="text-muted-foreground text-xs">
        The saved action is unavailable. Check its source and Use in Flows
        setting.
      </p>
    );
  }
  const changeParam = (name: string, value: unknown) => {
    const next = { ...params, [name]: value };
    if (value === undefined) {
      delete next[name];
    }
    onChange({ ...config, params: next });
  };
  const stale = Object.keys(params).filter(
    (name) => !Object.hasOwn(action.schema.properties, name)
  );
  return (
    <>
      <p className="text-muted-foreground text-xs">
        {action.functionName} / {action.key}
      </p>
      {orderedProperties(action.schema).map(([key, property]) => (
        <ArgumentField
          disabled={disabled}
          key={key}
          name={key}
          onChange={(value) => changeParam(key, value)}
          property={property}
          required={action.schema.required.includes(key)}
          value={params[key]}
        />
      ))}
      {stale.map((key) => (
        <Button
          disabled={disabled}
          key={key}
          onClick={() => changeParam(key, undefined)}
          variant="outline"
        >
          Remove obsolete argument {key}
        </Button>
      ))}
    </>
  );
}
