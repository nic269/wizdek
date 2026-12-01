import type { AnyNodeDefinition } from "../registry/define-node";
import { createNodeRegistry } from "../registry/registry";
import { dataExportCsvNode } from "./data-export-csv";
import { dataParseCsvNode } from "./data-parse-csv";
import { dataSetFieldsNode } from "./data-set-fields";
import { functionActionNode } from "./function-action";
import { logicFilterNode } from "./logic-filter";
import { logicIfNode } from "./logic-if";
import { logicSwitchNode } from "./logic-switch";
import { shopifyAddTagsNode } from "./shopify-add-tags";
import { shopifyBulkMutationNode } from "./shopify-bulk-mutation";
import { shopifyFetchCustomersNode } from "./shopify-fetch-customers";
import { shopifyFindOrderNode } from "./shopify-find-order";
import { shopifyGraphqlNode } from "./shopify-graphql";
import { triggerManualNode } from "./trigger-manual";
import { triggerScheduleNode } from "./trigger-schedule";
import { triggerWebhookNode } from "./trigger-webhook";

export const builtInNodes: readonly AnyNodeDefinition[] = [
  dataExportCsvNode,
  shopifyFetchCustomersNode,
  triggerManualNode,
  triggerWebhookNode,
  triggerScheduleNode,
  dataParseCsvNode,
  dataSetFieldsNode,
  logicIfNode,
  functionActionNode,
  logicFilterNode,
  logicSwitchNode,
  shopifyFindOrderNode,
  shopifyAddTagsNode,
  shopifyGraphqlNode,
  shopifyBulkMutationNode,
];

/** The registry used in production. Tests may build their own. */
export const builtInRegistry = createNodeRegistry(builtInNodes);
