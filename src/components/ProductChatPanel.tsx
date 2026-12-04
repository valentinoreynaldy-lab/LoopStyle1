import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquare, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  ChatMessageItem,
  fetchMessagesForProductUser,
  fetchUserChatThreads,
  ProductChatThread,
  sendProductMessage,
} from '../services/chatRatingService';

type ProductChatPanelProps =
  | {
      mode: 'product';
      productId: string;
      productTitle: string;
      sellerUid: string;
      onRequireAuth?: () => void;
    }
  | {
      mode: 'inbox';
      userId: string;
    };

function formatChatTime(ms: number): string {
  if (!ms) return 'Baru saja';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(ms));
}

export const ProductChatPanel: React.FC<ProductChatPanelProps> = (props) => {
  const { user } = useAuth();

  // State untuk mode detail produk
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState('');

  // State untuk mode inbox di halaman akun
  const [threads, setThreads] = useState<ProductChatThread[]>([]);
  const [activeThreadKey, setActiveThreadKey] = useState<string | null>(null);
  const [replyByThread, setReplyByThread] = useState<Record<string, string>>(
    {}
  );

  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadProductChat = useCallback(async () => {
    if (props.mode !== 'product' || !user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchMessagesForProductUser(props.productId, user.id);
      setMessages(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat riwayat pesan.'
      );
    } finally {
      setLoading(false);
    }
  }, [props, user]);

  const loadInboxThreads = useCallback(async () => {
    if (props.mode !== 'inbox') return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchUserChatThreads(props.userId);
      setThreads(list);
      if (list.length > 0) {
        setActiveThreadKey((prev) => prev || list[0].threadKey);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat kotak pesan.'
      );
    } finally {
      setLoading(false);
    }
  }, [props]);

  useEffect(() => {
    if (props.mode === 'product') {
      if (user && user.id !== props.sellerUid) {
        loadProductChat();
      }
    } else {
      loadInboxThreads();
    }
  }, [props.mode, props, user, loadProductChat, loadInboxThreads]);

  // Mode 1: Panel Tanya Penjual di Halaman Detail Produk
  if (props.mode === 'product') {
    const isOwn = Boolean(user && user.id === props.sellerUid);

    const handleSendProductQuestion = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user || !draft.trim()) return;
      setSending(true);
      setErrorMsg(null);
      try {
        await sendProductMessage({
          senderUid: user.id,
          receiverUid: props.sellerUid,
          productId: props.productId,
          isi: draft,
        });
        setDraft('');
        await loadProductChat();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal mengirim pesan.'
        );
      } finally {
        setSending(false);
      }
    };

    return (
      <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2D8C8] pb-3">
          <div className="flex items-center gap-2 text-[#2C2623]">
            <MessageSquare className="w-4 h-4 text-[#8B1E24]" />
            <h2 className="font-display text-xl">
              Tanya Penjual tentang Produk Ini
            </h2>
          </div>
          {user && !isOwn && (
            <button
              type="button"
              onClick={loadProductChat}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs border border-[#E2D8C8] text-[#2C2623] hover:border-[#2C2623] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Muat Ulang</span>
            </button>
          )}
        </div>

        {!user ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#615751]">
            <p>
              Masuk terlebih dahulu untuk menanyakan detail jahitan, noda, atau ukuran langsung kepada penjual.
            </p>
            {props.onRequireAuth && (
              <button
                type="button"
                onClick={props.onRequireAuth}
                className="px-4 py-2 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] transition-colors shrink-0 self-start cursor-pointer"
              >
                Masuk untuk Bertanya
              </button>
            )}
          </div>
        ) : isOwn ? (
          <p className="text-xs sm:text-sm text-[#615751]">
            Ini adalah produk Anda sendiri. Pertanyaan dari calon pembeli akan muncul di bagian <span className="font-medium text-[#2C2623]">Pesan &amp; Tanya Jawab Produk</span> pada halaman Akun Anda.
          </p>
        ) : (
          <div className="space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="border border-[#8B1E24] bg-[#F5F0E6] p-3 text-xs text-[#8B1E24]"
              >
                {errorMsg}
              </div>
            )}

            <div className="border border-[#E2D8C8] bg-[#F5F0E6] p-3.5 max-h-60 overflow-y-auto space-y-2.5">
              {loading && messages.length === 0 ? (
                <p className="text-xs text-[#615751]">Memuat percakapan...</p>
              ) : messages.length === 0 ? (
                <p className="text-xs text-[#615751]">
                  Belum ada pesan untuk produk ini. Mulai tanyakan detail barang ke penjual.
                </p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.id_pengirim === user.id;
                  return (
                    <div
                      key={msg.id}
                      className={`p-2.5 border text-xs space-y-1 ${
                        isMine
                          ? 'border-[#8B1E24]/40 bg-[#FAF6EE] ml-6'
                          : 'border-[#E2D8C8] bg-[#EDE5D7] mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#615751]">
                        <span className="font-medium text-[#2C2623]">
                          {isMine ? 'Anda (Pembeli)' : 'Penjual'}
                        </span>
                        <span className="tabular-nums">
                          {formatChatTime(msg.waktuMs)}
                        </span>
                      </div>
                      <p className="text-[#2C2623] leading-relaxed">{msg.isi}</p>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSendProductQuestion}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                required
                maxLength={1000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Tulis pertanyaan tentang ${props.productTitle}...`}
                className="flex-1 px-3 py-2 text-xs sm:text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8B1E24] text-[#F5F0E6] hover:bg-[#70161B] disabled:opacity-60 transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? 'Mengirim...' : 'Kirim Pesan'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Mode 2: Kotak Masuk Percakapan di Halaman Akun
  const handleSendInboxReply = async (
    e: React.FormEvent,
    thread: ProductChatThread
  ) => {
    e.preventDefault();
    const text = replyByThread[thread.threadKey] || '';
    if (!text.trim()) return;
    setSending(true);
    setErrorMsg(null);
    try {
      await sendProductMessage({
        senderUid: props.userId,
        receiverUid: thread.counterpartUid,
        productId: thread.productId,
        isi: text,
      });
      setReplyByThread((prev) => ({ ...prev, [thread.threadKey]: '' }));
      await loadInboxThreads();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengirim balasan.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border border-[#E2D8C8] bg-[#FAF6EE] p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2D8C8] pb-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#2C2623]">
            <MessageSquare className="w-4 h-4 text-[#8B1E24]" />
            <h2 className="font-display text-xl">
              Pesan &amp; Tanya Jawab Produk
            </h2>
          </div>
          <p className="text-xs text-[#615751]">
            Balas pertanyaan pembeli atau pantau percakapan tanya-jawab barang Anda.
          </p>
        </div>
        <button
          type="button"
          onClick={loadInboxThreads}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#2C2623] text-[#2C2623] hover:bg-[#2C2623] hover:text-[#F5F0E6] disabled:opacity-50 self-start cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#8B1E24] bg-[#F5F0E6] p-3 text-xs text-[#8B1E24]"
        >
          {errorMsg}
        </div>
      )}

      {loading && threads.length === 0 ? (
        <p className="text-xs sm:text-sm text-[#615751]">Memuat pesan...</p>
      ) : threads.length === 0 ? (
        <p className="text-xs sm:text-sm text-[#615751]">
          Belum ada percakapan produk pada akun Anda.
        </p>
      ) : (
        <div className="space-y-3">
          {threads.map((thread) => {
            const isOpen = activeThreadKey === thread.threadKey;
            const lastMsg = thread.messages[thread.messages.length - 1];
            const replyText = replyByThread[thread.threadKey] || '';

            return (
              <div
                key={thread.threadKey}
                className="border border-[#E2D8C8] bg-[#F5F0E6]"
              >
                <button
                  type="button"
                  onClick={() =>
                    setActiveThreadKey(isOpen ? null : thread.threadKey)
                  }
                  className="w-full p-3.5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#EDE5D7]/60 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-[#2C2623] truncate">
                      {thread.productTitle}
                    </p>
                    <p className="text-xs text-[#615751] truncate">
                      Lawan bicara: {thread.counterpartUid} ·{' '}
                      {thread.messages.length} pesan
                    </p>
                  </div>
                  <p className="text-[11px] text-[#615751] shrink-0 tabular-nums">
                    {lastMsg ? formatChatTime(lastMsg.waktuMs) : ''}
                  </p>
                </button>

                {isOpen && (
                  <div className="border-t border-[#E2D8C8] bg-[#FAF6EE] p-4 space-y-3">
                    <div className="max-h-56 overflow-y-auto space-y-2">
                      {thread.messages.map((msg) => {
                        const isMine = msg.id_pengirim === props.userId;
                        return (
                          <div
                            key={msg.id}
                            className={`p-2.5 border text-xs space-y-1 ${
                              isMine
                                ? 'border-[#8B1E24]/40 bg-[#F5F0E6] ml-6'
                                : 'border-[#E2D8C8] bg-[#EDE5D7] mr-6'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#615751]">
                              <span className="font-medium text-[#2C2623]">
                                {isMine ? 'Anda' : thread.counterpartUid}
                              </span>
                              <span className="tabular-nums">
                                {formatChatTime(msg.waktuMs)}
                              </span>
                            </div>
                            <p className="text-[#2C2623]">{msg.isi}</p>
                          </div>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={(e) => handleSendInboxReply(e, thread)}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        required
                        maxLength={1000}
                        value={replyText}
                        onChange={(e) =>
                          setReplyByThread((prev) => ({
                            ...prev,
                            [thread.threadKey]: e.target.value,
                          }))
                        }
                        placeholder="Tulis balasan pesan..."
                        className="flex-1 px-3 py-2 text-xs sm:text-sm bg-[#F5F0E6] border border-[#E2D8C8] text-[#2C2623] focus:outline-none focus:border-[#8B1E24]"
                      />
                      <button
                        type="submit"
                        disabled={sending || !replyText.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#2C2623] text-[#F5F0E6] hover:bg-[#8B1E24] disabled:opacity-60 transition-colors shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{sending ? 'Mengirim...' : 'Balas'}</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
