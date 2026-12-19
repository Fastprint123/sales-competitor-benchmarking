import { supabase, supabaseConfigured } from './supabase';
import type { BranchItem, Observation, SalesObserverItem } from '../types';

export const DEFAULT_BRANCH_NAMES = [
  'Surabaya',
  'Jakarta',
  'Bandung',
  'Bekasi',
  'Makassar',
  'Medan',
  'Tangerang',
  'Malang',
] as const;

export const BRANCHES_KEY = 'fastprint_scb_branches_v1';
export const BRANCH_INACTIVE_CACHE_KEY = 'fastprint_scb_branches_inactive_v1';
export const SALES_KEY = 'fastprint_scb_sales_v1';
const SYNC_CHANNEL = 'fastprint_scb_master_sync_v1';

export type MasterSyncMode = 'supabase' | 'local' | 'schema_missing' | 'partial_rls';

export type MasterDataState = {
  branches: BranchItem[];
  salesObservers: SalesObserverItem[];
  syncMode: MasterSyncMode;
  branchesFromSupabase: boolean;
  salesFromSupabase: boolean;
  syncMessage?: string;
};

type DbBranchRow = {
  id: string;
  name: string;
  city?: string | null;
  is_default?: boolean | null;
  is_active?: boolean | null;
  sort_order?: number | null;
  created_at?: string;
  updated_at?: string;
};

type DbSalesRow = {
  id: string;
  name: string;
  branch_name?: string | null;
  branch?: string | null;
  branch_id?: string | null;
  is_active?: boolean | null;
  created_at?: string;
  updated_at?: string;
};

// Deteksi skema aktual tabel Supabase saat runtime
let detectedBranchHasIsActive = false;
let detectedSalesBranchCol: 'branch_name' | 'branch' | 'branch_id' = 'branch_name';
let detectedSalesHasIsActive = true;

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeKey(value: string): string {
  return normalizeText(value).toLowerCase();
}

function loadInactiveBranchCache(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(BRANCH_INACTIVE_CACHE_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map((x) => normalizeKey(String(x))) : []);
  } catch {
    return new Set();
  }
}

function saveInactiveBranchCache(keys: Set<string>) {
  localStorage.setItem(BRANCH_INACTIVE_CACHE_KEY, JSON.stringify([...keys]));
}

export function makeDefaultBranches(): BranchItem[] {
  return DEFAULT_BRANCH_NAMES.map((name, index) => ({
    id: `default-branch-${name.toLowerCase()}`,
    name,
    isDefault: true,
    isActive: true,
    sortOrder: index + 1,
  }));
}

export function ensureDefaultBranches(input: BranchItem[]): BranchItem[] {
  const byKey = new Map<string, BranchItem>();

  for (const item of input) {
    const cleanName = normalizeText(item.name || '');
    if (!cleanName) continue;
    const key = normalizeKey(cleanName);
    const defaultIndex = DEFAULT_BRANCH_NAMES.findIndex((d) => normalizeKey(d) === key);
    const isDefault = defaultIndex !== -1 || Boolean(item.isDefault);
    byKey.set(key, {
      id: item.id || (defaultIndex !== -1 ? `default-branch-${DEFAULT_BRANCH_NAMES[defaultIndex].toLowerCase()}` : crypto.randomUUID()),
      name: defaultIndex !== -1 ? DEFAULT_BRANCH_NAMES[defaultIndex] : cleanName,
      isDefault,
      isActive: isDefault ? true : item.isActive !== false,
      sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : defaultIndex !== -1 ? defaultIndex + 1 : 100,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  }

  DEFAULT_BRANCH_NAMES.forEach((name, idx) => {
    const key = normalizeKey(name);
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: `default-branch-${name.toLowerCase()}`,
        name,
        isDefault: true,
        isActive: true,
        sortOrder: idx + 1,
      });
    }
  });

  return [...byKey.values()].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name, 'id');
  });
}

function mapDbBranch(row: DbBranchRow, inactiveCache: Set<string>): BranchItem {
  const defaultIdx = DEFAULT_BRANCH_NAMES.findIndex((d) => normalizeKey(d) === normalizeKey(row.name));
  const isDefault = Boolean(row.is_default) || defaultIdx !== -1;
  const hasActiveCol = typeof row.is_active === 'boolean';
  const isActive = isDefault
    ? true
    : hasActiveCol
    ? Boolean(row.is_active)
    : !inactiveCache.has(normalizeKey(row.name));
  return {
    id: row.id,
    name: row.name,
    isDefault,
    isActive,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : defaultIdx !== -1 ? defaultIdx + 1 : 100,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDbSales(row: DbSalesRow, branchIdToName: Map<string, string>): SalesObserverItem {
  let branchName = '';
  if (row.branch_name) branchName = row.branch_name;
  else if (row.branch) branchName = row.branch;
  else if (row.branch_id) branchName = branchIdToName.get(row.branch_id) || '';

  return {
    id: row.id,
    name: row.name,
    branchName,
    isActive: row.is_active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function loadLocalBranches(): BranchItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BRANCHES_KEY) || '[]');
    return ensureDefaultBranches(Array.isArray(raw) ? raw : []);
  } catch {
    return makeDefaultBranches();
  }
}

export function saveLocalBranches(branches: BranchItem[]) {
  const normalized = ensureDefaultBranches(branches);
  localStorage.setItem(BRANCHES_KEY, JSON.stringify(normalized));
  broadcastChange('branches');
}

export function loadLocalSales(): SalesObserverItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SALES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x.name === 'string' && typeof x.branchName === 'string')
      .map((x) => ({
        id: String(x.id || crypto.randomUUID()),
        name: normalizeText(x.name),
        branchName: normalizeText(x.branchName),
        isActive: x.isActive !== false,
        createdAt: x.createdAt,
        updatedAt: x.updatedAt,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch {
    return [];
  }
}

export function saveLocalSales(items: SalesObserverItem[]) {
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  localStorage.setItem(SALES_KEY, JSON.stringify(sorted));
  broadcastChange('sales');
}

function broadcastChange(scope: 'branches' | 'sales' | 'observations') {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.postMessage({ scope, ts: Date.now() });
      ch.close();
    }
  } catch {
    // Abaikan jika browser membatasi BroadcastChannel
  }
}

export function notifyObservationsChanged() {
  broadcastChange('observations');
}

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function isPermissionError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return code === '42501' || msg.includes('permission denied') || msg.includes('row-level security');
}

export async function fetchMasterData(): Promise<MasterDataState> {
  if (!supabaseConfigured || !supabase) {
    return {
      branches: loadLocalBranches(),
      salesObservers: loadLocalSales(),
      syncMode: 'local',
      branchesFromSupabase: false,
      salesFromSupabase: false,
    };
  }

  let branches = loadLocalBranches();
  let salesObservers = loadLocalSales();
  let branchesFromSupabase = false;
  let salesFromSupabase = false;
  const messages: string[] = [];

  // 1. Baca tabel existing `public.branches`
  try {
    const branchesRes = await supabase
      .from('branches')
      .select('*')
      .order('created_at', { ascending: true });

    if (branchesRes.error) {
      if (isMissingTableError(branchesRes.error)) {
        messages.push('Tabel public.branches belum ditemukan di Supabase.');
      } else if (isPermissionError(branchesRes.error)) {
        messages.push('Izin akses tabel public.branches perlu dibuka (lihat supabase/schema.sql).');
      } else {
        messages.push(`Cabang Supabase: ${branchesRes.error.message}`);
      }
    } else {
      const rows = (branchesRes.data || []) as DbBranchRow[];
      detectedBranchHasIsActive = rows.some((r) => 'is_active' in r);
      const inactiveCache = loadInactiveBranchCache();
      branches = ensureDefaultBranches(rows.map((r) => mapDbBranch(r, inactiveCache)));
      branchesFromSupabase = true;
      localStorage.setItem(BRANCHES_KEY, JSON.stringify(branches));
    }
  } catch (err) {
    messages.push(err instanceof Error ? `Cabang Supabase: ${err.message}` : 'Gagal memuat cabang dari Supabase.');
  }

  const branchIdToName = new Map<string, string>();
  branches.forEach((b) => branchIdToName.set(b.id, b.name));

  // 2. Baca tabel existing `public.sales_observers`
  try {
    const salesRes = await supabase.from('sales_observers').select('*');
    if (salesRes.error) {
      if (isMissingTableError(salesRes.error)) {
        messages.push('Tabel public.sales_observers belum ditemukan di Supabase.');
      } else if (isPermissionError(salesRes.error)) {
        messages.push(
          'Tabel public.sales_observers sudah ada di Supabase tetapi akses baca/tulis dibatasi izin RLS. Jalankan supabase/schema.sql di SQL Editor Supabase agar daftar sales tersinkronisasi.'
        );
      } else {
        messages.push(`Sales Supabase: ${salesRes.error.message}`);
      }
    } else {
      const rows = (salesRes.data || []) as DbSalesRow[];
      if (rows.length > 0) {
        const sample = rows[0];
        if ('branch_name' in sample) detectedSalesBranchCol = 'branch_name';
        else if ('branch_id' in sample) detectedSalesBranchCol = 'branch_id';
        else if ('branch' in sample) detectedSalesBranchCol = 'branch';
        detectedSalesHasIsActive = 'is_active' in sample;
      }
      salesObservers = rows
        .map((r) => mapDbSales(r, branchIdToName))
        .filter((s) => Boolean(s.name))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
      salesFromSupabase = true;
      localStorage.setItem(SALES_KEY, JSON.stringify(salesObservers));
    }
  } catch (err) {
    messages.push(err instanceof Error ? `Sales Supabase: ${err.message}` : 'Gagal memuat sales dari Supabase.');
  }

  let syncMode: MasterSyncMode = 'local';
  if (branchesFromSupabase && salesFromSupabase) {
    syncMode = 'supabase';
  } else if (branchesFromSupabase && !salesFromSupabase) {
    syncMode = 'partial_rls';
  } else if (!branchesFromSupabase && messages.some((m) => m.includes('belum ditemukan'))) {
    syncMode = 'schema_missing';
  }

  return {
    branches,
    salesObservers,
    syncMode,
    branchesFromSupabase,
    salesFromSupabase,
    syncMessage: messages.length ? messages.join(' ') : undefined,
  };
}

export function subscribeMasterData(
  syncMode: MasterSyncMode,
  onRefresh: () => void,
  onObservationsExternalChange: () => void
): () => void {
  const cleanups: Array<() => void> = [];

  // Sinkronisasi real-time antar-tab browser (BroadcastChannel + storage event)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.onmessage = (event) => {
        const scope = event?.data?.scope;
        if (scope === 'observations') {
          onObservationsExternalChange();
        } else {
          onRefresh();
        }
      };
      cleanups.push(() => ch.close());
    } catch {
      // Abaikan
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === BRANCHES_KEY || e.key === SALES_KEY || e.key === BRANCH_INACTIVE_CACHE_KEY) {
      onRefresh();
    } else if (e.key === 'fastprint_scb_react_v1') {
      onObservationsExternalChange();
    }
  };
  window.addEventListener('storage', handleStorage);
  cleanups.push(() => window.removeEventListener('storage', handleStorage));

  // Sinkronisasi real-time lintas pengguna melalui Supabase Realtime
  if ((syncMode === 'supabase' || syncMode === 'partial_rls') && supabaseConfigured && supabase) {
    const channel = supabase
      .channel('fastprint_master_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'branches' },
        () => onRefresh()
      );

    if (syncMode === 'supabase') {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sales_observers' },
        () => onRefresh()
      );
    }

    channel.subscribe();
    cleanups.push(() => {
      supabase?.removeChannel(channel);
    });
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export function countBranchUsage(branchName: string, observations: Observation[]): number {
  const key = normalizeKey(branchName);
  if (!key) return 0;
  return observations.filter((o) => normalizeKey(o.branch || '') === key).length;
}

export function countSalesUsage(salesName: string, branchName: string, observations: Observation[]): number {
  const salesKey = normalizeKey(salesName);
  const branchKey = normalizeKey(branchName);
  if (!salesKey) return 0;
  return observations.filter(
    (o) => normalizeKey(String(o.sales || '')) === salesKey && (!branchKey || normalizeKey(o.branch || '') === branchKey)
  ).length;
}

export async function createBranchRecord(
  nameInput: string,
  currentBranches: BranchItem[],
  syncMode: MasterSyncMode
): Promise<{ branches: BranchItem[]; created: BranchItem }> {
  const cleanName = normalizeText(nameInput);
  if (!cleanName) throw new Error('Nama cabang wajib diisi.');
  if (cleanName.length < 2) throw new Error('Nama cabang minimal 2 karakter.');
  if (currentBranches.some((b) => normalizeKey(b.name) === normalizeKey(cleanName))) {
    throw new Error(`Cabang "${cleanName}" sudah ada.`);
  }

  const maxOrder = currentBranches.reduce((max, b) => Math.max(max, b.sortOrder || 0), 8);
  const canWriteSupabase = (syncMode === 'supabase' || syncMode === 'partial_rls') && supabaseConfigured && supabase;

  if (canWriteSupabase && supabase) {
    const payload: Record<string, unknown> = { name: cleanName, city: cleanName };
    if (detectedBranchHasIsActive) payload.is_active = true;

    const { data, error } = await supabase
      .from('branches')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new Error(`Cabang "${cleanName}" sudah ada.`);
      if (isPermissionError(error)) {
        throw new Error('Izin tambah cabang di Supabase ditolak (RLS). Jalankan supabase/schema.sql di SQL Editor Supabase.');
      }
      throw new Error(error.message);
    }

    const created = mapDbBranch(data as DbBranchRow, loadInactiveBranchCache());
    const next = ensureDefaultBranches([...currentBranches, created]);
    localStorage.setItem(BRANCHES_KEY, JSON.stringify(next));
    broadcastChange('branches');
    return { branches: next, created };
  }

  const created: BranchItem = {
    id: crypto.randomUUID(),
    name: cleanName,
    isDefault: false,
    isActive: true,
    sortOrder: maxOrder + 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const next = ensureDefaultBranches([...currentBranches, created]);
  saveLocalBranches(next);
  return { branches: next, created };
}

export async function updateBranchRecord(
  branch: BranchItem,
  newNameInput: string,
  currentBranches: BranchItem[],
  currentSales: SalesObserverItem[],
  syncMode: MasterSyncMode
): Promise<{ branches: BranchItem[]; salesObservers: SalesObserverItem[]; updated: BranchItem }> {
  if (branch.isDefault) {
    throw new Error('Nama cabang bawaan tidak dapat diubah.');
  }
  const cleanName = normalizeText(newNameInput);
  if (!cleanName) throw new Error('Nama cabang wajib diisi.');
  if (cleanName.length < 2) throw new Error('Nama cabang minimal 2 karakter.');

  const duplicate = currentBranches.some(
    (b) => b.id !== branch.id && normalizeKey(b.name) === normalizeKey(cleanName)
  );
  if (duplicate) throw new Error(`Cabang "${cleanName}" sudah ada.`);

  const oldName = branch.name;
  const canWriteSupabase = (syncMode === 'supabase' || syncMode === 'partial_rls') && supabaseConfigured && supabase;

  if (canWriteSupabase && supabase) {
    const { data, error } = await supabase
      .from('branches')
      .update({ name: cleanName })
      .eq('id', branch.id)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') throw new Error(`Cabang "${cleanName}" sudah ada.`);
      if (isPermissionError(error)) {
        throw new Error('Izin edit cabang di Supabase ditolak (RLS). Jalankan supabase/schema.sql di SQL Editor Supabase.');
      }
      throw new Error(error.message);
    }

    // Ikut perbarui relasi branch pada sales_observers jika kolom berupa nama cabang
    if (syncMode === 'supabase' && normalizeKey(oldName) !== normalizeKey(cleanName) && detectedSalesBranchCol !== 'branch_id') {
      await supabase
        .from('sales_observers')
        .update({ [detectedSalesBranchCol]: cleanName })
        .eq(detectedSalesBranchCol, oldName);
    }

    const inactiveCache = loadInactiveBranchCache();
    if (inactiveCache.has(normalizeKey(oldName))) {
      inactiveCache.delete(normalizeKey(oldName));
      inactiveCache.add(normalizeKey(cleanName));
      saveInactiveBranchCache(inactiveCache);
    }

    const updated = mapDbBranch(data as DbBranchRow, inactiveCache);
    const nextBranches = ensureDefaultBranches(currentBranches.map((b) => (b.id === branch.id ? updated : b)));
    const nextSales = currentSales.map((s) =>
      normalizeKey(s.branchName) === normalizeKey(oldName) ? { ...s, branchName: cleanName } : s
    );
    localStorage.setItem(BRANCHES_KEY, JSON.stringify(nextBranches));
    localStorage.setItem(SALES_KEY, JSON.stringify(nextSales));
    broadcastChange('branches');
    return { branches: nextBranches, salesObservers: nextSales, updated };
  }

  const updated: BranchItem = { ...branch, name: cleanName, updatedAt: new Date().toISOString() };
  const nextBranches = ensureDefaultBranches(currentBranches.map((b) => (b.id === branch.id ? updated : b)));
  const nextSales = currentSales.map((s) =>
    normalizeKey(s.branchName) === normalizeKey(oldName)
      ? { ...s, branchName: cleanName, updatedAt: new Date().toISOString() }
      : s
  );
  saveLocalBranches(nextBranches);
  saveLocalSales(nextSales);
  return { branches: nextBranches, salesObservers: nextSales, updated };
}

export async function toggleBranchActiveRecord(
  branch: BranchItem,
  nextActive: boolean,
  currentBranches: BranchItem[],
  syncMode: MasterSyncMode
): Promise<BranchItem[]> {
  if (branch.isDefault && !nextActive) {
    throw new Error('Cabang bawaan harus tetap aktif.');
  }

  const canWriteSupabase = (syncMode === 'supabase' || syncMode === 'partial_rls') && supabaseConfigured && supabase;

  if (canWriteSupabase && supabase && detectedBranchHasIsActive) {
    const { data, error } = await supabase
      .from('branches')
      .update({ is_active: nextActive })
      .eq('id', branch.id)
      .select('*')
      .single();
    if (error) {
      if (isPermissionError(error)) {
        throw new Error('Izin ubah status cabang di Supabase ditolak (RLS).');
      }
      throw new Error(error.message);
    }
    const updated = mapDbBranch(data as DbBranchRow, loadInactiveBranchCache());
    const next = ensureDefaultBranches(currentBranches.map((b) => (b.id === branch.id ? updated : b)));
    localStorage.setItem(BRANCHES_KEY, JSON.stringify(next));
    broadcastChange('branches');
    return next;
  }

  // Simpan status nonaktif di cache lokal jika kolom is_active belum ditambahkan di tabel branches
  const inactiveCache = loadInactiveBranchCache();
  if (nextActive) inactiveCache.delete(normalizeKey(branch.name));
  else inactiveCache.add(normalizeKey(branch.name));
  saveInactiveBranchCache(inactiveCache);

  const next = ensureDefaultBranches(
    currentBranches.map((b) => (b.id === branch.id ? { ...b, isActive: nextActive, updatedAt: new Date().toISOString() } : b))
  );
  saveLocalBranches(next);
  return next;
}

export async function deleteBranchRecord(
  branch: BranchItem,
  currentBranches: BranchItem[],
  syncMode: MasterSyncMode
): Promise<BranchItem[]> {
  if (branch.isDefault) {
    throw new Error('Cabang bawaan tidak boleh dihapus.');
  }

  const canWriteSupabase = (syncMode === 'supabase' || syncMode === 'partial_rls') && supabaseConfigured && supabase;

  if (canWriteSupabase && supabase) {
    const { error } = await supabase.from('branches').delete().eq('id', branch.id);
    if (error) {
      if (isPermissionError(error)) {
        throw new Error('Izin hapus cabang di Supabase ditolak (RLS). Jalankan supabase/schema.sql di SQL Editor Supabase.');
      }
      throw new Error(error.message);
    }
    const inactiveCache = loadInactiveBranchCache();
    inactiveCache.delete(normalizeKey(branch.name));
    saveInactiveBranchCache(inactiveCache);

    const next = ensureDefaultBranches(currentBranches.filter((b) => b.id !== branch.id));
    localStorage.setItem(BRANCHES_KEY, JSON.stringify(next));
    broadcastChange('branches');
    return next;
  }

  const next = ensureDefaultBranches(currentBranches.filter((b) => b.id !== branch.id));
  saveLocalBranches(next);
  return next;
}

export async function createSalesRecord(
  nameInput: string,
  branchNameInput: string,
  currentSales: SalesObserverItem[],
  syncMode: MasterSyncMode,
  branches: BranchItem[] = []
): Promise<{ salesObservers: SalesObserverItem[]; created: SalesObserverItem }> {
  const cleanName = normalizeText(nameInput);
  const cleanBranch = normalizeText(branchNameInput);
  if (!cleanBranch) throw new Error('Pilih cabang Fastprint terlebih dahulu.');
  if (!cleanName) throw new Error('Nama sales / observer wajib diisi.');
  if (cleanName.length < 2) throw new Error('Nama sales / observer minimal 2 karakter.');

  const duplicate = currentSales.some(
    (s) => normalizeKey(s.branchName) === normalizeKey(cleanBranch) && normalizeKey(s.name) === normalizeKey(cleanName)
  );
  if (duplicate) {
    throw new Error(`Nama sales "${cleanName}" sudah terdaftar di cabang ${cleanBranch}.`);
  }

  if (syncMode === 'supabase' && supabaseConfigured && supabase) {
    const payload: Record<string, unknown> = { name: cleanName };
    if (detectedSalesBranchCol === 'branch_id') {
      const targetBranch = branches.find((b) => normalizeKey(b.name) === normalizeKey(cleanBranch));
      payload.branch_id = targetBranch?.id || null;
    } else {
      payload[detectedSalesBranchCol] = cleanBranch;
    }
    if (detectedSalesHasIsActive) payload.is_active = true;

    const { data, error } = await supabase
      .from('sales_observers')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error(`Nama sales "${cleanName}" sudah terdaftar di cabang ${cleanBranch}.`);
      }
      if (isPermissionError(error)) {
        throw new Error('Izin tambah sales di Supabase ditolak (RLS). Jalankan supabase/schema.sql di SQL Editor Supabase.');
      }
      throw new Error(error.message);
    }

    const branchIdToName = new Map(branches.map((b) => [b.id, b.name]));
    const created = mapDbSales(data as DbSalesRow, branchIdToName);
    if (!created.branchName) created.branchName = cleanBranch;
    const next = [...currentSales, created].sort((a, b) => a.name.localeCompare(b.name, 'id'));
    localStorage.setItem(SALES_KEY, JSON.stringify(next));
    broadcastChange('sales');
    return { salesObservers: next, created };
  }

  const created: SalesObserverItem = {
    id: crypto.randomUUID(),
    name: cleanName,
    branchName: cleanBranch,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const next = [...currentSales, created].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  saveLocalSales(next);
  return { salesObservers: next, created };
}

export async function updateSalesRecord(
  salesItem: SalesObserverItem,
  newNameInput: string,
  newBranchInput: string,
  currentSales: SalesObserverItem[],
  syncMode: MasterSyncMode,
  branches: BranchItem[] = []
): Promise<{ salesObservers: SalesObserverItem[]; updated: SalesObserverItem }> {
  const cleanName = normalizeText(newNameInput);
  const cleanBranch = normalizeText(newBranchInput);
  if (!cleanBranch) throw new Error('Cabang Fastprint wajib dipilih.');
  if (!cleanName) throw new Error('Nama sales / observer wajib diisi.');
  if (cleanName.length < 2) throw new Error('Nama sales / observer minimal 2 karakter.');

  const duplicate = currentSales.some(
    (s) =>
      s.id !== salesItem.id &&
      normalizeKey(s.branchName) === normalizeKey(cleanBranch) &&
      normalizeKey(s.name) === normalizeKey(cleanName)
  );
  if (duplicate) {
    throw new Error(`Nama sales "${cleanName}" sudah terdaftar di cabang ${cleanBranch}.`);
  }

  if (syncMode === 'supabase' && supabaseConfigured && supabase) {
    const payload: Record<string, unknown> = { name: cleanName };
    if (detectedSalesBranchCol === 'branch_id') {
      const targetBranch = branches.find((b) => normalizeKey(b.name) === normalizeKey(cleanBranch));
      payload.branch_id = targetBranch?.id || null;
    } else {
      payload[detectedSalesBranchCol] = cleanBranch;
    }

    const { data, error } = await supabase
      .from('sales_observers')
      .update(payload)
      .eq('id', salesItem.id)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error(`Nama sales "${cleanName}" sudah terdaftar di cabang ${cleanBranch}.`);
      }
      if (isPermissionError(error)) {
        throw new Error('Izin edit sales di Supabase ditolak (RLS). Jalankan supabase/schema.sql di SQL Editor Supabase.');
      }
      throw new Error(error.message);
    }

    const branchIdToName = new Map(branches.map((b) => [b.id, b.name]));
    const updated = mapDbSales(data as DbSalesRow, branchIdToName);
    if (!updated.branchName) updated.branchName = cleanBranch;
    const next = currentSales
      .map((s) => (s.id === salesItem.id ? updated : s))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    localStorage.setItem(SALES_KEY, JSON.stringify(next));
    broadcastChange('sales');
    return { salesObservers: next, updated };
  }

  const updated: SalesObserverItem = {
    ...salesItem,
    name: cleanName,
    branchName: cleanBranch,
    updatedAt: new Date().toISOString(),
  };
  const next = currentSales
    .map((s) => (s.id === salesItem.id ? updated : s))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  saveLocalSales(next);
  return { salesObservers: next, updated };
}

export async function toggleSalesActiveRecord(
  salesItem: SalesObserverItem,
  nextActive: boolean,
  currentSales: SalesObserverItem[],
  syncMode: MasterSyncMode,
  branches: BranchItem[] = []
): Promise<SalesObserverItem[]> {
  if (syncMode === 'supabase' && supabaseConfigured && supabase && detectedSalesHasIsActive) {
    const { data, error } = await supabase
      .from('sales_observers')
      .update({ is_active: nextActive })
      .eq('id', salesItem.id)
      .select('*')
      .single();
    if (error) {
      if (isPermissionError(error)) {
        throw new Error('Izin ubah status sales di Supabase ditolak (RLS).');
      }
      throw new Error(error.message);
    }
    const branchIdToName = new Map(branches.map((b) => [b.id, b.name]));
    const updated = mapDbSales(data as DbSalesRow, branchIdToName);
    if (!updated.branchName) updated.branchName = salesItem.branchName;
    const next = currentSales
      .map((s) => (s.id === salesItem.id ? updated : s))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    localStorage.setItem(SALES_KEY, JSON.stringify(next));
    broadcastChange('sales');
    return next;
  }

  const next = currentSales
    .map((s) => (s.id === salesItem.id ? { ...s, isActive: nextActive, updatedAt: new Date().toISOString() } : s))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  saveLocalSales(next);
  return next;
}

export async function deleteSalesRecord(
  salesItem: SalesObserverItem,
  currentSales: SalesObserverItem[],
  syncMode: MasterSyncMode
): Promise<SalesObserverItem[]> {
  if (syncMode === 'supabase' && supabaseConfigured && supabase) {
    const { error } = await supabase.from('sales_observers').delete().eq('id', salesItem.id);
    if (error) {
      if (isPermissionError(error)) {
        throw new Error('Izin hapus sales di Supabase ditolak (RLS). Jalankan supabase/schema.sql di SQL Editor Supabase.');
      }
      throw new Error(error.message);
    }
    const next = currentSales.filter((s) => s.id !== salesItem.id);
    localStorage.setItem(SALES_KEY, JSON.stringify(next));
    broadcastChange('sales');
    return next;
  }

  const next = currentSales.filter((s) => s.id !== salesItem.id);
  saveLocalSales(next);
  return next;
}

export function mergeBranchesForImport(current: BranchItem[], incoming?: BranchItem[]): BranchItem[] {
  if (!Array.isArray(incoming) || !incoming.length) return ensureDefaultBranches(current);
  const byKey = new Map<string, BranchItem>();
  current.forEach((b) => byKey.set(normalizeKey(b.name), b));
  incoming.forEach((b) => {
    if (!b?.name) return;
    const key = normalizeKey(b.name);
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: b.id || crypto.randomUUID(),
        name: normalizeText(b.name),
        isDefault: Boolean(b.isDefault),
        isActive: b.isActive !== false,
        sortOrder: typeof b.sortOrder === 'number' ? b.sortOrder : 100,
      });
    }
  });
  return ensureDefaultBranches([...byKey.values()]);
}

export function mergeSalesForImport(current: SalesObserverItem[], incoming?: SalesObserverItem[]): SalesObserverItem[] {
  if (!Array.isArray(incoming) || !incoming.length) return current;
  const byKey = new Map<string, SalesObserverItem>();
  current.forEach((s) => byKey.set(`${normalizeKey(s.branchName)}::${normalizeKey(s.name)}`, s));
  incoming.forEach((s) => {
    if (!s?.name || !s?.branchName) return;
    const key = `${normalizeKey(s.branchName)}::${normalizeKey(s.name)}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        id: s.id || crypto.randomUUID(),
        name: normalizeText(s.name),
        branchName: normalizeText(s.branchName),
        isActive: s.isActive !== false,
      });
    }
  });
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'id'));
}
