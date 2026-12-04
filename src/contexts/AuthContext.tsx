import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { fetchUserProfile } from '../services/authService';
import { auth, db } from '../services/firebase';
import { syncStoreProfileFromUser } from '../services/storeProfileService';
import { COLLECTIONS, UserDoc } from '../types/database';

interface AuthContextValue {
  user: UserDoc | null;
  authLoading: boolean;
  setUserProfile: (profile: UserDoc | null) => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  authLoading: true,
  setUserProfile: () => {},
  refreshProfile: async () => {},
});

/**
 * Menyediakan status akun aktif (pembeli / penjual / admin) ke seluruh halaman.
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<UserDoc | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const loadForUid = useCallback(async (uid: string, email: string | null, displayName: string | null) => {
    try {
      let profile = await fetchUserProfile(uid);
      if (!profile && email) {
        const fallbackUser: UserDoc = {
          id: uid,
          nama: displayName || email.split('@')[0] || 'Pengguna loopstyle',
          email: email.toLowerCase(),
          peran: 'pembeli',
          status_penjual: 'nonaktif',
          rekening_simulasi: '',
          tipe_akun: 'personal',
          nama_toko: '',
        };
        await setDoc(doc(db, COLLECTIONS.USERS, uid), fallbackUser);
        profile = fallbackUser;
      }
      if (profile) {
        syncStoreProfileFromUser(profile).catch(() => {});
      }
      setUser(profile);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null);
        setAuthLoading(false);
        return;
      }
      setAuthLoading(true);
      await loadForUid(
        firebaseUser.uid,
        firebaseUser.email,
        firebaseUser.displayName
      );
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [loadForUid]);

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      setUser(null);
      return;
    }
    await loadForUid(current.uid, current.email, current.displayName);
  }, [loadForUid]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        setUserProfile: setUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  return useContext(AuthContext);
}
