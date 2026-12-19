import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Lock,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { BranchItem, Observation, SalesObserverItem } from '../types';
import {
  countBranchUsage,
  countSalesUsage,
  normalizeKey,
  type MasterSyncMode,
} from '../lib/masterData';

export type ManagerTab = 'branches' | 'sales';

type Props = {
  open: boolean;
  initialTab: ManagerTab;
  initialBranchFilter?: string;
  branches: BranchItem[];
  salesObservers: SalesObserverItem[];
  observations: Observation[];
  syncMode: MasterSyncMode;
  syncMessage?: string;
  onClose: () => void;
  onAddBranch: (name: string) => Promise<void>;
  onRenameBranch: (branch: BranchItem, newName: string, updateObservations: boolean) => Promise<void>;
  onToggleBranchActive: (branch: BranchItem, nextActive: boolean) => Promise<void>;
  onDeleteBranch: (branch: BranchItem) => Promise<void>;
  onAddSales: (name: string, branchName: string) => Promise<void>;
  onUpdateSales: (
    item: SalesObserverItem,
    newName: string,
    newBranchName: string,
    updateObservations: boolean
  ) => Promise<void>;
  onToggleSalesActive: (item: SalesObserverItem, nextActive: boolean) => Promise<void>;
  onDeleteSales: (item: SalesObserverItem) => Promise<void>;
};

export function BranchSalesManagerModal({
  open,
  initialTab,
  initialBranchFilter = '',
  branches,
  salesObservers,
  observations,
  syncMode,
  syncMessage,
  onClose,
  onAddBranch,
  onRenameBranch,
  onToggleBranchActive,
  onDeleteBranch,
  onAddSales,
  onUpdateSales,
  onToggleSalesActive,
  onDeleteSales,
}: Props) {
  const [activeTab, setActiveTab] = useState<ManagerTab>(initialTab);
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState(initialBranchFilter);

  const [newBranchName, setNewBranchName] = useState('');
  const [newSalesName, setNewSalesName] = useState('');
  const [newSalesBranch, setNewSalesBranch] = useState('');

  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editingBranchName, setEditingBranchName] = useState('');
  const [syncBranchHistory, setSyncBranchHistory] = useState(true);

  const [editingSalesId, setEditingSalesId] = useState<string | null>(null);
  const [editingSalesName, setEditingSalesName] = useState('');
  const [editingSalesBranch, setEditingSalesBranch] = useState('');
  const [syncSalesHistory, setSyncSalesHistory] = useState(true);

  const [confirmDelete, setConfirmDelete] = useState<
    | { type: 'branch'; item: BranchItem }
    | { type: 'sales'; item: SalesObserverItem }
    | null
  >(null);

  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  const activeBranches = useMemo(() => branches.filter((b) => b.isActive), [branches]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setBranchFilter(initialBranchFilter);
    setNewSalesBranch(initialBranchFilter || activeBranches[0]?.name || '');
    setError('');
    setFeedback('');
    setConfirmDelete(null);
    setEditingBranchId(null);
    setEditingSalesId(null);
    setSearch('');
  }, [open, initialTab, initialBranchFilter, activeBranches]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const filteredBranches = branches.filter((b) =>
    normalizeKey(b.name).includes(normalizeKey(search))
  );

  const filteredSales = salesObservers.filter((s) => {
    const matchBranch = !branchFilter || normalizeKey(s.branchName) === normalizeKey(branchFilter);
    const matchQuery =
      !search.trim() ||
      normalizeKey(s.name).includes(normalizeKey(search)) ||
      normalizeKey(s.branchName).includes(normalizeKey(search));
    return matchBranch && matchQuery;
  });

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await onAddBranch(newBranchName);
      setFeedback(`Cabang "${newBranchName.trim()}" berhasil ditambahkan.`);
      setNewBranchName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan cabang.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBranchEdit = async (branch: BranchItem) => {
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await onRenameBranch(branch, editingBranchName, syncBranchHistory);
      setEditingBranchId(null);
      setFeedback(`Nama cabang berhasil diperbarui.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui cabang.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBranch = async (branch: BranchItem) => {
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await onToggleBranchActive(branch, !branch.isActive);
      setFeedback(
        !branch.isActive
          ? `Cabang "${branch.name}" diaktifkan kembali.`
          : `Cabang "${branch.name}" dinonaktifkan. Riwayat observasi tetap aman.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status cabang.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSales = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await onAddSales(newSalesName, newSalesBranch);
      setFeedback(`Sales "${newSalesName.trim()}" ditambahkan ke cabang ${newSalesBranch}.`);
      setNewSalesName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan nama sales.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSalesEdit = async (item: SalesObserverItem) => {
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await onUpdateSales(item, editingSalesName, editingSalesBranch, syncSalesHistory);
      setEditingSalesId(null);
      setFeedback('Data sales berhasil diperbarui.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui data sales.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSales = async (item: SalesObserverItem) => {
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await onToggleSalesActive(item, !item.isActive);
      setFeedback(
        !item.isActive
          ? `Sales "${item.name}" diaktifkan kembali.`
          : `Sales "${item.name}" dinonaktifkan. Riwayat observasi tetap aman.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status sales.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      if (confirmDelete.type === 'branch') {
        await onDeleteBranch(confirmDelete.item);
        setFeedback(`Cabang "${confirmDelete.item.name}" berhasil dihapus.`);
      } else {
        await onDeleteSales(confirmDelete.item);
        setFeedback(`Sales "${confirmDelete.item.name}" berhasil dihapus.`);
      }
      setConfirmDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manager-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="eyebrow">MASTER DATA IDENTITAS</span>
            <h3 id="manager-modal-title">Kelola Cabang & Nama Sales</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={activeTab === 'branches' ? 'modal-tab active' : 'modal-tab'}
            onClick={() => {
              setActiveTab('branches');
              setError('');
              setFeedback('');
              setConfirmDelete(null);
            }}
          >
            <Building2 size={15} />
            <span>Cabang Fastprint ({branches.length})</span>
          </button>
          <button
            type="button"
            className={activeTab === 'sales' ? 'modal-tab active' : 'modal-tab'}
            onClick={() => {
              setActiveTab('sales');
              setError('');
              setFeedback('');
              setConfirmDelete(null);
            }}
          >
            <UserCheck size={15} />
            <span>Nama Sales / Observer ({salesObservers.length})</span>
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="inline-alert error">{error}</div>}
          {feedback && <div className="inline-alert success">{feedback}</div>}

          {confirmDelete && (
            <div className="confirm-bar">
              <div>
                <b>
                  Hapus permanen{' '}
                  {confirmDelete.type === 'branch' ? 'cabang' : 'nama sales'} "
                  {confirmDelete.item.name}"?
                </b>
                <p>Data ini belum digunakan pada riwayat observasi dan dapat dihapus.</p>
              </div>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn tiny"
                  onClick={() => setConfirmDelete(null)}
                  disabled={busy}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn tiny danger-solid"
                  onClick={handleConfirmDelete}
                  disabled={busy}
                >
                  <Trash2 size={13} />
                  Ya, Hapus
                </button>
              </div>
            </div>
          )}

          {activeTab === 'branches' && (
            <>
              <form className="quick-add-panel" onSubmit={handleAddBranch}>
                <input
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="Nama cabang baru (contoh: Semarang)"
                  aria-label="Nama cabang baru"
                />
                <button type="submit" className="btn primary" disabled={busy || !newBranchName.trim()}>
                  <Plus size={15} />
                  Tambah Cabang
                </button>
              </form>

              <div className="toolbar">
                <div className="searchbox">
                  <Search size={16} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama cabang..."
                  />
                </div>
              </div>

              <div className="table-wrap modal-table-wrap">
                <table className="compact-table">
                  <thead>
                    <tr>
                      <th>Cabang</th>
                      <th>Status</th>
                      <th>Riwayat Observasi</th>
                      <th style={{ textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBranches.map((b) => {
                      const usage = countBranchUsage(b.name, observations);
                      const isEditing = editingBranchId === b.id;
                      return (
                        <tr key={b.id}>
                          <td>
                            {isEditing ? (
                              <div className="inline-edit-group">
                                <input
                                  value={editingBranchName}
                                  onChange={(e) => setEditingBranchName(e.target.value)}
                                  aria-label="Ubah nama cabang"
                                  autoFocus
                                />
                                {usage > 0 && (
                                  <label className="mini-check">
                                    <input
                                      type="checkbox"
                                      checked={syncBranchHistory}
                                      onChange={(e) => setSyncBranchHistory(e.target.checked)}
                                    />
                                    Perbarui nama di {usage} observasi
                                  </label>
                                )}
                              </div>
                            ) : (
                              <b>{b.name}</b>
                            )}
                          </td>
                          <td>
                            {b.isDefault ? (
                              <span className="status-badge default">
                                <Lock size={11} /> Bawaan
                              </span>
                            ) : b.isActive ? (
                              <span className="status-badge active">Aktif</span>
                            ) : (
                              <span className="status-badge inactive">Nonaktif</span>
                            )}
                          </td>
                          <td>
                            <span className={usage > 0 ? 'usage-text used' : 'usage-text'}>
                              {usage > 0 ? `${usage} observasi` : 'Belum digunakan'}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                              {b.isDefault ? (
                                <span className="muted-tiny">Dilindungi</span>
                              ) : isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn tiny primary"
                                    disabled={busy}
                                    onClick={() => handleSaveBranchEdit(b)}
                                  >
                                    <Check size={13} /> Simpan
                                  </button>
                                  <button
                                    type="button"
                                    className="btn tiny"
                                    onClick={() => setEditingBranchId(null)}
                                  >
                                    Batal
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    title="Edit nama cabang"
                                    aria-label={`Edit cabang ${b.name}`}
                                    onClick={() => {
                                      setEditingBranchId(b.id);
                                      setEditingBranchName(b.name);
                                      setSyncBranchHistory(true);
                                      setConfirmDelete(null);
                                      setError('');
                                    }}
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className={b.isActive ? 'icon-btn warn' : 'icon-btn success'}
                                    title={b.isActive ? 'Nonaktifkan cabang' : 'Aktifkan kembali'}
                                    aria-label={
                                      b.isActive
                                        ? `Nonaktifkan cabang ${b.name}`
                                        : `Aktifkan cabang ${b.name}`
                                    }
                                    disabled={busy}
                                    onClick={() => handleToggleBranch(b)}
                                  >
                                    {b.isActive ? <Power size={14} /> : <RotateCcw size={14} />}
                                  </button>
                                  {usage > 0 ? (
                                    <button
                                      type="button"
                                      className="icon-btn disabled-btn"
                                      title="Sudah digunakan di riwayat observasi — gunakan tombol Nonaktifkan"
                                      aria-label={`Tidak dapat menghapus cabang ${b.name}`}
                                      onClick={() =>
                                        setError(
                                          `Cabang "${b.name}" sudah digunakan pada ${usage} observasi sehingga tidak dapat dihapus permanen. Gunakan tombol Nonaktifkan agar riwayat tetap aman.`
                                        )
                                      }
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="icon-btn danger"
                                      title="Hapus cabang"
                                      aria-label={`Hapus cabang ${b.name}`}
                                      onClick={() => {
                                        setConfirmDelete({ type: 'branch', item: b });
                                        setError('');
                                        setFeedback('');
                                      }}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!filteredBranches.length && (
                      <tr>
                        <td colSpan={4} className="empty">
                          Cabang tidak ditemukan.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="helper-note">
                8 cabang bawaan dilindungi dan tidak dapat dihapus. Cabang tambahan yang sudah dipakai di riwayat observasi hanya dapat dinonaktifkan.
              </p>
            </>
          )}

          {activeTab === 'sales' && (
            <>
              <form className="quick-add-panel sales-grid" onSubmit={handleAddSales}>
                <select
                  value={newSalesBranch}
                  onChange={(e) => setNewSalesBranch(e.target.value)}
                  aria-label="Pilih cabang untuk sales baru"
                  required
                >
                  <option value="">Pilih cabang...</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  value={newSalesName}
                  onChange={(e) => setNewSalesName(e.target.value)}
                  placeholder="Nama sales / observer baru"
                  aria-label="Nama sales atau observer baru"
                />
                <button
                  type="submit"
                  className="btn primary"
                  disabled={busy || !newSalesName.trim() || !newSalesBranch}
                >
                  <Plus size={15} />
                  Tambah Sales
                </button>
              </form>

              <div className="toolbar">
                <div className="searchbox">
                  <Search size={16} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama sales atau cabang..."
                  />
                </div>
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  aria-label="Filter berdasarkan cabang"
                >
                  <option value="">Semua cabang</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="table-wrap modal-table-wrap">
                <table className="compact-table">
                  <thead>
                    <tr>
                      <th>Nama Sales / Observer</th>
                      <th>Cabang</th>
                      <th>Status</th>
                      <th>Riwayat Observasi</th>
                      <th style={{ textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSales.map((s) => {
                      const usage = countSalesUsage(s.name, s.branchName, observations);
                      const isEditing = editingSalesId === s.id;
                      return (
                        <tr key={s.id}>
                          <td>
                            {isEditing ? (
                              <div className="inline-edit-group">
                                <input
                                  value={editingSalesName}
                                  onChange={(e) => setEditingSalesName(e.target.value)}
                                  aria-label="Ubah nama sales"
                                  autoFocus
                                />
                                {usage > 0 && (
                                  <label className="mini-check">
                                    <input
                                      type="checkbox"
                                      checked={syncSalesHistory}
                                      onChange={(e) => setSyncSalesHistory(e.target.checked)}
                                    />
                                    Perbarui nama di {usage} observasi
                                  </label>
                                )}
                              </div>
                            ) : (
                              <b>{s.name}</b>
                            )}
                          </td>
                          <td>
                            {isEditing ? (
                              <select
                                value={editingSalesBranch}
                                onChange={(e) => setEditingSalesBranch(e.target.value)}
                                aria-label="Ubah cabang sales"
                              >
                                {branches.map((b) => (
                                  <option key={b.id} value={b.name}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="tag">{s.branchName}</span>
                            )}
                          </td>
                          <td>
                            {s.isActive ? (
                              <span className="status-badge active">Aktif</span>
                            ) : (
                              <span className="status-badge inactive">Nonaktif</span>
                            )}
                          </td>
                          <td>
                            <span className={usage > 0 ? 'usage-text used' : 'usage-text'}>
                              {usage > 0 ? `${usage} observasi` : 'Belum digunakan'}
                            </span>
                          </td>
                          <td>
                            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn tiny primary"
                                    disabled={busy}
                                    onClick={() => handleSaveSalesEdit(s)}
                                  >
                                    <Check size={13} /> Simpan
                                  </button>
                                  <button
                                    type="button"
                                    className="btn tiny"
                                    onClick={() => setEditingSalesId(null)}
                                  >
                                    Batal
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    title="Edit nama sales"
                                    aria-label={`Edit sales ${s.name}`}
                                    onClick={() => {
                                      setEditingSalesId(s.id);
                                      setEditingSalesName(s.name);
                                      setEditingSalesBranch(s.branchName);
                                      setSyncSalesHistory(true);
                                      setConfirmDelete(null);
                                      setError('');
                                    }}
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className={s.isActive ? 'icon-btn warn' : 'icon-btn success'}
                                    title={s.isActive ? 'Nonaktifkan sales' : 'Aktifkan kembali'}
                                    aria-label={
                                      s.isActive
                                        ? `Nonaktifkan sales ${s.name}`
                                        : `Aktifkan sales ${s.name}`
                                    }
                                    disabled={busy}
                                    onClick={() => handleToggleSales(s)}
                                  >
                                    {s.isActive ? <Power size={14} /> : <RotateCcw size={14} />}
                                  </button>
                                  {usage > 0 ? (
                                    <button
                                      type="button"
                                      className="icon-btn disabled-btn"
                                      title="Sudah digunakan di riwayat observasi — gunakan tombol Nonaktifkan"
                                      aria-label={`Tidak dapat menghapus sales ${s.name}`}
                                      onClick={() =>
                                        setError(
                                          `Sales "${s.name}" sudah tercatat pada ${usage} observasi sehingga tidak dapat dihapus permanen. Gunakan tombol Nonaktifkan agar data historis tetap utuh.`
                                        )
                                      }
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="icon-btn danger"
                                      title="Hapus sales"
                                      aria-label={`Hapus sales ${s.name}`}
                                      onClick={() => {
                                        setConfirmDelete({ type: 'sales', item: s });
                                        setError('');
                                        setFeedback('');
                                      }}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!filteredSales.length && (
                      <tr>
                        <td colSpan={5} className="empty">
                          Belum ada nama sales / observer pada filter ini. Tambahkan melalui form di atas.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="helper-note">
                Nama sales dikelompokkan berdasarkan cabang Fastprint. Sales yang sudah memiliki riwayat observasi hanya dapat dinonaktifkan.
              </p>
            </>
          )}
        </div>

        <div className="modal-foot">
          <span className={syncMode === 'supabase' || syncMode === 'partial_rls' ? 'sync-foot connected' : 'sync-foot'}>
            <i />
            {syncMode === 'supabase'
              ? 'Tersinkronisasi real-time dengan Supabase'
              : syncMode === 'partial_rls'
              ? 'Cabang aktif di Supabase • sales menunggu izin RLS (supabase/schema.sql)'
              : syncMode === 'schema_missing'
              ? 'Menunggu migrasi SQL Supabase (supabase/schema.sql) — sementara memakai mode lokal'
              : 'Mode lokal browser (sinkron real-time antar-tab). Aktifkan Supabase untuk sinkron lintas pengguna.'}
          </span>
          <button type="button" className="btn ghost" onClick={onClose}>
            Selesai
          </button>
        </div>
        {syncMessage && syncMode !== 'supabase' && (
          <div className="modal-subnote">{syncMessage}</div>
        )}
      </div>
    </div>
  );
}
