import React from 'react';
import { CalendarCheck2, Coins } from 'lucide-react';
import { formatRupiah } from '../services/catalogService';
import { COIN_VALUE_RP, UserCoinSummary } from '../services/coinService';

interface UserCoinsSectionProps {
  summary: UserCoinSummary | null;
  loading: boolean;
  checkingIn: boolean;
  feedback: string | null;
  errorMsg: string | null;
  onDailyCheckIn: () => void;
}

function formatCoinTime(ms: number): string {
  if (!ms) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ms));
}

/**
 * Panel "Koin loopstyle" di halaman Akun:
 * menampilkan saldo koin, tombol check-in harian (+5 koin),
 * penjelasan 3 langkah Cara Kerja Koin, dan riwayat singkat transaksi koin.
 */
export const UserCoinsSection: React.FC<UserCoinsSectionProps> = ({
  summary,
  loading,
  checkingIn,
  feedback,
  errorMsg,
  onDailyCheckIn,
}) => {
  const balance = summary?.balance ?? 0;
  const checkedInToday = Boolean(summary?.checkedInToday);
  const history = summary?.history ?? [];

  return (
    <section className="border border-[#E2D8C8] bg-[#FAF6EE] p-5 sm:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E2D8C8] pb-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs tracking-wider uppercase text-[#615751]">
            <Coins className="w-4 h-4 text-[#8B1E24] shrink-0" />
            <span>Program Loyalitas Simulasi</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl text-[#2C2623]">
            Koin loopstyle:{' '}
            <span className="text-[#8B1E24] tabular-nums">
              {loading && !summary ? '...' : `${balance} Koin`}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-[#615751]">
            100 koin = diskon Rp 10.000 saat checkout (maksimal 10% dari harga barang) · Saldo saat ini bernilai hingga{' '}
            <span className="font-medium text-[#2C2623] tabular-nums">
              {formatRupiah(balance * COIN_VALUE_RP)}
            </span>
            .
          </p>
        </div>

        <button
          type="button"
          disabled={loading || checkingIn || checkedInToday}
          onClick={onDailyCheckIn}
          className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 self-start md:self-auto cursor-pointer ${
            checkedInToday
              ? 'border border-[#E2D8C8] bg-[#F5F0E6] text-[#615751] cursor-default'
              : 'bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60'
          }`}
        >
          <CalendarCheck2 className="w-4 h-4 shrink-0" />
          <span>
            {checkingIn
              ? 'Memproses Check-in...'
              : checkedInToday
                ? 'Sudah Check-in Hari Ini'
                : 'Check-in Harian (+5 Koin)'}
          </span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="border border-[#2C2623] bg-[#F5F0E6] p-3.5 text-sm text-[#2C2623]"
        >
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#F5F0E6] p-3.5 text-sm text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {/* Cara Kerja Koin (3 Langkah) */}
      <div className="space-y-3">
        <h3 className="font-display text-lg text-[#2C2623]">Cara Kerja Koin</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1.5">
            <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
              1. Kumpulkan Koin
            </p>
            <p className="text-xs text-[#615751] leading-relaxed">
              Dapatkan +50 koin saat pesanan selesai, +20 koin setelah menulis ulasan, dan +5 koin dari check-in harian sekali sehari.
            </p>
          </div>
          <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1.5">
            <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
              2. Tukarkan di Checkout
            </p>
            <p className="text-xs text-[#615751] leading-relaxed">
              Aktifkan tombol Pakai Koin saat checkout. Setiap 100 koin memberi potongan Rp 10.000, maksimal 10% dari harga barang.
            </p>
          </div>
          <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-4 space-y-1.5">
            <p className="text-xs font-semibold text-[#8B1E24] tabular-nums">
              3. Diskon Ditanggung Platform
            </p>
            <p className="text-xs text-[#615751] leading-relaxed">
              Diskon mengurangi total bayar Anda tanpa memotong dana escrow, komisi 16%, maupun pendapatan penjual.
            </p>
          </div>
        </div>
      </div>

      {/* Riwayat Koin Singkat */}
      <div className="space-y-3 border-t border-[#E2D8C8] pt-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg text-[#2C2623]">
            Riwayat Koin Singkat
          </h3>
          <span className="text-xs text-[#615751] tabular-nums">
            {history.length} aktivitas terakhir
          </span>
        </div>

        {loading && !summary ? (
          <p className="text-sm text-[#615751]">Memuat riwayat koin...</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-[#615751]">
            Belum ada riwayat koin. Klik Check-in Harian di atas atau selesaikan pesanan untuk mulai mengumpulkan koin.
          </p>
        ) : (
          <ul className="divide-y divide-[#E2D8C8] border border-[#E2D8C8] bg-[#F5F0E6]">
            {history.slice(0, 10).map((item) => {
              const isIncoming = item.tipe === 'masuk';
              return (
                <li
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[#2C2623] font-medium truncate">
                      {item.keterangan}
                    </p>
                    <p className="text-[11px] text-[#615751]">
                      {formatCoinTime(item.createdAtMs)}
                    </p>
                  </div>
                  <span
                    className={`font-semibold tabular-nums shrink-0 ${
                      isIncoming ? 'text-[#2C2623]' : 'text-[#8B1E24]'
                    }`}
                  >
                    {isIncoming ? `+${item.jumlah}` : `-${item.jumlah}`} koin
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
