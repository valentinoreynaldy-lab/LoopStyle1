import { ProductMeasurementDoc } from '../types/database';

export type MeasurementUnit = 'cm' | 'EU';

export interface MeasurementSlotSpec {
  key: 'dada_cm' | 'panjang_cm' | 'bahu_cm';
  label: string;
  shortLabel: string;
  unit: MeasurementUnit;
  required: boolean;
  min: number;
  max: number;
  placeholder: string;
  helperText?: string;
}

export interface CategoryMeasurementSpec {
  heading: string;
  notePlaceholder: string;
  slot1: MeasurementSlotSpec;
  slot2: MeasurementSlotSpec;
  slot3: MeasurementSlotSpec;
}

const UPPER_BODY_CATEGORIES = new Set([
  'Luaran',
  'Atasan',
  'Rajutan',
  'Gaun',
  'Blazer',
]);

/**
 * Menormalkan kategori lama ('Blazer', 'Alas Kaki') ke kategori aktif terbaru
 * agar produk lama di Firestore tetap tampil rapi di bar filter & detail.
 */
export function normalizeCategory(kategori: string, productId?: string): string {
  const trimmed = kategori.trim();
  if (trimmed === 'Blazer') return 'Luaran';
  if (trimmed === 'Alas Kaki') return 'Sepatu';
  if (productId === 'prod_03' && trimmed === 'Aksesori') return 'Tas';
  return trimmed;
}

export function isUpperBodyCategory(kategori: string): boolean {
  return UPPER_BODY_CATEGORIES.has(normalizeCategory(kategori));
}

export function getMeasurementSpec(kategori: string): CategoryMeasurementSpec {
  const normalized = normalizeCategory(kategori);

  switch (normalized) {
    case 'Bawahan':
      return {
        heading: 'Tabel Ukuran Bawahan / Celana (cm)',
        notePlaceholder:
          'Contoh: Lingkar pinggang 76 cm, setara celana size 30, resleting lancar.',
        slot1: {
          key: 'dada_cm',
          label: 'Lingkar Pinggang (cm)',
          shortLabel: 'Pinggang',
          unit: 'cm',
          required: true,
          min: 40,
          max: 200,
          placeholder: '76',
          helperText: 'Ukur keliling bagian pinggang celana/rok.',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Panjang Celana / Rok (cm)',
          shortLabel: 'Panjang',
          unit: 'cm',
          required: true,
          min: 20,
          max: 160,
          placeholder: '100',
          helperText: 'Dari pinggang atas sampai ujung bawah.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Lingkar Paha / Pinggul (cm)',
          shortLabel: 'Paha/Pinggul',
          unit: 'cm',
          required: false,
          min: 0,
          max: 180,
          placeholder: '58',
          helperText: 'Opsional. Kosongkan jika tidak diukur.',
        },
      };

    case 'Sepatu':
      return {
        heading: 'Tabel Ukuran Sepatu',
        notePlaceholder:
          'Contoh: Ukuran EU 40, insole 26 cm, sol karet tebal dan bersih.',
        slot1: {
          key: 'dada_cm',
          label: 'Ukuran Sepatu (EU)',
          shortLabel: 'Ukuran',
          unit: 'EU',
          required: true,
          min: 20,
          max: 55,
          placeholder: '40',
          helperText: 'Masukkan angka ukuran standar EU (misal 39, 40, 42).',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Panjang Insole (cm)',
          shortLabel: 'Insole',
          unit: 'cm',
          required: true,
          min: 10,
          max: 40,
          placeholder: '26',
          helperText: 'Panjang alas dalam sepatu dalam cm.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Tinggi Sol / Hak (cm)',
          shortLabel: 'Tinggi Sol',
          unit: 'cm',
          required: false,
          min: 0,
          max: 25,
          placeholder: '3',
          helperText: 'Opsional. Kosongkan jika datar.',
        },
      };

    case 'Topi':
      return {
        heading: 'Tabel Ukuran Topi (cm)',
        notePlaceholder:
          'Contoh: Lingkar kepala 57 cm, strap belakang bisa diatur, visor kokoh.',
        slot1: {
          key: 'dada_cm',
          label: 'Lingkar Kepala (cm)',
          shortLabel: 'Lingkar Kepala',
          unit: 'cm',
          required: true,
          min: 40,
          max: 75,
          placeholder: '57',
          helperText: 'Lingkar dalam topi atau ukuran maksimal strap.',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Panjang Lidah / Brim (cm)',
          shortLabel: 'Brim',
          unit: 'cm',
          required: false,
          min: 0,
          max: 30,
          placeholder: '7',
          helperText: 'Opsional. Panjang visor atau tepian topi.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Tinggi Topi / Crown (cm)',
          shortLabel: 'Tinggi',
          unit: 'cm',
          required: false,
          min: 0,
          max: 35,
          placeholder: '11',
          helperText: 'Opsional. Tinggi bagian kepala topi.',
        },
      };

    case 'Tas':
      return {
        heading: 'Tabel Dimensi Tas (cm)',
        notePlaceholder:
          'Contoh: Muat laptop 13 inci, tali bahu bisa diatur, ritsleting lancar.',
        slot1: {
          key: 'dada_cm',
          label: 'Lebar Tas (cm)',
          shortLabel: 'Lebar',
          unit: 'cm',
          required: true,
          min: 5,
          max: 150,
          placeholder: '30',
          helperText: 'Lebar horizontal badan tas.',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Tinggi Tas (cm)',
          shortLabel: 'Tinggi',
          unit: 'cm',
          required: true,
          min: 5,
          max: 150,
          placeholder: '22',
          helperText: 'Tinggi vertikal dari alas ke bibir tas.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Tebal / Alas Tas (cm)',
          shortLabel: 'Tebal',
          unit: 'cm',
          required: false,
          min: 0,
          max: 100,
          placeholder: '9',
          helperText: 'Opsional. Kedalaman/ketebalan tas.',
        },
      };

    case 'Aksesori':
      return {
        heading: 'Tabel Ukuran Aksesori (cm)',
        notePlaceholder:
          'Contoh: Panjang ikat pinggang 110 cm / syal persegi 65 x 65 cm.',
        slot1: {
          key: 'dada_cm',
          label: 'Lebar / Diameter (cm)',
          shortLabel: 'Lebar',
          unit: 'cm',
          required: false,
          min: 0,
          max: 300,
          placeholder: '4',
          helperText: 'Opsional. Lebar sabuk, lensa, atau sisi syal.',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Panjang Total (cm)',
          shortLabel: 'Panjang',
          unit: 'cm',
          required: true,
          min: 1,
          max: 300,
          placeholder: '110',
          helperText: 'Panjang keseluruhan aksesori dalam cm.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Ukuran Detail Lainnya (cm)',
          shortLabel: 'Detail',
          unit: 'cm',
          required: false,
          min: 0,
          max: 200,
          placeholder: '0',
          helperText: 'Opsional. Kosongkan jika tidak perlu.',
        },
      };

    case 'Gaun':
      return {
        heading: 'Tabel Ukuran Gaun (cm)',
        notePlaceholder:
          'Contoh: Setara ukuran M, panjang selutut, ritsleting belakang normal.',
        slot1: {
          key: 'dada_cm',
          label: 'Lingkar Dada (cm)',
          shortLabel: 'Lingkar Dada',
          unit: 'cm',
          required: true,
          min: 40,
          max: 250,
          placeholder: '98',
          helperText: 'Keliling dada (atau 2× lebar dada datar).',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Panjang Gaun (cm)',
          shortLabel: 'Panjang',
          unit: 'cm',
          required: true,
          min: 30,
          max: 250,
          placeholder: '112',
          helperText: 'Dari bahu atas hingga ujung rok.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Lebar Bahu (cm)',
          shortLabel: 'Bahu',
          unit: 'cm',
          required: false,
          min: 0,
          max: 120,
          placeholder: '38',
          helperText: 'Opsional untuk model tanpa lengan.',
        },
      };

    case 'Luaran':
    case 'Atasan':
    case 'Rajutan':
    default:
      return {
        heading: 'Tabel Ukuran Pakaian (cm)',
        notePlaceholder:
          'Contoh: Setara ukuran L, kancing lengkap, tidak ada noda.',
        slot1: {
          key: 'dada_cm',
          label: 'Lingkar Dada (cm)',
          shortLabel: 'Lingkar Dada',
          unit: 'cm',
          required: true,
          min: 40,
          max: 250,
          placeholder: '108',
          helperText: 'Keliling dada (atau 2× lebar dada datar).',
        },
        slot2: {
          key: 'panjang_cm',
          label: 'Panjang Baju (cm)',
          shortLabel: 'Panjang',
          unit: 'cm',
          required: true,
          min: 25,
          max: 250,
          placeholder: '66',
          helperText: 'Dari bahu/kerah atas hingga ujung bawah.',
        },
        slot3: {
          key: 'bahu_cm',
          label: 'Lebar Bahu (cm)',
          shortLabel: 'Lebar Bahu',
          unit: 'cm',
          required: false,
          min: 0,
          max: 120,
          placeholder: '46',
          helperText: 'Opsional. Jarak jahitan bahu kiri ke kanan.',
        },
      };
  }
}

export function formatSlotValue(value: number, unit: MeasurementUnit): string {
  if (unit === 'EU') {
    return `EU ${value}`;
  }
  return `${value} cm`;
}

export interface MeasurementDisplayRow {
  key: 'dada_cm' | 'panjang_cm' | 'bahu_cm';
  label: string;
  shortLabel: string;
  formattedValue: string;
}

export function getVisibleMeasurementRows(
  kategori: string,
  measurement: ProductMeasurementDoc
): MeasurementDisplayRow[] {
  const spec = getMeasurementSpec(kategori);
  const candidates: Array<{ slot: MeasurementSlotSpec; value: number }> = [
    { slot: spec.slot1, value: measurement.dada_cm },
    { slot: spec.slot2, value: measurement.panjang_cm },
    { slot: spec.slot3, value: measurement.bahu_cm },
  ];

  return candidates
    .filter(({ slot, value }) => slot.required || value > 0)
    .map(({ slot, value }) => ({
      key: slot.key,
      label: slot.label.replace(/\s*\((cm|EU)\)\s*$/i, ''),
      shortLabel: slot.shortLabel,
      formattedValue: formatSlotValue(value, slot.unit),
    }));
}

export function formatMeasurementSummary(
  kategori: string,
  measurement: ProductMeasurementDoc
): string {
  const rows = getVisibleMeasurementRows(kategori, measurement);
  return rows.map((r) => `${r.shortLabel} ${r.formattedValue}`).join(' · ');
}
