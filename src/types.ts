// Firestore document shapes. Timestamps are epoch milliseconds.

export type Role = 'admin' | 'parent' | 'kid';
export type CompletionStatus = 'pending' | 'approved' | 'rejected';

export interface RoleDoc {
  id: string; // the email (lower-case), also the document id
  role: Role;
  name: string;
  uid?: string;
}

export type QuestIcon = 'dish' | 'shirt' | 'desk' | 'bed' | 'plant' | 'trash' | 'book' | 'paw';

/** none = one-time (closes when approved); daily / weekly = comes back the next day / week. */
export type QuestRepeat = 'none' | 'daily' | 'weekly';

export interface Quest {
  id: string;
  title: string;
  description?: string;
  /** Missing on quests created before icons existed; shown as the flag icon. */
  icon?: QuestIcon;
  rewardCents: number;
  /**
   * Missing on quests saved before repeat existed: read it with questRepeat(),
   * which falls back to oncePerDay. New saves keep oncePerDay === (repeat === 'daily').
   */
  repeat?: QuestRepeat;
  oncePerDay: boolean;
  active: boolean;
  createdBy: string;
  createdAt: number;
}

export interface Completion {
  id: string;
  questId: string;
  questTitle: string;
  rewardCents: number;
  kidUid: string;
  kidName: string;
  status: CompletionStatus;
  submittedAt: number;
  reviewedBy?: string | null;
  reviewedAt?: number | null;
}

export interface Redemption {
  id: string;
  kidUid: string;
  amountCents: number;
  note?: string;
  createdAt: number;
}

export interface Adjustment {
  id: string;
  kidUid: string;
  amountCents: number;
  reason: string;
  by: string;
  createdAt: number;
}

export interface Data {
  roles: RoleDoc[];
  quests: Quest[];
  completions: Completion[];
  redemptions: Redemption[];
  adjustments: Adjustment[];
}

export type CollectionName = keyof Data;

export interface Me {
  uid: string;
  email: string;
  name: string;
  role: Role;
}
