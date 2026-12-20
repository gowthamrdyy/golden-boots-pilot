import type { Firestore } from 'firebase-admin/firestore';
import { DataStoreError, DuplicateRecordError, RecordNotFoundError, type DataStoreAdapter } from './adapter.js';
import type { SheetTabDefinition, SheetTabName } from './sheetTabs.js';

/** Stores each existing app table as a Firestore collection of ID-keyed documents. */
export class FirestoreDataStoreAdapter implements DataStoreAdapter {
  public readonly mode = 'firebase' as const;
  private readonly firestore: Firestore;

  constructor(firestore: Firestore) {
    this.firestore = firestore;
  }

  public async readById<T extends Record<string,unknown>>(def:SheetTabDefinition<T>,id:string):Promise<T|null>{
    if(!id||id.includes('/'))return null
    const doc=await this.firestore.collection(def.name).doc(id).get()
    return doc.exists?def.schema.parse(doc.data()):null
  }
  public async matching<T extends Record<string,unknown>>(def:SheetTabDefinition<T>,field:string,value:string):Promise<T[]>{
    const snap=await this.firestore.collection(def.name).where(field,'==',value).get()
    return snap.docs.map(d=>def.schema.parse(d.data()))
  }
  public async listRows<T extends Record<string, unknown>>(
    def: SheetTabDefinition<T>,
  ): Promise<T[]> {
    try {
      const snapshot = await this.firestore.collection(def.name).get();
      return snapshot.docs.map((document) => def.schema.parse(document.data()));
    } catch (error) {
      throw toDataStoreError('list', def.name, error);
    }
  }

  public async appendRow<T extends Record<string, unknown>>(
    def: SheetTabDefinition<T>,
    record: T,
  ): Promise<T> {
    const parsed = def.schema.parse(record);
    const id = String(parsed[def.idColumn]);
    try {
      await this.firestore.collection(def.name).doc(id).create(parsed);
      return parsed;
    } catch (error) {
      if (isAlreadyExists(error)) {
        throw new DuplicateRecordError(`${def.name} record "${id}" already exists`);
      }
      throw toDataStoreError('create', def.name, error);
    }
  }

  public async updateRow<T extends Record<string, unknown>>(
    def: SheetTabDefinition<T>,
    idValue: string,
    record: T,
  ): Promise<T> {
    const parsed = def.schema.parse(record);
    if (String(parsed[def.idColumn]) !== idValue) {
      throw new DataStoreError(`Cannot update ${def.name}: record ID does not match the requested ID`);
    }
    try {
      const ref = this.firestore.collection(def.name).doc(idValue);
      await this.firestore.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists) throw new RecordNotFoundError(`${def.name} record "${idValue}" was not found`);
        transaction.set(ref, parsed);
      });
      return parsed;
    } catch (error) {
      if (error instanceof RecordNotFoundError) throw error;
      throw toDataStoreError('update', def.name, error);
    }
  }

  public async ensureTabs(_tabs: readonly SheetTabName[]): Promise<void> {
    // Firestore collections are created on first write; no schema mutation is needed.
  }
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    ((error as { code?: unknown }).code === 6 || (error as { code?: unknown }).code === 'already-exists');
}

function toDataStoreError(action: string, collection: string, error: unknown): DataStoreError {
  const detail = error instanceof Error ? error.message : 'Unknown Firestore error';
  return new DataStoreError(`Firestore ${action} failed for ${collection}: ${detail}`);
}
