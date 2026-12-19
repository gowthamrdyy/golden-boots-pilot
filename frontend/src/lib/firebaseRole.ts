import { createContext } from 'react';

export type FirebaseRole = 'parent' | 'tutor' | 'student' | 'admin';
export const FirebaseRoleContext = createContext<FirebaseRole | null>(null);
