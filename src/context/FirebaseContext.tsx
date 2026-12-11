import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_OWNER_EMAIL,
  db,
  emailToKey,
  googleProvider,
  testConnection,
} from '../firebase';
import { StaffMember } from '../types';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isOwner: boolean;
  isStaff: boolean;
  staffProfile: StaffMember | null;
  authError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  logout: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [staffProfile, setStaffProfile] = useState<StaffMember | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setIsOwner(false);
        setIsStaff(false);
        setStaffProfile(null);
        setAuthReady(true);
        return;
      }

      const email = (firebaseUser.email || '').toLowerCase();
      const verified = firebaseUser.emailVerified;
      let ownerMatch = verified && email === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

      if (!ownerMatch && verified) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
          if (adminSnap.exists()) {
            ownerMatch = true;
          }
        } catch {
          // Not an admin doc; ignore permission error for non-admins
        }
      }

      let staffMatch = false;
      let staffData: StaffMember | null = null;
      if (verified && email) {
        try {
          const staffKey = emailToKey(email);
          const staffSnap = await getDoc(doc(db, 'staff', staffKey));
          if (staffSnap.exists()) {
            const data = staffSnap.data() as Omit<StaffMember, 'id'>;
            if (data.active && data.email.toLowerCase() === email) {
              staffMatch = true;
              staffData = { id: staffSnap.id, ...data };
            }
          }
        } catch {
          // Not a staff member
        }
      }

      setIsOwner(ownerMatch);
      setIsStaff(staffMatch || ownerMatch);
      setStaffProfile(staffData);
      setAuthReady(true);
    });

    return unsub;
  }, []);

  const signInWithGoogle = async (): Promise<User | null> => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      return null;
    }
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isOwner,
        isStaff,
        staffProfile,
        authError,
        signInWithGoogle,
        logout,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
