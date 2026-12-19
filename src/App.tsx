import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Building2,
  Check,
  ClipboardList,
  Download,
  FileUp,
  LayoutDashboard,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { seedListings, productCatalog } from './data/seed';
import { supabaseConfigured } from './lib/supabase';
import {
  createBranchRecord,
  createSalesRecord,
  deleteBranchRecord,
  deleteSalesRecord,
  fetchMasterData,
  makeDefaultBranches,
  mergeBranchesForImport,
  mergeSalesForImport,
  normalizeKey,
  notifyObservationsChanged,
  saveLocalBranches,
  saveLocalSales,
  subscribeMasterData,
  toggleBranchActiveRecord,
  toggleSalesActiveRecord,
  updateBranchRecord,
  updateSalesRecord,
  type MasterSyncMode,
} from './lib/masterData';
import {
  BranchSalesManagerModal,
  type ManagerTab,
} from './components/BranchSalesManagerModal';
import type {
  Backup,
  BranchItem,
  Observation,
  SalesObserverItem,
} from './types';

const KEY = 'fastprint_scb_react_v1';
const nav = [
  { id: 'dash', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'master', label: 'Master Kompetitor', icon: Building2 },
  { id: 'form', label: 'Tambah Observasi', icon: Plus },
  { id: 'list', label: 'Data Observasi', icon: ClipboardList },
  { id: 'price', label: 'Analisis Harga', icon: BarChart3 },
  { id: 'gap', label: 'Gap Analysis', icon: Activity },
  { id: 'backup', label: 'Import / Export', icon: FileUp },
];
const categories = ['Sparepart', 'Tinta Printer', 'Stempel', 'Aksesoris', 'Mesin Stempel', 'Kertas'];
const emptyForm = (): Observation => ({ id: '', name: '', category: '', branch: '', sales: '', date: new Date().toISOString().slice(0, 10), score: '', categories: [], marketplaces: [], prices: [] });
const fields: [string, string, string?][] = [
  ['contact','Kontak kompetitor'],['sales','Nama sales / observer'],['city','Kota / lokasi kompetitor'],['address','Alamat / lokasi detail','textarea'],['method','Metode observasi'],['verify','Status verifikasi'],['social','Media sosial'],['links','Tautan toko / kanal online'],['activity','Aktivitas toko'],['age','Lama berjualan'],['onlineNotes','Catatan kanal online'],['chat','Kecepatan respons chat'],['politeness','Keramahan / sikap pelayanan'],['clarity','Kejelasan informasi produk'],['service','Konsistensi pelayanan antar-kanal'],['stock','Kejelasan informasi stok'],['serviceNotes','Catatan pelayanan awal','textarea'],['minimum','Minimum pembelian'],['payment','Metode pembayaran'],['shipping','Kecepatan / estimasi pengiriman'],['shippingCost','Biaya pengiriman / subsidi ongkir'],['promo','Program promo / diskon','textarea'],['loyalty','Program loyalitas / pelanggan tetap','textarea'],['returns','Kebijakan retur'],['complaints','Penanganan komplain'],['warranty','Garansi'],['afterSales','Layanan purna jual'],['rating','Rating publik'],['ratingSource','Sumber rating'],['info','Kelengkapan informasi toko'],['listing','Kelengkapan listing produk'],['positiveReviews','Ulasan positif','textarea'],['negativeReviews','Ulasan negatif','textarea'],['strengths','Kekuatan kompetitor','textarea'],['weaknesses','Kelemahan kompetitor','textarea'],['gaps','Gap / peluang Fastprint','textarea'],['recommendation','Rekomendasi tindak lanjut','textarea'],['notes','Catatan tambahan','textarea']
];
function load(): Backup { try { const v = JSON.parse(localStorage.getItem(KEY) || '{"items":[]}'); return { items: Array.isArray(v.items) ? v.items : [] }; } catch { return { items: [] }; } }
function save(items: Observation[]) { localStorage.setItem(KEY, JSON.stringify({ items })); notifyObservationsChanged(); }
function csvCell(v: unknown) { return `"${String(typeof v === 'object' ? JSON.stringify(v) : v ?? '').replaceAll('"','""')}"`; }

export default function App() {
  const [items, setItems] = useState<Observation[]>(load().items);
  const [tab, setTab] = useState('dash');
  const [search, setSearch] = useState('');
  const [market, setMarket] = useState('');
  const [obsSearch, setObsSearch] = useState('');
  const [obsBranchFilter, setObsBranchFilter] = useState('');
  const [form, setForm] = useState<Observation>(emptyForm());
  const [editing, setEditing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Master data cabang & sales/observer
  const [branches, setBranches] = useState<BranchItem[]>(() => makeDefaultBranches());
  const [salesObservers, setSalesObservers] = useState<SalesObserverItem[]>([]);
  const [syncMode, setSyncMode] = useState<MasterSyncMode>(supabaseConfigured ? 'supabase' : 'local');
  const [syncMessage, setSyncMessage] = useState<string | undefined>(undefined);

  // State inline tambah cabang & sales pada form
  const [showBranchAdder, setShowBranchAdder] = useState(false);
  const [inlineBranchName, setInlineBranchName] = useState('');
  const [inlineBranchErr, setInlineBranchErr] = useState('');
  const [branchNotice, setBranchNotice] = useState('');

  const [showSalesAdder, setShowSalesAdder] = useState(false);
  const [inlineSalesName, setInlineSalesName] = useState('');
  const [inlineSalesErr, setInlineSalesErr] = useState('');
  const [salesNotice, setSalesNotice] = useState('');

  const [masterBusy, setMasterBusy] = useState(false);

  // Modal kelola cabang & sales
  const [managerOpen, setManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<ManagerTab>('branches');
  const [managerBranchFilter, setManagerBranchFilter] = useState('');

  // Toast non-blocking
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const showToast = useCallback((text: string, error = false) => {
    setToast({ text, error });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshMaster = useCallback(async () => {
    const res = await fetchMasterData();
    setBranches(res.branches);
    setSalesObservers(res.salesObservers);
    setSyncMode(res.syncMode);
    setSyncMessage(res.syncMessage);
  }, []);

  useEffect(() => {
    void refreshMaster();
  }, [refreshMaster]);

  useEffect(() => {
    return subscribeMasterData(
      syncMode,
      () => { void refreshMaster(); },
      () => { setItems(load().items); }
    );
  }, [syncMode, refreshMaster]);

  const persist = (next: Observation[]) => { setItems(next); save(next); };
  const competitorCount = useMemo(() => new Set(items.map(x => x.name.trim().toLowerCase()).filter(Boolean)).size, [items]);
  const avgScore = items.filter(x => Number(x.score) > 0).length ? (items.reduce((a,x) => a + (Number(x.score) || 0), 0) / items.filter(x => Number(x.score) > 0).length).toFixed(1) : '—';
  const master = seedListings.filter(x => (!market || x.marketplace === market) && `${x.name} ${x.product} ${x.age}`.toLowerCase().includes(search.toLowerCase()));

  const filteredObservations = useMemo(() => {
    const q = normalizeKey(obsSearch);
    const bf = normalizeKey(obsBranchFilter);
    return items.filter((o) => {
      const matchBranch = !bf || normalizeKey(o.branch || '') === bf;
      const matchQuery = !q || normalizeKey(`${o.name} ${o.branch} ${o.sales || ''} ${o.category || ''} ${o.city || ''}`).includes(q);
      return matchBranch && matchQuery;
    });
  }, [items, obsSearch, obsBranchFilter]);

  const activeBranches = useMemo(() => branches.filter((b) => b.isActive), [branches]);
  const selectedBranchItem = useMemo(
    () => branches.find((b) => normalizeKey(b.name) === normalizeKey(form.branch || '')),
    [branches, form.branch]
  );

  // Pastikan cabang lama pada observasi yang sedang diedit tetap muncul
  const legacyBranchMissing = Boolean(
    form.branch && !activeBranches.some((b) => normalizeKey(b.name) === normalizeKey(form.branch))
  );
  const legacyBranchRecord = legacyBranchMissing
    ? branches.find((b) => normalizeKey(b.name) === normalizeKey(form.branch))
    : undefined;

  // Daftar sales untuk cabang yang sedang dipilih
  const branchSalesOptions = useMemo(() => {
    if (!form.branch) return [];
    const bk = normalizeKey(form.branch);
    return salesObservers.filter((s) => s.isActive && normalizeKey(s.branchName) === bk);
  }, [salesObservers, form.branch]);

  const currentSalesValue = String(form.sales || '');
  const legacySalesMissing = Boolean(
    currentSalesValue &&
      !branchSalesOptions.some((s) => normalizeKey(s.name) === normalizeKey(currentSalesValue))
  );
  const legacySalesRecord = legacySalesMissing
    ? salesObservers.find(
        (s) =>
          normalizeKey(s.name) === normalizeKey(currentSalesValue) &&
          (!form.branch || normalizeKey(s.branchName) === normalizeKey(form.branch))
      )
    : undefined;

  const branchFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    branches.forEach((b) => map.set(normalizeKey(b.name), b.name));
    items.forEach((o) => {
      if (o.branch && !map.has(normalizeKey(o.branch))) map.set(normalizeKey(o.branch), o.branch);
    });
    return [...map.values()];
  }, [branches, items]);

  const update = (k: string, v: unknown) => setForm(f => ({ ...f, [k]: v }));

  const resetInlineHelpers = () => {
    setShowBranchAdder(false);
    setInlineBranchName('');
    setInlineBranchErr('');
    setBranchNotice('');
    setShowSalesAdder(false);
    setInlineSalesName('');
    setInlineSalesErr('');
    setSalesNotice('');
  };

  const startNew = () => {
    setForm(emptyForm());
    setEditing(false);
    resetInlineHelpers();
    setTab('form');
  };

  const edit = (o: Observation) => {
    setForm({ ...o });
    setEditing(true);
    resetInlineHelpers();
    setTab('form');
  };

  const openManager = (initialTab: ManagerTab, branchFilter = '') => {
    setManagerTab(initialTab);
    setManagerBranchFilter(branchFilter);
    setManagerOpen(true);
  };

  const handleBranchChange = (nextBranch: string) => {
    setBranchNotice('');
    setSalesNotice('');
    setInlineSalesErr('');
    setForm((prev) => {
      const currentSales = String(prev.sales || '');
      if (!currentSales) return { ...prev, branch: nextBranch };
      const stillValid = salesObservers.some(
        (s) =>
          s.isActive &&
          normalizeKey(s.branchName) === normalizeKey(nextBranch) &&
          normalizeKey(s.name) === normalizeKey(currentSales)
      );
      if (!stillValid) {
        setSalesNotice(
          nextBranch
            ? `Pilihan sales direset karena "${currentSales}" tidak terdaftar di cabang ${nextBranch}.`
            : ''
        );
        return { ...prev, branch: nextBranch, sales: '' };
      }
      return { ...prev, branch: nextBranch };
    });
  };

  const handleAddBranch = async (name: string) => {
    const res = await createBranchRecord(name, branches, syncMode);
    setBranches(res.branches);
    return res.created;
  };

  const handleInlineAddBranch = async () => {
    setInlineBranchErr('');
    setBranchNotice('');
    setMasterBusy(true);
    try {
      const created = await handleAddBranch(inlineBranchName);
      handleBranchChange(created.name);
      setInlineBranchName('');
      setShowBranchAdder(false);
      setBranchNotice(`Cabang "${created.name}" berhasil ditambahkan dan dipilih.`);
      showToast(`Cabang "${created.name}" ditambahkan.`);
    } catch (err) {
      setInlineBranchErr(err instanceof Error ? err.message : 'Gagal menambahkan cabang.');
    } finally {
      setMasterBusy(false);
    }
  };

  const handleAddSales = async (name: string, branchName: string) => {
    const res = await createSalesRecord(name, branchName, salesObservers, syncMode, branches);
    setSalesObservers(res.salesObservers);
    return res.created;
  };

  const handleInlineAddSales = async () => {
    setInlineSalesErr('');
    setSalesNotice('');
    if (!form.branch) {
      setInlineSalesErr('Pilih cabang Fastprint terlebih dahulu.');
      return;
    }
    setMasterBusy(true);
    try {
      const created = await handleAddSales(inlineSalesName, form.branch);
      update('sales', created.name);
      setInlineSalesName('');
      setShowSalesAdder(false);
      setSalesNotice(`Sales "${created.name}" ditambahkan untuk cabang ${form.branch}.`);
      showToast(`Sales "${created.name}" ditambahkan.`);
    } catch (err) {
      setInlineSalesErr(err instanceof Error ? err.message : 'Gagal menambahkan sales.');
    } finally {
      setMasterBusy(false);
    }
  };

  const handleRenameBranch = async (branch: BranchItem, newName: string, updateObservations: boolean) => {
    const oldName = branch.name;
    const res = await updateBranchRecord(branch, newName, branches, salesObservers, syncMode);
    setBranches(res.branches);
    setSalesObservers(res.salesObservers);

    if (updateObservations && normalizeKey(oldName) !== normalizeKey(res.updated.name)) {
      const nextItems = items.map((o) =>
        normalizeKey(o.branch || '') === normalizeKey(oldName) ? { ...o, branch: res.updated.name } : o
      );
      persist(nextItems);
    }
    if (normalizeKey(form.branch || '') === normalizeKey(oldName)) {
      setForm((prev) => ({ ...prev, branch: res.updated.name }));
    }
    showToast(`Cabang diperbarui menjadi "${res.updated.name}".`);
  };

  const handleToggleBranchActive = async (branch: BranchItem, nextActive: boolean) => {
    const next = await toggleBranchActiveRecord(branch, nextActive, branches, syncMode);
    setBranches(next);
    showToast(nextActive ? `Cabang "${branch.name}" diaktifkan.` : `Cabang "${branch.name}" dinonaktifkan.`);
  };

  const handleDeleteBranch = async (branch: BranchItem) => {
    const next = await deleteBranchRecord(branch, branches, syncMode);
    setBranches(next);
    if (normalizeKey(form.branch || '') === normalizeKey(branch.name)) {
      setForm((prev) => ({ ...prev, branch: '', sales: '' }));
    }
    showToast(`Cabang "${branch.name}" dihapus.`);
  };

  const handleUpdateSales = async (
    item: SalesObserverItem,
    newName: string,
    newBranchName: string,
    updateObservations: boolean
  ) => {
    const oldName = item.name;
    const oldBranch = item.branchName;
    const res = await updateSalesRecord(item, newName, newBranchName, salesObservers, syncMode, branches);
    setSalesObservers(res.salesObservers);

    if (
      updateObservations &&
      (normalizeKey(oldName) !== normalizeKey(res.updated.name) ||
        normalizeKey(oldBranch) !== normalizeKey(res.updated.branchName))
    ) {
      const nextItems = items.map((o) => {
        if (
          normalizeKey(String(o.sales || '')) === normalizeKey(oldName) &&
          normalizeKey(o.branch || '') === normalizeKey(oldBranch)
        ) {
          return { ...o, sales: res.updated.name };
        }
        return o;
      });
      persist(nextItems);
    }
    if (
      normalizeKey(String(form.sales || '')) === normalizeKey(oldName) &&
      normalizeKey(form.branch || '') === normalizeKey(oldBranch)
    ) {
      setForm((prev) => ({ ...prev, sales: res.updated.name }));
    }
    showToast(`Data sales "${res.updated.name}" diperbarui.`);
  };

  const handleToggleSalesActive = async (item: SalesObserverItem, nextActive: boolean) => {
    const next = await toggleSalesActiveRecord(item, nextActive, salesObservers, syncMode, branches);
    setSalesObservers(next);
    showToast(nextActive ? `Sales "${item.name}" diaktifkan.` : `Sales "${item.name}" dinonaktifkan.`);
  };

  const handleDeleteSales = async (item: SalesObserverItem) => {
    const next = await deleteSalesRecord(item, salesObservers, syncMode);
    setSalesObservers(next);
    if (
      normalizeKey(String(form.sales || '')) === normalizeKey(item.name) &&
      normalizeKey(form.branch || '') === normalizeKey(item.branchName)
    ) {
      setForm((prev) => ({ ...prev, sales: '' }));
    }
    showToast(`Sales "${item.name}" dihapus.`);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.branch.trim() || !form.date) return;
    const record = { ...form, id: form.id || crypto.randomUUID() };
    persist(editing ? items.map(x => x.id === record.id ? record : x) : [record, ...items]);
    showToast(editing ? 'Perubahan observasi disimpan.' : 'Observasi baru berhasil disimpan.');
    setTab('list');
  };

  const remove = (id: string) => { if (confirm('Hapus observasi ini?')) persist(items.filter(x => x.id !== id)); };
  const exportJson = () => download('backup-sales-competitor-benchmarking-react.json', JSON.stringify({ items, branches, salesObservers }, null, 2), 'application/json');
  const exportCsv = () => { const cols = ['name','category','contact','branch','sales','city','address','date','method','verify','categories','marketplaces','score','prices', ...fields.map(x => x[0])]; const csv = '\ufeff' + [cols.join(','), ...items.map(o => cols.map(k => csvCell(o[k])).join(','))].join('\n'); download('data-observasi-competitor.csv', csv, 'text/csv;charset=utf-8'); };
  const importJson = async (file?: File) => {
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (!Array.isArray(raw.items)) throw new Error('Format backup tidak sesuai.');
      const map = new Map(items.map(x => [x.id, x]));
      raw.items.forEach((x: Observation) => map.set(x.id || crypto.randomUUID(), { ...x, id: x.id || crypto.randomUUID() }));
      persist([...map.values()]);

      // Gabungkan cabang & sales jika ada pada file backup (backward-compatible)
      if (Array.isArray(raw.branches) && raw.branches.length > 0) {
        if (syncMode === 'supabase') {
          let nextBranches = branches;
          for (const b of raw.branches as BranchItem[]) {
            if (!b?.name || nextBranches.some((x) => normalizeKey(x.name) === normalizeKey(b.name))) continue;
            try {
              const res = await createBranchRecord(b.name, nextBranches, syncMode);
              nextBranches = res.branches;
            } catch {
              // Abaikan duplikat / baris tidak valid
            }
          }
          setBranches(nextBranches);
        } else {
          const mergedBranches = mergeBranchesForImport(branches, raw.branches);
          setBranches(mergedBranches);
          saveLocalBranches(mergedBranches);
        }
      }
      if (Array.isArray(raw.salesObservers) && raw.salesObservers.length > 0) {
        if (syncMode === 'supabase') {
          let nextSales = salesObservers;
          for (const s of raw.salesObservers as SalesObserverItem[]) {
            if (
              !s?.name ||
              !s?.branchName ||
              nextSales.some(
                (x) =>
                  normalizeKey(x.branchName) === normalizeKey(s.branchName) &&
                  normalizeKey(x.name) === normalizeKey(s.name)
              )
            ) {
              continue;
            }
            try {
              const res = await createSalesRecord(s.name, s.branchName, nextSales, syncMode);
              nextSales = res.salesObservers;
            } catch {
              // Abaikan duplikat / baris tidak valid
            }
          }
          setSalesObservers(nextSales);
        } else {
          const mergedSales = mergeSalesForImport(salesObservers, raw.salesObservers);
          setSalesObservers(mergedSales);
          saveLocalSales(mergedSales);
        }
      }
      alert('Import selesai. Data dengan ID sama diperbarui; data lain dipertahankan.');
    } catch (e) {
      alert('Import gagal: ' + (e instanceof Error ? e.message : 'File tidak valid'));
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const connectionLabel =
    syncMode === 'supabase'
      ? 'Supabase Realtime aktif'
      : syncMode === 'partial_rls'
      ? 'Cabang Supabase aktif • sales perlu izin RLS'
      : syncMode === 'schema_missing'
      ? 'Supabase terhubung • jalankan schema.sql'
      : supabaseConfigured
      ? 'Supabase env tersedia'
      : 'Mode lokal / Supabase belum dikonfigurasi';

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark">F</div><div><b>FASTPRINT</b><small>Sales Intelligence</small></div></div><div className="side-label">WORKSPACE</div><nav>{nav.map(n => { const Icon = n.icon; return <button key={n.id} className={tab === n.id ? 'nav-item active' : 'nav-item'} onClick={() => n.id === 'form' ? startNew() : setTab(n.id)}><Icon size={18}/><span>{n.label}</span></button>; })}</nav><div className="sidebar-foot"><ShieldCheck size={16}/><span>Internal benchmarking</span></div></aside>
    <main className="main"><header className="topbar"><div><span className="eyebrow">FASTPRINT / SALES INTELLIGENCE</span><h1>{nav.find(n => n.id === tab)?.label || 'Dashboard'}</h1></div><div className="top-actions"><span className={syncMode === 'supabase' || syncMode === 'partial_rls' ? 'connection connected' : 'connection'}><i/> {connectionLabel}</span><button className="btn primary" onClick={startNew}><Plus size={16}/> Observasi baru</button></div></header>
    {syncMode !== 'supabase' && <div className="notice"><b>Catatan koneksi Supabase:</b> {syncMode === 'partial_rls' ? <>tabel <code>public.branches</code> sudah terhubung langsung ke Supabase (termasuk cabang tambahan seperti Semarang), namun tabel <code>public.sales_observers</code> masih dibatasi izin RLS (<code>permission denied</code>). Jalankan file <code>supabase/schema.sql</code> di SQL Editor Supabase agar daftar sales juga tersinkronisasi real-time lintas pengguna.</> : syncMode === 'schema_missing' ? <>tabel <code>public.branches</code> / <code>public.sales_observers</code> belum ditemukan di Supabase. Jalankan file <code>supabase/schema.sql</code> pada SQL Editor Supabase Anda.</> : <>tampilan React sudah disiapkan, tetapi koneksi Supabase belum aktif. Saat ini data disimpan lokal di browser (sinkron real-time antar-tab).</>}</div>}
    {tab === 'dash' && <><div className="welcome"><div><span className="eyebrow light">OVERVIEW</span><h2>Sales Competitor Benchmarking</h2><p>Pantau kompetitor, bandingkan harga, dan temukan peluang untuk setiap cabang.</p></div><div className="welcome-icon"><BarChart3 size={44}/></div></div><div className="metric-grid"><Metric label="Kompetitor terobservasi" value={competitorCount} icon={<Building2/>}/><Metric label="Listing marketplace" value={seedListings.length} icon={<Tags/>}/><Metric label="Observasi sales" value={items.length} icon={<ClipboardList/>}/><Metric label="Produk katalog" value={productCatalog.length} icon={<Boxes/>}/><Metric label="Rata-rata skor" value={avgScore === '—' ? '—' : `${avgScore}/3`} icon={<Activity/>}/></div><section className="panel"><div className="panel-head"><div><h3>Observasi terbaru</h3><p>Catatan kompetitor yang terakhir dimasukkan.</p></div><button className="btn ghost" onClick={() => setTab('list')}>Lihat semua</button></div><ObservationTable items={items.slice(0,6)} onEdit={edit} onDelete={remove}/></section><section className="panel"><div className="panel-head"><div><h3>Data awal dari Excel</h3><p>Master listing marketplace yang tertanam di HTML v2.</p></div></div><p className="muted">{seedListings.length} listing kompetitor dan {productCatalog.length} produk katalog berhasil dipertahankan dari versi v2.</p></section></>}
    {tab === 'master' && <section className="panel"><div className="panel-head"><div><h3>Master Kompetitor & Listing Marketplace</h3><p>Data listing marketplace dari file HTML v2.</p></div><span className="count-pill">{master.length} listing</span></div><div className="toolbar"><div className="searchbox"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari nama toko atau produk"/></div><select value={market} onChange={e=>setMarket(e.target.value)}><option value="">Semua marketplace</option>{['Shopee','Tokopedia','Lazada','TikTok Shop'].map(x=><option key={x}>{x}</option>)}</select></div><div className="table-wrap"><table><thead><tr><th>Kompetitor</th><th>Produk</th><th>Lama berjualan</th><th>Marketplace</th><th>Link</th></tr></thead><tbody>{master.map((x,i)=><tr key={i}><td><b>{x.name}</b></td><td>{x.product}</td><td>{x.age}</td><td><span className="tag">{x.marketplace}</span></td><td><a href={x.link} target="_blank" rel="noreferrer">Buka listing ↗</a></td></tr>)}</tbody></table></div></section>}
    {tab === 'form' && <section className="panel"><div className="panel-head"><div><h3>{editing ? 'Edit Observasi Kompetitor' : 'Tambah Observasi Kompetitor'}</h3><p>Isi hasil pengamatan secara berurutan. Kolom wajib ditandai *.</p></div></div><form onSubmit={submit}><FormSection title="1. Identitas kompetitor & observasi"><div className="form-grid">
      <Field label="Nama kompetitor *"><input required value={form.name} onChange={e=>update('name',e.target.value)} list="competitors"/><datalist id="competitors">{[...new Set(seedListings.map(x=>x.name))].map(n=><option key={n} value={n}/>)}</datalist></Field>
      <Field label="Kategori usaha *"><select required value={form.category} onChange={e=>update('category',e.target.value)}><option value="">Pilih kategori</option>{['Retail','Grosir','Reseller'].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="Kontak kompetitor"><input value={String(form.contact||'')} onChange={e=>update('contact',e.target.value)}/></Field>

      {/* Cabang Fastprint Dropdown + Tambah & Kelola */}
      <div className="field-block">
        <div className="field-head-row">
          <label htmlFor="branch-select">Cabang Fastprint *</label>
          <div className="field-inline-actions">
            <button
              type="button"
              className="link-action"
              onClick={() => {
                setShowBranchAdder((v) => !v);
                setInlineBranchErr('');
                setBranchNotice('');
              }}
            >
              <Plus size={12} /> Tambah Cabang
            </button>
          </div>
        </div>
        <div className="select-with-action">
          <select
            id="branch-select"
            required
            value={form.branch}
            onChange={(e) => handleBranchChange(e.target.value)}
          >
            <option value="">Pilih cabang Fastprint</option>
            {activeBranches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
            {legacyBranchMissing && (
              <option value={form.branch}>
                {form.branch} {legacyBranchRecord && !legacyBranchRecord.isActive ? '(Nonaktif)' : '(Riwayat)'}
              </option>
            )}
          </select>
          <button
            type="button"
            className={
              selectedBranchItem?.isDefault
                ? 'select-action-btn locked'
                : 'select-action-btn danger-hover'
            }
            title={
              selectedBranchItem?.isDefault
                ? 'Cabang bawaan dilindungi — klik untuk kelola daftar cabang'
                : 'Kelola / hapus cabang'
            }
            aria-label="Kelola atau hapus cabang"
            onClick={() => openManager('branches')}
          >
            {selectedBranchItem?.isDefault ? <Lock size={15} /> : <Trash2 size={15} />}
          </button>
        </div>
        {showBranchAdder && (
          <div className="inline-adder">
            <div className="inline-adder-meta">Tambah cabang Fastprint baru (tersimpan permanen):</div>
            <div className="inline-adder-row">
              <input
                value={inlineBranchName}
                onChange={(e) => {
                  setInlineBranchName(e.target.value);
                  setInlineBranchErr('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleInlineAddBranch();
                  } else if (e.key === 'Escape') {
                    setShowBranchAdder(false);
                  }
                }}
                placeholder="Contoh: Semarang / Denpasar"
                aria-label="Nama cabang baru"
                autoFocus
              />
              <button
                type="button"
                className="btn tiny primary"
                disabled={masterBusy || !inlineBranchName.trim()}
                onClick={() => void handleInlineAddBranch()}
              >
                <Check size={13} /> Simpan
              </button>
              <button
                type="button"
                className="btn tiny"
                onClick={() => {
                  setShowBranchAdder(false);
                  setInlineBranchErr('');
                }}
              >
                Batal
              </button>
            </div>
            {inlineBranchErr && <span className="field-hint error">{inlineBranchErr}</span>}
          </div>
        )}
        {branchNotice && <span className="field-hint success">{branchNotice}</span>}
      </div>

      {/* Nama Sales / Observer Dropdown (terhubung ke Cabang Fastprint) */}
      <div className="field-block">
        <div className="field-head-row">
          <label htmlFor="sales-select">Nama sales / observer</label>
          <div className="field-inline-actions">
            <button
              type="button"
              className="link-action"
              onClick={() => {
                if (!form.branch) {
                  setSalesNotice('Pilih cabang Fastprint terlebih dahulu sebelum menambah sales.');
                  return;
                }
                setShowSalesAdder((v) => !v);
                setInlineSalesErr('');
                setSalesNotice('');
              }}
            >
              <Plus size={12} /> Tambah Sales
            </button>
          </div>
        </div>
        <div className="select-with-action">
          <select
            id="sales-select"
            value={currentSalesValue}
            disabled={!form.branch && !legacySalesMissing}
            onChange={(e) => {
              setSalesNotice('');
              update('sales', e.target.value);
            }}
          >
            <option value="">
              {!form.branch
                ? 'Pilih cabang terlebih dahulu'
                : branchSalesOptions.length
                ? 'Pilih nama sales / observer'
                : 'Belum ada sales di cabang ini'}
            </option>
            {branchSalesOptions.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
            {legacySalesMissing && (
              <option value={currentSalesValue}>
                {currentSalesValue} {legacySalesRecord && !legacySalesRecord.isActive ? '(Nonaktif)' : '(Riwayat)'}
              </option>
            )}
          </select>
          <button
            type="button"
            className="select-action-btn danger-hover"
            title="Kelola, edit, nonaktifkan, atau hapus nama sales"
            aria-label="Kelola atau hapus nama sales"
            onClick={() => openManager('sales', form.branch || '')}
          >
            <Trash2 size={15} />
          </button>
        </div>
        {showSalesAdder && form.branch && (
          <div className="inline-adder">
            <div className="inline-adder-meta">
              Tambah sales baru untuk cabang <b>{form.branch}</b>:
            </div>
            <div className="inline-adder-row">
              <input
                value={inlineSalesName}
                onChange={(e) => {
                  setInlineSalesName(e.target.value);
                  setInlineSalesErr('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleInlineAddSales();
                  } else if (e.key === 'Escape') {
                    setShowSalesAdder(false);
                  }
                }}
                placeholder="Nama lengkap sales / observer"
                aria-label="Nama sales atau observer baru"
                autoFocus
              />
              <button
                type="button"
                className="btn tiny primary"
                disabled={masterBusy || !inlineSalesName.trim()}
                onClick={() => void handleInlineAddSales()}
              >
                <Check size={13} /> Simpan
              </button>
              <button
                type="button"
                className="btn tiny"
                onClick={() => {
                  setShowSalesAdder(false);
                  setInlineSalesErr('');
                }}
              >
                Batal
              </button>
            </div>
            {inlineSalesErr && <span className="field-hint error">{inlineSalesErr}</span>}
          </div>
        )}
        {salesNotice && <span className={salesNotice.includes('terlebih dahulu') ? 'field-hint error' : 'field-hint success'}>{salesNotice}</span>}
      </div>

      <Field label="Kota / lokasi kompetitor"><input value={String(form.city||'')} onChange={e=>update('city',e.target.value)}/></Field>
      <Field label="Alamat / lokasi detail" wide><textarea value={String(form.address||'')} onChange={e=>update('address',e.target.value)}/></Field>
      <Field label="Tanggal observasi *"><input type="date" required value={form.date} onChange={e=>update('date',e.target.value)}/></Field>
      <Field label="Metode observasi"><select value={String(form.method||'')} onChange={e=>update('method',e.target.value)}><option value="">Pilih metode</option>{['Kunjungan langsung','Marketplace / online','Telepon / chat','Gabungan'].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="Status verifikasi"><select value={String(form.verify||'Belum diverifikasi')} onChange={e=>update('verify',e.target.value)}>{['Belum diverifikasi','Sudah diverifikasi','Perlu pengecekan ulang'].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="Kategori produk (bisa pilih beberapa)" wide><div className="check-row">{categories.map(c=><label key={c}><input type="checkbox" checked={(form.categories||[]).includes(c)} onChange={e=>update('categories',e.target.checked?[...(form.categories||[]),c]:(form.categories||[]).filter(x=>x!==c))}/>{c}</label>)}</div></Field>
      <Field label="Marketplace yang digunakan" wide><div className="check-row">{['Shopee','Tokopedia','Lazada','TikTok Shop'].map(c=><label key={c}><input type="checkbox" checked={(form.marketplaces||[]).includes(c)} onChange={e=>update('marketplaces',e.target.checked?[...(form.marketplaces||[]),c]:(form.marketplaces||[]).filter(x=>x!==c))}/>{c}</label>)}</div></Field>
    </div></FormSection>
      <FormSection title="2. Aktivitas & kanal penjualan"><div className="form-grid">{fields.slice(6,11).map(([k,l,t])=><Field key={k} label={l} wide={t==='textarea'}>{t==='textarea'?<textarea value={String(form[k]||'')} onChange={e=>update(k,e.target.value)}/>:<input value={String(form[k]||'')} onChange={e=>update(k,e.target.value)}/>}</Field>)}</div></FormSection>
      <FormSection title="3. Produk & perbandingan harga"><p className="muted">Pilih produk katalog atau tulis nama produk. Masukkan harga jika tersedia.</p>{(form.prices||[]).map((p,i)=><div className="price-row" key={i}><input aria-label="Nama produk" placeholder="Nama produk" value={p.name} onChange={e=>update('prices',(form.prices||[]).map((x,j)=>j===i?{...x,name:e.target.value}:x))}/><select aria-label="Kategori produk" value={p.cat} onChange={e=>update('prices',(form.prices||[]).map((x,j)=>j===i?{...x,cat:e.target.value}:x))}>{categories.map(c=><option key={c}>{c}</option>)}</select>{(['offline','shopee','tokopedia','lazada','tiktok'] as const).map(k=><input key={k} type="number" min="0" aria-label={k} placeholder={k==='offline'?'Offline':k} value={p[k]??''} onChange={e=>update('prices',(form.prices||[]).map((x,j)=>j===i?{...x,[k]:e.target.value===''?'':Number(e.target.value)}:x))}/>)}<button type="button" className="icon-btn danger" onClick={()=>update('prices',(form.prices||[]).filter((_,j)=>j!==i))}><Trash2 size={16}/></button></div>)}<button type="button" className="btn ghost" onClick={()=>update('prices',[...(form.prices||[]),{name:'',cat:categories[0]}])}><Plus size={15}/> Tambah produk / harga</button><div className="catalog-picks"><b>Produk katalog:</b>{productCatalog.slice(0,12).map(p=><button type="button" key={p} className="tag-button" onClick={()=>update('prices',[...(form.prices||[]),{name:p,cat:categories[0]}])}>{p}</button>)}</div></FormSection>
      <FormSection title="4–8. Pelayanan, transaksi, reputasi & rekomendasi"><div className="form-grid">{fields.slice(11).map(([k,l,t])=><Field key={k} label={l} wide={t==='textarea'}>{t==='textarea'?<textarea value={String(form[k]||'')} onChange={e=>update(k,e.target.value)}/>:<input value={String(form[k]||'')} onChange={e=>update(k,e.target.value)}/>}</Field>)}<Field label="Skor keseluruhan (1–3)"><select value={String(form.score||'')} onChange={e=>update('score',e.target.value===''?'':Number(e.target.value))}><option value="">Belum dinilai</option><option value="1">1 — Kurang</option><option value="2">2 — Cukup</option><option value="3">3 — Baik</option></select></Field></div></FormSection><div className="form-actions"><button type="button" className="btn ghost" onClick={()=>setTab('list')}>Batal</button><button className="btn primary" type="submit">{editing?'Simpan perubahan':'Simpan observasi'}</button></div></form></section>}
    {tab === 'list' && <section className="panel"><div className="panel-head"><div><h3>Data Observasi</h3><p>Daftar seluruh observasi yang tersimpan pada browser ini.</p></div><button className="btn primary" onClick={startNew}><Plus size={15}/> Tambah observasi</button></div><div className="toolbar"><div className="searchbox"><Search size={17}/><input value={obsSearch} onChange={e=>setObsSearch(e.target.value)} placeholder="Cari kompetitor, sales, cabang, atau kota"/></div><select value={obsBranchFilter} onChange={e=>setObsBranchFilter(e.target.value)} aria-label="Filter cabang observasi"><option value="">Semua cabang</option>{branchFilterOptions.map(b=><option key={b} value={b}>{b}</option>)}</select></div><ObservationTable items={filteredObservations} onEdit={edit} onDelete={remove}/></section>}
    {tab === 'price' && <section className="panel"><div className="panel-head"><div><h3>Analisis Harga</h3><p>Perbandingan harga offline dan marketplace dari data observasi.</p></div></div><div className="table-wrap"><table><thead><tr><th>Kompetitor</th><th>Produk</th><th>Offline</th><th>Shopee</th><th>Tokopedia</th><th>Lazada</th><th>TikTok</th></tr></thead><tbody>{items.flatMap(o=>(o.prices||[]).map((p,i)=><tr key={`${o.id}-${i}`}><td>{o.name}</td><td>{p.name}</td>{(['offline','shopee','tokopedia','lazada','tiktok'] as const).map(k=><td key={k}>{p[k] ? `Rp ${Number(p[k]).toLocaleString('id-ID')}` : '—'}</td>)}</tr>))}</tbody></table>{items.every(o=>!(o.prices||[]).length)&&<Empty text="Belum ada data harga. Tambahkan harga melalui menu Tambah Observasi."/>}</div></section>}
    {tab === 'gap' && <section className="panel"><div className="panel-head"><div><h3>Gap Analysis</h3><p>Rangkuman peluang berdasarkan catatan observasi kompetitor.</p></div></div><div className="table-wrap"><table><thead><tr><th>Kompetitor</th><th>Cabang</th><th>Gap / peluang</th><th>Rekomendasi</th><th>Skor</th></tr></thead><tbody>{items.map(o=><tr key={o.id}><td>{o.name}</td><td>{o.branch}</td><td>{String(o.gaps||'—')}</td><td>{String(o.recommendation||'—')}</td><td><span className="tag">{o.score||'—'}</span></td></tr>)}</tbody></table>{!items.length&&<Empty text="Belum ada observasi untuk dianalisis."/>}</div></section>}
    {tab === 'backup' && <section className="panel"><div className="panel-head"><div><h3>Import / Export</h3><p>Cadangkan data observasi dan harga, atau pulihkan dari backup JSON.</p></div></div><div className="backup-grid"><div className="backup-card"><Download/><h4>Export Backup JSON</h4><p>Menyimpan seluruh observasi, harga, daftar cabang, dan nama sales ke satu file JSON.</p><button className="btn primary" onClick={exportJson}>Export Backup JSON</button></div><div className="backup-card"><Upload/><h4>Import Backup JSON</h4><p>Data akan digabung berdasarkan ID. Buat backup terlebih dahulu sebelum import.</p><input ref={fileRef} type="file" accept=".json,application/json" onChange={e=>importJson(e.target.files?.[0])}/></div><div className="backup-card"><Download/><h4>Export CSV</h4><p>Membuka data observasi di Excel atau spreadsheet.</p><button className="btn ghost" onClick={exportCsv}>Export Data Observasi CSV</button></div></div><div className="notice">Master listing marketplace dan katalog produk dari HTML v2 tetap tertanam di aplikasi. File backup lama yang hanya berisi observasi tetap dapat diimport tanpa kendala.</div></section>}
    <footer>Fastprint • Sales Competitor Benchmarking <span>React + TypeScript migration preview</span></footer></main>

    <BranchSalesManagerModal
      open={managerOpen}
      initialTab={managerTab}
      initialBranchFilter={managerBranchFilter}
      branches={branches}
      salesObservers={salesObservers}
      observations={items}
      syncMode={syncMode}
      syncMessage={syncMessage}
      onClose={() => setManagerOpen(false)}
      onAddBranch={async (name) => { await handleAddBranch(name); }}
      onRenameBranch={handleRenameBranch}
      onToggleBranchActive={handleToggleBranchActive}
      onDeleteBranch={handleDeleteBranch}
      onAddSales={async (name, branchName) => { await handleAddSales(name, branchName); }}
      onUpdateSales={handleUpdateSales}
      onToggleSalesActive={handleToggleSalesActive}
      onDeleteSales={handleDeleteSales}
    />

    {toast && (
      <div className={toast.error ? 'toast-banner error' : 'toast-banner'} role="status">
        <span>{toast.text}</span>
        <button type="button" onClick={() => setToast(null)} aria-label="Tutup notifikasi">
          <X size={14} />
        </button>
      </div>
    )}
  </div>;
}
function download(name: string, content: string, type: string) { const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); }
function Metric({label,value,icon}:{label:string;value:string|number;icon:React.ReactNode}) { return <div className="metric-card"><div className="metric-icon">{icon}</div><span>{label}</span><strong>{value}</strong></div>; }
function Field({label,children,wide=false}:{label:string;children:React.ReactNode;wide?:boolean}) { return <label className={wide?'field wide':'field'}><span>{label}</span>{children}</label>; }
function FormSection({title,children}:{title:string;children:React.ReactNode}) { return <section className="form-section"><h4>{title}</h4>{children}</section>; }
function Empty({text}:{text:string}) { return <div className="empty">{text}</div>; }
function ObservationTable({items,onEdit,onDelete}:{items:Observation[];onEdit:(o:Observation)=>void;onDelete:(id:string)=>void}) { return <div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Kompetitor</th><th>Cabang</th><th>Kategori</th><th>Skor</th><th>Aksi</th></tr></thead><tbody>{items.map(o=><tr key={o.id}><td>{o.date||'—'}</td><td><b>{o.name}</b></td><td>{o.branch}</td><td>{o.category||'—'}</td><td><span className="tag">{o.score||'—'}</span></td><td><div className="row-actions"><button className="btn tiny" onClick={()=>onEdit(o)}>Edit</button><button className="icon-btn danger" onClick={()=>onDelete(o.id)} aria-label="Hapus"><Trash2 size={15}/></button></div></td></tr>)}</tbody></table>{!items.length&&<Empty text="Belum ada observasi sales. Tambahkan observasi pertama untuk mulai mengisi dashboard."/>}</div>; }
