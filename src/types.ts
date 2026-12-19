export type PriceEntry = { name: string; cat: string; offline?: number | ''; shopee?: number | ''; tokopedia?: number | ''; lazada?: number | ''; tiktok?: number | '' };
export type Observation = { id: string; name: string; category: string; contact?: string; branch: string; sales?: string; city?: string; address?: string; date: string; method?: string; verify?: string; categories?: string[]; marketplaces?: string[]; score?: number | ''; prices?: PriceEntry[]; [key: string]: unknown };
export type Backup = { items: Observation[] };
