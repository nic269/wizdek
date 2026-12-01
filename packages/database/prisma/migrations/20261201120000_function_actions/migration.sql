ALTER TYPE "CodeFunctionRunTrigger" ADD VALUE 'FLOW';
ALTER TABLE "code_function" ADD COLUMN "actions" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "flowActionKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "code_function_run" ADD COLUMN "actionKey" TEXT,
  ADD COLUMN "flowRunId" TEXT REFERENCES "flow_run"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD COLUMN "flowStoreId" TEXT, ADD COLUMN "flowInvocationKey" TEXT;
CREATE UNIQUE INDEX "code_function_run_flowInvocationKey_key" ON "code_function_run"("flowInvocationKey");
