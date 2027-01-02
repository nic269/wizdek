export interface OmsConnection {
  enabled: boolean;
  hasApi: boolean;
  id: string;
  name: string;
  safetyClass: string;
}

export const sidebarConnectionsKey = (userId: string) =>
  ["shell", "oms-connections", userId] as const;

// Only navigation fields may leave the management query cache.
export const sidebarConnections = (profiles: OmsConnection[]) =>
  profiles
    .filter((profile) => profile.enabled)
    .map(({ enabled, hasApi, id, name, safetyClass }) => ({
      enabled,
      hasApi,
      id,
      name,
      safetyClass,
    }));
