export interface DeliveryIssue {
  file: string;
  reason: string;
}

export function isForbiddenName(name: string): boolean;
export function zipEntryNames(file: string): string[];
export function auditDeliveries(root?: string): DeliveryIssue[];
