import type { Server } from 'node:http';
export type DataRequest = { path: string; range: string | null; status: number; bytes: number; at: number };
export function createDataServer(root?: string): { server: Server; requests: DataRequest[] };
