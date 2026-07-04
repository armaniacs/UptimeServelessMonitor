// src/offscreen/handlers/types.ts
import type { initSQLite } from '@subframe7536/sqlite-wasm'
import type { DbRequest, DbResponse } from '../protocol'

export type SQLiteDB = Awaited<ReturnType<typeof initSQLite>>
export type Handler<T extends DbRequest = DbRequest> = (req: T, db: SQLiteDB) => Promise<DbResponse>
