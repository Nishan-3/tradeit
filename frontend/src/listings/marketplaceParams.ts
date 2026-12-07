export const marketplaceKeys = ["q", "type", "minPrice", "maxPrice", "sort", "page", "pageSize"] as const;
export type MarketplaceUpdate = Partial<Record<typeof marketplaceKeys[number], string>>;
