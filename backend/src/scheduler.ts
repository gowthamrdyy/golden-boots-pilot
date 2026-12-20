import type { Firestore } from 'firebase-admin/firestore';
export async function claimAgents(store: Firestore) {
  const ref = store.collection('AcademySchedule').doc('agents');
  return store.runTransaction(async (tx) => {
    const prev = await tx.get(ref);
    if (prev.exists && Number(prev.get('next')) > Date.now()) return false;
    tx.set(ref, { next: Date.now() + 900000 });
    return true;
  });
}
export const localRef = (store: Firestore) =>
  store.collection('AcademySchedule').doc('localWorker');
export async function renew(store: Firestore, owner: string) {
  const ref = localRef(store);
  return store.runTransaction(async (tx) => {
    const prev = await tx.get(ref);
    if (
      prev.exists &&
      prev.get('owner') !== owner &&
      Number(prev.get('until')) > Date.now()
    )
      return false;
    tx.set(ref, { owner, until: Date.now() + 180000 });
    return true;
  });
}
