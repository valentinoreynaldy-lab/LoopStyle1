import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  RefreshCw,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  AdminActivityLogItem,
  AdminEnrichedOrder,
  AdminOrdersOverview,
  ALL_ORDER_STATUSES,
  cancelUnpaidOrderByAdmin,
  fetchAdminOrdersOverview,
  fetchRecentActivityLogsAdmin,
  PAID_OR_LATER_ORDER_STATUSES,
  resolveDisputeByAdmin,
} from '../services/adminOrderService';
import { formatRupiah } from '../services/catalogService';
import {
  AUTO_COMPLETE_HOURS,
  formatRemainingConfirmationWindow,
  getShipmentArrivalMs,
  markOrderArrivedAtBuyer,
} from '../services/orderLifecycleService';
import { StatusPesanan } from '../types/database';
import { isSafeImageSrc } from '../utils/sanitize';
import { AdminCancelOrderModal } from './AdminCancelOrderModal';
import { AdminDisputeModal } from './AdminDisputeModal';

interface AdminOrdersPanelProps {
  onOrderCancelled?: () => void;
}

function formatWaktuPesanan(ms: number): string {
  if (!ms) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

/**
 * Panel "Semua Pesanan (Admin)":
 * menampilkan ringkasan jumlah per status, total dana escrow ditahan, total komisi 16%,
 * filter status, urutan terbaru, detail lengkap, moderasi sengketa, dan audit log aktivitas.
 */
export const AdminOrdersPanel: React.FC<AdminOrdersPanelProps> = ({
  onOrderCancelled,
}) => {
  const { user, authLoading } = useAuth();
  const isAdmin = !authLoading && user?.peran === 'admin';

  const [overview, setOverview] = useState<AdminOrdersOverview | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminActivityLogItem[]>([]);
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'semua' | StatusPesanan>(
    'semua'
  );
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<AdminEnrichedOrder | null>(
    null
  );
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);

  const [disputeTarget, setDisputeTarget] = useState<AdminEnrichedOrder | null>(
    null
  );
  const [resolvingDispute, setResolvingDispute] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [markingArrivedId, setMarkingArrivedId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [data, logs] = await Promise.all([
        fetchAdminOrdersOverview(),
        fetchRecentActivityLogsAdmin(40).catch(() => []),
      ]);
      setOverview(data);
      setAuditLogs(logs);
    } catch {
      setErrorMsg('Gagal memuat data lengkap pesanan dan escrow admin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    loadOrders();
  }, [isAdmin, loadOrders]);

  const filteredOrders = useMemo(() => {
    if (!overview) return [];
    if (statusFilter === 'semua') return overview.orders;
    return overview.orders.filter(
      (item) => item.order.status_pesanan === statusFilter
    );
  }, [overview, statusFilter]);

  if (!isAdmin || !user) {
    return null;
  }

  return (
    <div className="lg:col-span-2 border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2D8C8] pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl text-[#2C2623]">
            Semua Pesanan (Admin)
          </h2>
          <p className="text-xs text-[#615751]">
            Pantau seluruh transaksi, pendapatan komisi 16% loopstyle (di luar ongkir), dana escrow, sengketa dua sisi, dan log aktivitas.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOrders}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-50 transition-colors self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#F5F0E6] p-4 text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {cancelFeedback && (
        <div
          role="status"
          className="border border-[#2C2623] bg-[#F5F0E6] p-4 text-sm text-[#2C2623]"
        >
          {cancelFeedback}
        </div>
      )}

      {loading && !overview ? (
        <p className="text-sm text-[#615751]">Memuat seluruh data pesanan...</p>
      ) : overview ? (
        <>
          {/* Ringkasan Bagian Atas */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1">
                <p className="text-xs tracking-wider uppercase text-[#615751]">
                  Total Dana Sedang Ditahan (Escrow)
                </p>
                <p className="text-2xl font-semibold text-[#8B1E24] tabular-nums">
                  {formatRupiah(overview.totalHeldEscrowAmount)}
                </p>
              </div>
              <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1">
                <p className="text-xs tracking-wider uppercase text-[#615751]">
                  Total Komisi Platform (16% · Selesai)
                </p>
                <p className="text-2xl font-semibold text-[#2C2623] tabular-nums">
                  {formatRupiah(overview.totalPlatformCommissionEarned)}
                </p>
              </div>
              <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1">
                <p className="text-xs tracking-wider uppercase text-[#615751]">
                  Total Semua Pesanan
                </p>
                <p className="text-2xl font-semibold text-[#2C2623] tabular-nums">
                  {overview.orders.length} pesanan
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-[#615751]">
                Jumlah Pesanan per Status
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                {ALL_ORDER_STATUSES.map((statusKey) => {
                  const count = overview.countsByStatus[statusKey] || 0;
                  const active = statusFilter === statusKey;
                  return (
                    <button
                      key={statusKey}
                      type="button"
                      onClick={() =>
                        setStatusFilter(active ? 'semua' : statusKey)
                      }
                      className={`border p-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#8B1E24] bg-[#8B1E24] text-[#F5F0E6]'
                          : 'border-[#E2D8C8] bg-[#F5F0E6] text-[#2C2623] hover:border-[#2C2623]'
                      }`}
                    >
                      <p
                        className={`text-[11px] truncate ${
                          active ? 'text-[#F5F0E6]/90' : 'text-[#615751]'
                        }`}
                      >
                        {statusKey}
                      </p>
                      <p className="text-base font-semibold tabular-nums mt-0.5">
                        {count}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Filter Status & Urutan */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-b border-[#E2D8C8] py-3">
            <div className="flex items-center gap-3">
              <label
                htmlFor="admin-order-status-filter"
                className="text-xs font-medium text-[#2C2623] whitespace-nowrap"
              >
                Filter Status:
              </label>
              <select
                id="admin-order-status-filter"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'semua' | StatusPesanan)
                }
                className="px-3 py-2 text-xs bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              >
                <option value="semua">
                  Semua Status ({overview.orders.length})
                </option>
                {ALL_ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st} ({overview.countsByStatus[st] || 0})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-[#615751]">
              Menampilkan {filteredOrders.length} pesanan · Diurutkan dari yang terbaru
            </p>
          </div>

          {/* Daftar Pesanan (Klik Baris untuk Detail) */}
          {filteredOrders.length === 0 ? (
            <p className="text-sm text-[#615751] py-4">
              Tidak ada pesanan dengan status ini.
            </p>
          ) : (
            <ul className="divide-y divide-[#E2D8C8] border border-[#E2D8C8] bg-[#F5F0E6]">
              {filteredOrders.map((item) => {
                const { order, escrow } = item;
                const isExpanded = expandedOrderId === order.id;
                const canAdminCancel = order.status_pesanan === 'menunggu_bayar';
                const showBuyerContactAndAddress =
                  PAID_OR_LATER_ORDER_STATUSES.includes(order.status_pesanan);

                return (
                  <li key={order.id} className="bg-[#F5F0E6]">
                    <div className="p-4 hover:bg-[#EDE5D7]/60 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedOrderId(isExpanded ? null : order.id)
                        }
                        className="flex-1 text-left flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0 cursor-pointer"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-[#2C2623] tabular-nums">
                              {order.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="px-2 py-0.5 border border-[#E2D8C8] bg-[#FAF6EE] text-[#2C2623] font-medium">
                              {order.status_pesanan}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#615751]">
                              {escrow
                                ? `Escrow: ${escrow.status_dana}`
                                : 'Belum ada dana masuk'}
                            </span>
                            {order.status_pesanan === 'sengketa' &&
                              item.dispute?.status_sengketa && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#8B1E24] font-medium">
                                    {item.dispute.status_sengketa}
                                  </span>
                                </>
                              )}
                          </div>
                          <p className="text-sm font-medium text-[#2C2623] truncate">
                            {item.productTitle}
                          </p>
                          <p className="text-xs text-[#615751]">
                            Pembeli: {item.buyerName} · {formatWaktuPesanan(item.createdAtMs)}
                          </p>
                        </div>

                        <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                          <div className="text-left md:text-right">
                            <p className="text-xs text-[#615751]">Total Pesanan</p>
                            <p className="text-sm font-semibold text-[#8B1E24] tabular-nums">
                              {formatRupiah(item.totalTagihan)}
                            </p>
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 text-[#615751]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#615751]" />
                          )}
                        </div>
                      </button>

                      {canAdminCancel && (
                        <button
                          type="button"
                          onClick={() => {
                            setCancelError(null);
                            setCancelTarget(item);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#8B1E24] text-[#8B1E24] bg-[#FAF6EE] hover:bg-[#8B1E24] hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0 self-start md:self-center cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Batalkan Pesanan</span>
                        </button>
                      )}

                      {order.status_pesanan === 'dikirim' && item.shipment && (
                        <button
                          type="button"
                          disabled={markingArrivedId === order.id}
                          onClick={async () => {
                            setMarkingArrivedId(order.id);
                            setErrorMsg(null);
                            setCancelFeedback(null);
                            try {
                              await markOrderArrivedAtBuyer({
                                actorUid: user.id,
                                orderId: order.id,
                                isAdmin: true,
                              });
                              setCancelFeedback(
                                `Pesanan ${order.id} ditandai sudah sampai di pembeli. Batas konfirmasi 2 hari (48 jam) dimulai.`
                              );
                              await loadOrders();
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal menandai paket sudah sampai.'
                              );
                            } finally {
                              setMarkingArrivedId(null);
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] bg-[#FAF6EE] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 self-start md:self-center cursor-pointer"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>
                            {markingArrivedId === order.id
                              ? 'Memproses...'
                              : 'Tandai Sudah Sampai'}
                          </span>
                        </button>
                      )}

                      {order.status_pesanan === 'sengketa' && item.dispute && (
                        <button
                          type="button"
                          onClick={() => {
                            setDisputeError(null);
                            setDisputeTarget(item);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] transition-colors whitespace-nowrap shrink-0 self-start md:self-center cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Tinjau Sengketa</span>
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="px-4 pb-5 pt-3 border-t border-[#E2D8C8] bg-[#FAF6EE] space-y-4 text-xs sm:text-sm">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <p className="text-xs tracking-wider uppercase text-[#615751]">
                              Informasi Transaksi
                            </p>
                            <p className="text-[#2C2623]">
                              <span className="text-[#615751]">Judul Produk:</span>{' '}
                              <span className="font-medium">{item.productTitle}</span>
                            </p>
                            <p className="text-[#2C2623]">
                              <span className="text-[#615751]">Nama Pembeli:</span>{' '}
                              {item.buyerName}
                            </p>
                            <p className="text-[#2C2623]">
                              <span className="text-[#615751]">Penjual:</span>{' '}
                              {item.sellerName !== order.id_penjual
                                ? `${item.sellerName} (${order.id_penjual})`
                                : order.id_penjual}
                            </p>
                            <p className="text-[#2C2623]">
                              <span className="text-[#615751]">Status Pesanan:</span>{' '}
                              <span className="font-medium">{order.status_pesanan}</span>
                            </p>
                            <p className="text-[#2C2623]">
                              <span className="text-[#615751]">Waktu Dibuat:</span>{' '}
                              {formatWaktuPesanan(item.createdAtMs)}
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-xs tracking-wider uppercase text-[#615751]">
                              Rincian Biaya &amp; Komisi
                            </p>
                            <div className="flex justify-between gap-4">
                              <span className="text-[#615751]">Harga Barang</span>
                              <span className="text-[#2C2623] tabular-nums">
                                {formatRupiah(order.harga)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-[#615751]">Ongkir</span>
                              <span className="text-[#2C2623] tabular-nums">
                                {formatRupiah(order.ongkir)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4 font-semibold border-t border-[#E2D8C8] pt-1">
                              <span className="text-[#2C2623]">Total</span>
                              <span className="text-[#8B1E24] tabular-nums">
                                {formatRupiah(item.totalTagihan)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-4">
                              <span className="text-[#615751]">
                                {order.harga > 0 &&
                                item.komisiHitung === Math.round(order.harga * 0.1) &&
                                item.komisiHitung !== Math.round(order.harga * 0.16)
                                  ? 'Komisi 10% (pesanan lama)'
                                  : 'Komisi 16% (di luar ongkir)'}
                              </span>
                              <span className="text-[#2C2623] tabular-nums font-medium">
                                {formatRupiah(item.komisiHitung)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#E2D8C8] pt-3">
                          <div className="space-y-1">
                            <p className="text-xs tracking-wider uppercase text-[#615751]">
                              Status Escrow
                            </p>
                            {escrow ? (
                              <div className="space-y-0.5 text-[#2C2623]">
                                <p>
                                  <span className="text-[#615751]">Status Dana:</span>{' '}
                                  <span className="font-semibold text-[#8B1E24]">
                                    {escrow.status_dana}
                                  </span>
                                </p>
                                <p className="tabular-nums">
                                  <span className="text-[#615751]">Jumlah Dana:</span>{' '}
                                  <span className="font-medium">
                                    {formatRupiah(escrow.jumlah)}
                                  </span>
                                </p>
                              </div>
                            ) : (
                              <p className="text-[#615751] font-medium">
                                Belum ada dana masuk
                              </p>
                            )}
                          </div>

                          <div className="space-y-1">
                            <p className="text-xs tracking-wider uppercase text-[#615751]">
                              Alamat &amp; Kontak Pembeli
                            </p>
                            {showBuyerContactAndAddress ? (
                              <div className="space-y-0.5 text-[#2C2623]">
                                <p>
                                  <span className="text-[#615751]">Kontak Pembeli:</span>{' '}
                                  {item.buyerContact}
                                </p>
                                <p>
                                  <span className="text-[#615751]">Alamat Pengiriman:</span>{' '}
                                  {order.alamat_pengiriman || '-'}
                                </p>
                              </div>
                            ) : (
                              <p className="text-xs text-[#615751]">
                                Alamat dan kontak pembeli hanya ditampilkan jika status pesanan sudah dibayar atau lebih.
                              </p>
                            )}
                          </div>
                        </div>

                        {(item.shipment || item.dispute || item.rating) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#E2D8C8] pt-3">
                            {item.shipment && (
                              <div className="space-y-1.5">
                                <p className="inline-flex items-center gap-1.5 text-xs tracking-wider uppercase text-[#615751]">
                                  <Truck className="w-3.5 h-3.5 text-[#8B1E24]" />
                                  <span>Pengiriman</span>
                                </p>
                                <p className="text-[#2C2623]">
                                  <span className="text-[#615751]">Kurir:</span>{' '}
                                  {item.shipment.kurir} ·{' '}
                                  <span className="font-medium tabular-nums">
                                    Resi {item.shipment.nomor_resi}
                                  </span>
                                </p>
                                <p className="text-[#2C2623]">
                                  <span className="text-[#615751]">Status Kirim:</span>{' '}
                                  {item.shipment.status_kirim}
                                </p>
                                {item.shipment.dikirim_pada &&
                                  typeof item.shipment.dikirim_pada.toMillis ===
                                    'function' && (
                                    <p className="text-[#2C2623]">
                                      <span className="text-[#615751]">
                                        Dikirim pada:
                                      </span>{' '}
                                      {formatWaktuPesanan(
                                        item.shipment.dikirim_pada.toMillis()
                                      )}
                                    </p>
                                  )}
                                {getShipmentArrivalMs(item.shipment) > 0 && (
                                  <p className="text-[#2C2623]">
                                    <span className="text-[#615751]">
                                      Sampai di pembeli:
                                    </span>{' '}
                                    {formatWaktuPesanan(
                                      getShipmentArrivalMs(item.shipment)
                                    )}
                                    {order.status_pesanan === 'diterima' && (
                                      <span className="text-[#8B1E24] ml-1">
                                        (Sisa batas 2 hari:{' '}
                                        {formatRemainingConfirmationWindow(
                                          getShipmentArrivalMs(item.shipment) +
                                            AUTO_COMPLETE_HOURS * 3600 * 1000
                                        )}
                                        )
                                      </span>
                                    )}
                                  </p>
                                )}
                                {item.shipment.foto_sebelum_kirim &&
                                  item.shipment.foto_sebelum_kirim.filter((s) =>
                                    isSafeImageSrc(s)
                                  ).length > 0 && (
                                    <div className="flex flex-wrap gap-2 pt-1">
                                      {item.shipment.foto_sebelum_kirim
                                        .filter((s) => isSafeImageSrc(s))
                                        .map((src, idx) => (
                                          <img
                                            key={`${order.id}_adm_pre_${idx}`}
                                            src={src}
                                            alt={`Foto sebelum kirim ${idx + 1}`}
                                            className="w-14 h-14 object-cover border border-[#E2D8C8]"
                                          />
                                        ))}
                                    </div>
                                  )}
                              </div>
                            )}

                            {item.rating && (
                              <div className="space-y-1">
                                <p className="inline-flex items-center gap-1.5 text-xs tracking-wider uppercase text-[#615751]">
                                  <Star className="w-3.5 h-3.5 text-[#8B1E24]" />
                                  <span>Ulasan Pembeli</span>
                                </p>
                                <p className="text-[#2C2623] font-medium">
                                  Skor: {item.rating.skor} / 5
                                </p>
                                {item.rating.komentar && (
                                  <p className="text-[#615751] italic">
                                    &ldquo;{item.rating.komentar}&rdquo;
                                  </p>
                                )}
                              </div>
                            )}

                            {item.dispute && (
                              <div className="md:col-span-2 border border-[#8B1E24]/40 bg-[#F5F0E6] p-3.5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs tracking-wider uppercase font-semibold text-[#8B1E24]">
                                    Detail Sengketa
                                  </p>
                                  <span className="text-xs font-medium text-[#2C2623]">
                                    Tahap:{' '}
                                    {item.dispute.status_sengketa ||
                                      'menunggu_admin'}
                                  </span>
                                </div>
                                <p className="text-[#2C2623]">
                                  <span className="text-[#615751]">Alasan Pembeli:</span>{' '}
                                  {item.dispute.alasan}
                                </p>
                                {item.dispute.foto_bukti.filter((s) =>
                                  isSafeImageSrc(s)
                                ).length > 0 && (
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    {item.dispute.foto_bukti
                                      .filter((s) => isSafeImageSrc(s))
                                      .map((src, idx) => (
                                        <img
                                          key={`${order.id}_adm_bukti_${idx}`}
                                          src={src}
                                          alt={`Bukti sengketa ${idx + 1}`}
                                          className="w-16 h-16 object-cover border border-[#E2D8C8]"
                                        />
                                      ))}
                                  </div>
                                )}
                                {item.dispute.tanggapan_penjual && (
                                  <div className="border-t border-[#E2D8C8] pt-2 space-y-1">
                                    <p className="text-[#2C2623]">
                                      <span className="text-[#615751]">
                                        Pembelaan Penjual:
                                      </span>{' '}
                                      {item.dispute.tanggapan_penjual}
                                    </p>
                                    {item.dispute.foto_pembelaan &&
                                      item.dispute.foto_pembelaan.filter((s) =>
                                        isSafeImageSrc(s)
                                      ).length > 0 && (
                                        <div className="flex flex-wrap gap-2">
                                          {item.dispute.foto_pembelaan
                                            .filter((s) => isSafeImageSrc(s))
                                            .map((src, idx) => (
                                              <img
                                                key={`${order.id}_adm_def_${idx}`}
                                                src={src}
                                                alt={`Pembelaan ${idx + 1}`}
                                                className="w-14 h-14 object-cover border border-[#E2D8C8]"
                                              />
                                            ))}
                                        </div>
                                      )}
                                  </div>
                                )}
                                {item.dispute.kurir_retur &&
                                  item.dispute.resi_retur && (
                                    <p className="text-[#2C2623] border-t border-[#E2D8C8] pt-2">
                                      <span className="text-[#615751]">
                                        Resi Retur Pembeli:
                                      </span>{' '}
                                      {item.dispute.kurir_retur} ·{' '}
                                      {item.dispute.resi_retur}
                                    </p>
                                  )}
                                {item.dispute.keputusan_admin && (
                                  <p className="text-[#2C2623] border-t border-[#E2D8C8] pt-2">
                                    <span className="text-[#615751]">
                                      Keputusan Admin:
                                    </span>{' '}
                                    <span className="font-medium">
                                      {item.dispute.keputusan_admin}
                                    </span>
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Panel Audit Log Aktivitas Terbaru (Khusus Admin) */}
          <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[#2C2623]">
                <Activity className="w-4 h-4 text-[#8B1E24]" />
                <h3 className="text-sm font-semibold">
                  Audit Log Aktivitas Terbaru (Admin)
                </h3>
                <span className="text-xs text-[#615751] tabular-nums">
                  ({auditLogs.length} catatan)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAuditLogs((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium border border-[#E2D8C8] bg-[#FAF6EE] text-[#2C2623] hover:border-[#2C2623] cursor-pointer"
              >
                <span>{showAuditLogs ? 'Sembunyikan' : 'Tampilkan'}</span>
                {showAuditLogs ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showAuditLogs && (
              auditLogs.length === 0 ? (
                <p className="text-xs text-[#615751]">
                  Belum ada catatan aktivitas tersimpan.
                </p>
              ) : (
                <ul className="divide-y divide-[#E2D8C8] border border-[#E2D8C8] bg-[#FAF6EE] max-h-80 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <li key={log.id} className="p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#2C2623]">
                          {log.aksi}
                        </span>
                        <span className="text-[11px] text-[#615751] tabular-nums">
                          {formatWaktuPesanan(log.waktuMs)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#615751] tabular-nums">
                        Pelaku: {log.siapa} · Transisi: {log.status_lama} &rarr;{' '}
                        {log.status_baru}
                        {log.alasan ? ` · Catatan: ${log.alasan}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        </>
      ) : null}

      <AdminCancelOrderModal
        target={cancelTarget}
        cancelling={cancelling}
        errorMsg={cancelError}
        onCancel={() => {
          if (!cancelling) {
            setCancelTarget(null);
            setCancelError(null);
          }
        }}
        onConfirm={async (alasan) => {
          if (!cancelTarget || user.peran !== 'admin') return;
          setCancelling(true);
          setCancelError(null);
          setCancelFeedback(null);
          try {
            await cancelUnpaidOrderByAdmin({
              adminUid: user.id,
              orderId: cancelTarget.order.id,
              alasan,
            });
            const cancelledOrderId = cancelTarget.order.id;
            const productTitle = cancelTarget.productTitle;
            setCancelTarget(null);
            setCancelFeedback(
              `Pesanan ${cancelledOrderId} berhasil dibatalkan. Produk "${productTitle}" kembali aktif, reservasi & item keranjang dilepas, serta tercatat di activity_logs.`
            );
            await loadOrders();
            onOrderCancelled?.();
          } catch (err) {
            setCancelError(
              err instanceof Error ? err.message : 'Gagal membatalkan pesanan.'
            );
          } finally {
            setCancelling(false);
          }
        }}
      />
      <AdminDisputeModal
        target={disputeTarget}
        resolving={resolvingDispute}
        errorMsg={disputeError}
        onCancel={() => {
          if (!resolvingDispute) {
            setDisputeTarget(null);
            setDisputeError(null);
          }
        }}
        onResolve={async (resolution, keputusanAdmin) => {
          if (!disputeTarget || user.peran !== 'admin') return;
          setResolvingDispute(true);
          setDisputeError(null);
          setCancelFeedback(null);
          try {
            await resolveDisputeByAdmin({
              adminUid: user.id,
              orderId: disputeTarget.order.id,
              resolution,
              keputusanAdmin,
            });
            const resolvedOrderId = disputeTarget.order.id;
            setDisputeTarget(null);
            const summaryLabel =
              resolution === 'selesai_penjual'
                ? `Sengketa pesanan ${resolvedOrderId} diselesaikan untuk Penjual. Dana escrow dicairkan dan tercatat di activity_logs.`
                : resolution === 'menunggu_retur'
                  ? `Retur fisik untuk sengketa ${resolvedOrderId} disetujui. Dana tetap ditahan di escrow sampai pembeli mengirim barang & penjual mengonfirmasi diterima.`
                  : `Sengketa pesanan ${resolvedOrderId} diselesaikan dengan Refund langsung ke Pembeli dan tercatat di activity_logs.`;
            setCancelFeedback(summaryLabel);
            await loadOrders();
            onOrderCancelled?.();
          } catch (err) {
            setDisputeError(
              err instanceof Error ? err.message : 'Gagal menyelesaikan sengketa.'
            );
          } finally {
            setResolvingDispute(false);
          }
        }}
      />
    </div>
  );
};
