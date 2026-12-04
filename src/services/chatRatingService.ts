import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  MessageDoc,
  ProductDoc,
  RatingDoc,
} from '../types/database';
import { sanitizeText } from '../utils/sanitize';
import { db } from './firebase';

export interface SellerRatingSummary {
  average: number;
  count: number;
  latestReviews: RatingDoc[];
}

export interface ChatMessageItem extends MessageDoc {
  id: string;
  waktuMs: number;
}

export interface ProductChatThread {
  threadKey: string;
  productId: string;
  productTitle: string;
  counterpartUid: string;
  messages: ChatMessageItem[];
  lastMessageAtMs: number;
}

function getMsgTimeMs(msg: MessageDoc): number {
  if (msg.waktu && typeof msg.waktu.toMillis === 'function') {
    return msg.waktu.toMillis();
  }
  return 0;
}

/**
 * Mengambil ringkasan rating & ulasan untuk seorang penjual berdasarkan koleksi `ratings`.
 */
export async function fetchSellerRatingSummary(
  sellerUid: string
): Promise<SellerRatingSummary> {
  try {
    const snap = await getDocs(
      query(
        collection(db, COLLECTIONS.RATINGS),
        where('penerima', '==', sellerUid)
      )
    );
    const reviews = snap.docs.map((d) => d.data() as RatingDoc);
    if (reviews.length === 0) {
      return { average: 0, count: 0, latestReviews: [] };
    }
    const sum = reviews.reduce((acc, r) => acc + (Number(r.skor) || 0), 0);
    const average = Math.round((sum / reviews.length) * 10) / 10;
    return {
      average,
      count: reviews.length,
      latestReviews: reviews.slice(0, 5),
    };
  } catch {
    return { average: 0, count: 0, latestReviews: [] };
  }
}

/**
 * Mengambil pesan antara user yang login dan pihak terkait pada suatu produk.
 * Menggunakan 2 query ter-scope (`id_pengirim` & `id_penerima`) agar patuh Firestore Rules.
 */
export async function fetchMessagesForProductUser(
  productId: string,
  userId: string
): Promise<ChatMessageItem[]> {
  try {
    const [sentSnap, receivedSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, COLLECTIONS.MESSAGES),
          where('id_pengirim', '==', userId)
        )
      ),
      getDocs(
        query(
          collection(db, COLLECTIONS.MESSAGES),
          where('id_penerima', '==', userId)
        )
      ),
    ]);

    const msgMap = new Map<string, ChatMessageItem>();
    [...sentSnap.docs, ...receivedSnap.docs].forEach((d) => {
      const data = d.data() as MessageDoc;
      if (data.id_produk !== productId) return;
      msgMap.set(d.id, {
        ...data,
        id: d.id,
        waktuMs: getMsgTimeMs(data),
      });
    });

    return Array.from(msgMap.values()).sort((a, b) => a.waktuMs - b.waktuMs);
  } catch (err) {
    console.error('Gagal memuat pesan produk:', err);
    throw new Error('Gagal memuat riwayat pesan.');
  }
}

/**
 * Mengambil seluruh percakapan pesan milik user (dikelompokkan per produk + lawan bicara).
 */
export async function fetchUserChatThreads(
  userId: string
): Promise<ProductChatThread[]> {
  try {
    const [sentSnap, receivedSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, COLLECTIONS.MESSAGES),
          where('id_pengirim', '==', userId)
        )
      ),
      getDocs(
        query(
          collection(db, COLLECTIONS.MESSAGES),
          where('id_penerima', '==', userId)
        )
      ),
    ]);

    const msgMap = new Map<string, ChatMessageItem>();
    [...sentSnap.docs, ...receivedSnap.docs].forEach((d) => {
      const data = d.data() as MessageDoc;
      msgMap.set(d.id, {
        ...data,
        id: d.id,
        waktuMs: getMsgTimeMs(data),
      });
    });

    const grouped = new Map<
      string,
      { productId: string; counterpartUid: string; messages: ChatMessageItem[] }
    >();

    msgMap.forEach((msg) => {
      const counterpartUid =
        msg.id_pengirim === userId ? msg.id_penerima : msg.id_pengirim;
      const threadKey = `${msg.id_produk}__${counterpartUid}`;
      const existing = grouped.get(threadKey);
      if (existing) {
        existing.messages.push(msg);
      } else {
        grouped.set(threadKey, {
          productId: msg.id_produk,
          counterpartUid,
          messages: [msg],
        });
      }
    });

    const productIds = Array.from(
      new Set(Array.from(grouped.values()).map((g) => g.productId))
    );
    const titleMap = new Map<string, string>();
    await Promise.all(
      productIds.map(async (pid) => {
        try {
          const snap = await getDoc(doc(db, COLLECTIONS.PRODUCTS, pid));
          if (snap.exists()) {
            const p = snap.data() as ProductDoc;
            titleMap.set(pid, p.judul);
          }
        } catch {
          // Abaikan jika produk sudah dihapus
        }
      })
    );

    const threads: ProductChatThread[] = Array.from(grouped.entries()).map(
      ([threadKey, group]) => {
        const sortedMsgs = group.messages.sort((a, b) => a.waktuMs - b.waktuMs);
        const lastMsg = sortedMsgs[sortedMsgs.length - 1];
        return {
          threadKey,
          productId: group.productId,
          productTitle: titleMap.get(group.productId) || `Produk (${group.productId})`,
          counterpartUid: group.counterpartUid,
          messages: sortedMsgs,
          lastMessageAtMs: lastMsg ? lastMsg.waktuMs : 0,
        };
      }
    );

    return threads.sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  } catch (err) {
    console.error('Gagal memuat daftar percakapan:', err);
    throw new Error('Gagal memuat kotak pesan.');
  }
}

/**
 * Mengirim pesan tanya-jawab produk antara pembeli dan penjual.
 */
export async function sendProductMessage(params: {
  senderUid: string;
  receiverUid: string;
  productId: string;
  isi: string;
}): Promise<void> {
  const { senderUid, receiverUid, productId, isi } = params;
  const cleanText = sanitizeText(isi, 1000);

  if (!senderUid || !receiverUid || !productId) {
    throw new Error('Data pengirim, penerima, atau produk tidak lengkap.');
  }
  if (senderUid === receiverUid) {
    throw new Error('Anda tidak dapat mengirim pesan ke akun sendiri.');
  }
  if (cleanText.length < 1) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, COLLECTIONS.MESSAGES, msgId), {
      id_pengirim: senderUid,
      id_penerima: receiverUid,
      id_produk: productId,
      isi: cleanText,
      waktu: serverTimestamp(),
    });
  } catch (err) {
    console.error('Gagal mengirim pesan:', err);
    throw new Error('Gagal mengirim pesan. Silakan coba lagi.');
  }
}
