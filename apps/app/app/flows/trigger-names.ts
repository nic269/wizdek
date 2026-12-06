const TRIGGER_NAMES: Record<string, string> = {
  "trigger.manual": "Manual",
  "trigger.schedule": "Schedule",
  "trigger.webhook": "Webhook",
};

export const triggerName = (triggerType: string | null) =>
  triggerType ? (TRIGGER_NAMES[triggerType] ?? triggerType) : "No trigger";
