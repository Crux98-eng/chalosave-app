/**
 * ChaloSave's mobile API contract. Monetary response values are integer minor
 * units; monetary request values are two-decimal strings.
 */
export type Id = string;
export type ISODateString = string;
export type Currency = 'ZMW' | string;
export type UserRole = 'USER' | 'ADMIN' | 'SUPER_ADMIN';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_DELETION';
export type ChallengeStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
export type SavingsStatus = 'ACTIVE' | 'REVERSED';
export type ChallengeCategory = 'FIXED_TARGET' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'INCREMENTAL' | 'CUSTOM' | 'FUNNY' | 'GROUP';

export interface ApiSuccess<T> { success: true; message: string; data: T; meta?: PageMeta; }
export interface ApiFailure { success: false; message: string; errors?: Array<{ field: string; message: string }>; }
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
export interface PageMeta { page: number; limit: number; total: number; pages: number; }

export interface User {
  _id: Id; fullName: string; email: string; phone: string; role: UserRole; status: UserStatus;
  dateOfBirth?: ISODateString; profileImageUrl?: string;
  preferences: { reminders: boolean; achievements: boolean; push: boolean };
  privacy: { profileVisible: boolean; shareDisplayName: boolean; shareAmounts: boolean };
  createdAt: ISODateString; updatedAt: ISODateString;
}
export interface Tokens { accessToken: string; refreshToken: string; tokenType: 'Bearer'; expiresIn: string; }
export interface AuthenticatedSession { user: User; tokens: Tokens; }
export interface RegisterRequest { fullName: string; email: string; phone: string; password: string; dateOfBirth?: ISODateString; termsAccepted: true; }
export interface LoginRequest { identifier: string; password: string; }
export interface ChallengeRules { schedule: 'FLEXIBLE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'; suggestedAmountMinor?: number; allowPause: boolean; allowDuplicateParticipation?: boolean; }
export interface Challenge { _id: Id; title: string; description: string; category: ChallengeCategory; targetAmountMinor: number; currency: Currency; durationDays: number; difficulty: 'EASY' | 'MEDIUM' | 'HARD'; instructions?: string; coverImageUrl?: string; rules: ChallengeRules; isActive: boolean; isFeatured: boolean; createdAt: ISODateString; updatedAt: ISODateString; }
export interface Progress { userChallengeId: Id; targetAmountMinor: number; totalSavedMinor: number; remainingMinor: number; percentage: number; actualPercentage: number; entryCount: number; currency: Currency; startDate: ISODateString; endDate: ISODateString; daysElapsed: number; daysRemaining: number; status: ChallengeStatus; }
export interface UserChallenge { _id: Id; user: Id; challenge?: Id; title: string; category: ChallengeCategory; targetAmountMinor: number; currency: Currency; durationDays: number; rules: Pick<ChallengeRules, 'schedule' | 'allowPause'>; startDate: ISODateString; endDate: ISODateString; status: ChallengeStatus; pausedDays: number; createdAt: ISODateString; updatedAt: ISODateString; }
export interface SavingsEntry { _id: Id; user: Id; userChallenge: Id; amountMinor: number; currency: Currency; savedAt: ISODateString; description?: string; note?: string; attachmentUrl?: string; status: SavingsStatus; correctionOf?: Id; correctionReason?: string; createdAt: ISODateString; updatedAt: ISODateString; }
export interface CreateSavingsRequest { userChallengeId: Id; amount: string; savedAt?: ISODateString; description?: string; note?: string; attachmentUrl?: string; }
export interface CorrectSavingsRequest { amount: string; reason: string; savedAt?: ISODateString; description?: string; note?: string; }
export interface CreatePersonalGoalRequest { title: string; description?: string; targetAmount: string; currency?: Currency; durationDays?: number; rules?: Partial<Pick<ChallengeRules, 'schedule' | 'allowPause'>>; }
export interface Dashboard { totalSavingsRecordedMinor: number; totalSavingsEntries: number; activeChallenges: number; completedChallenges: number; achievementsEarned: number; currentStreak: number; longestStreak: number; recentSavings: SavingsEntry[]; currency: Currency; disclaimer: string; }
export interface UserSummary { totalRecordedMinor: number; totalEntries: number; activeChallenges: number; completedChallenges: number; currency: Currency; disclaimer: string; }
export interface Notification { _id: Id; type: string; title?: string; body?: string; data?: unknown; readAt?: ISODateString; createdAt: ISODateString; }
export interface Group { _id: Id; name: string; description?: string; owner: Id | Pick<User, '_id' | 'fullName' | 'profileImageUrl'>; privacy: 'PUBLIC' | 'PRIVATE' | 'INVITE_ONLY'; memberSavingsVisible: boolean; createdAt: ISODateString; }
export interface GroupMember { _id: Id; group: Id; user: Id | Pick<User, '_id' | 'fullName' | 'profileImageUrl'>; role: 'OWNER' | 'MEMBER'; createdAt: ISODateString; }
export interface GroupMembership { group: Group; role: 'OWNER' | 'MEMBER'; }
export interface CreateGroupRequest { name: string; description?: string; privacy?: Group['privacy']; memberSavingsVisible?: boolean; }
export interface GroupChatMessage { _id: Id; group: Id; user: Id | Pick<User, '_id' | 'fullName' | 'profileImageUrl'>; text: string; createdAt: ISODateString; updatedAt: ISODateString; }

export const routes = {
  auth: { register: '/auth/register', login: '/auth/login', refresh: '/auth/refresh', logout: '/auth/logout', forgotPassword: '/auth/forgot-password', resetPassword: '/auth/reset-password', changePassword: '/auth/change-password' },
  users: { me: '/users/me', deleteAccount: '/users/me', summary: '/users/me/summary', devices: '/users/me/devices' },
  challenges: { list: '/challenges', detail: (id: Id) => `/challenges/${id}`, start: (id: Id) => `/challenges/${id}/start` },
  myChallenges: { list: '/my-challenges', personal: '/my-challenges/personal', detail: (id: Id) => `/my-challenges/${id}`, savings: (id: Id) => `/my-challenges/${id}/savings`, pause: (id: Id) => `/my-challenges/${id}/pause`, resume: (id: Id) => `/my-challenges/${id}/resume`, cancel: (id: Id) => `/my-challenges/${id}/cancel`, share: (id: Id) => `/my-challenges/${id}/share` },
  savings: { list: '/savings', detail: (id: Id) => `/savings/${id}`, correction: (id: Id) => `/savings/${id}/corrections` },
  dashboard: { home: '/dashboard', statistics: '/dashboard/statistics' },
  notifications: { list: '/notifications', readAll: '/notifications/read-all', read: (id: Id) => `/notifications/${id}/read` },
  groups: { list: '/groups', create: '/groups', discover: '/groups/discover', join: (id: Id) => `/groups/${id}/join`, members: (id: Id) => `/groups/${id}/members`, invite: (id: Id) => `/groups/${id}/members`, messages: (id: Id) => `/groups/${id}/messages`, leave: (id: Id) => `/groups/${id}/members/me` },
} as const;

export const groupChatEvents = { join: 'group:join', send: 'group:message', received: 'group:message', error: 'chat:error' } as const;

export function formatMoney(minor: number, currency: Currency = 'ZMW'): string {
  return new Intl.NumberFormat('en-ZM', { style: 'currency', currency, minimumFractionDigits: 2 }).format(minor / 100);
}
