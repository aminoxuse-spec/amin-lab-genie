export function readZipEntries(buffer: Buffer): Map<string, any>;
export function entryData(entry: any): Buffer;
export async function stageRuntime(): Promise<void>;
export function stageProductionModules(): void;
export function stageProductionSecret(): void;
