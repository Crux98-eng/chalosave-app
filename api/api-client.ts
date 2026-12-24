import { io, type Socket } from 'socket.io-client';

import type { ApiResponse, AuthenticatedSession, Challenge, CreateGroupRequest, CreatePersonalGoalRequest, CreateSavingsRequest, Dashboard, Group, GroupChatMessage, GroupMember, GroupMembership, Id, LoginRequest, Notification, PageMeta, Progress, RegisterRequest, SavingsEntry, Tokens, User, UserChallenge, UserSummary } from './chalosave-api';
import { routes } from './chalosave-api';

export interface TokenStore { get(): Promise<Tokens | null>; set(tokens: Tokens): Promise<void>; clear(): Promise<void>; }
export class ApiError extends Error { constructor(message: string, public readonly status: number, public readonly errors?: Array<{ field: string; message: string }>) { super(message); } }

export class ChaloSaveApi {
  constructor(private readonly baseUrl: string, private readonly tokenStore: TokenStore) {}

  private async request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
    const tokens = await this.tokenStore.get();
    const url = `${this.baseUrl}${path}`;
    const method = init.method ?? 'GET';
    console.info(`[ChaloSave API] ${method} ${url}`);
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}), ...init.headers } });
    } catch {
      throw new ApiError(`Cannot reach ${this.baseUrl}. On Android, confirm the device can access this LAN address, port 5000 is allowed through the computer firewall, and use HTTPS for production.`, 0);
    }
    console.info(`[ChaloSave API] ${method} ${path} → ${response.status}`);
    if (response.status === 401 && tokens && retry && path !== routes.auth.refresh) {
      const refreshed = await this.refresh(tokens.refreshToken); await this.tokenStore.set(refreshed);
      return this.request<T>(path, init, false);
    }
    let payload: ApiResponse<T>;
    try { payload = await response.json() as ApiResponse<T>; }
    catch { throw new ApiError('The API returned a non-JSON response. Check the backend URL and server logs.', response.status); }
    if (!response.ok || !payload.success) throw new ApiError(payload.message || 'Request failed', response.status, payload.success ? undefined : payload.errors);
    return payload.data;
  }

  private async page<T>(path: string): Promise<{ items: T[]; meta: PageMeta & { hasMore?: boolean } }> {
    const tokens = await this.tokenStore.get();
    const response = await fetch(`${this.baseUrl}${path}`, { headers: { Accept: 'application/json', ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}) } });
    const payload = await response.json() as ApiResponse<T[]>;
    if (!response.ok || !payload.success) throw new ApiError(payload.message || 'Request failed', response.status, payload.success ? undefined : payload.errors);
    return { items: payload.data, meta: payload.meta! };
  }

  register(body: RegisterRequest) { return this.request<AuthenticatedSession>(routes.auth.register, { method: 'POST', body: JSON.stringify(body) }); 
}
  login(body: LoginRequest) { return this.request<AuthenticatedSession>(routes.auth.login, { method: 'POST', body: JSON.stringify(body) });
 }
  async refresh(refreshToken: string) { const response = await fetch(`${this.baseUrl}${routes.auth.refresh}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) }); const payload = await response.json() as ApiResponse<{ tokens: Tokens }>; if (!response.ok || !payload.success) { await this.tokenStore.clear(); throw new ApiError(payload.message || 'Your session has expired', response.status); } return payload.data.tokens; }
  async logout() { const tokens = await this.tokenStore.get(); if (tokens) await this.request<unknown>(routes.auth.logout, { method: 'POST', body: JSON.stringify({ refreshToken: tokens.refreshToken }) }); await this.tokenStore.clear(); }
  me() { return this.request<{ user: User }>(routes.users.me); }
  updateProfile(body: Partial<Pick<User, 'fullName' | 'dateOfBirth' | 'profileImageUrl' | 'preferences' | 'privacy'>>) { return this.request<{ user: User }>(routes.users.me, { method: 'PATCH', body: JSON.stringify(body) }); }
  deleteAccount() { return this.request<null>(routes.users.deleteAccount, { method: 'DELETE' }); }
  dashboard() { return this.request<Dashboard>(routes.dashboard.home); }
  summary() { return this.request<UserSummary>(routes.users.summary); }
  challenges(query = '') { return this.page<Challenge>(`${routes.challenges.list}${query}`); }
  startChallenge(id: Id, startDate?: string) { return this.request<{ userChallenge: UserChallenge; progress: Progress }>(routes.challenges.start(id), { method: 'POST', body: JSON.stringify(startDate ? { startDate } : {}) }); }
  myChallenges(query = '') { return this.page<{ userChallenge: UserChallenge; progress: Progress }>(`${routes.myChallenges.list}${query}`); }
  challengeSavings(id: Id) { return this.request<SavingsEntry[]>(routes.myChallenges.savings(id)); }
  createPersonalGoal(body: CreatePersonalGoalRequest) { return this.request<{ userChallenge: UserChallenge }>(routes.myChallenges.personal, { method: 'POST', body: JSON.stringify(body) }); }
  recordSavings(body: CreateSavingsRequest, idempotencyKey: string) { return this.request<{ entry: SavingsEntry; progress: Progress; duplicate: boolean }>(routes.savings.list, { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: JSON.stringify(body) }); }
  savings(query = '') { return this.page<SavingsEntry>(`${routes.savings.list}${query}`); }
  notifications(query = '') { return this.page<Notification>(`${routes.notifications.list}${query}`); }
  groups() { return this.request<GroupMembership[]>(routes.groups.list); }
  discoverGroups(query = '?limit=50') { return this.page<Group>(`${routes.groups.discover}${query}`); }
  createGroup(body: CreateGroupRequest) { return this.request<{ group: Group }>(routes.groups.create, { method: 'POST', body: JSON.stringify(body) }); }
  joinGroup(id: Id) { return this.request<{ member: GroupMember }>(routes.groups.join(id), { method: 'POST' }); }
  groupMembers(id: Id) { return this.request<GroupMember[]>(routes.groups.members(id)); }
  inviteGroupMember(id: Id, userId: Id) { return this.request<{ member: GroupMember }>(routes.groups.invite(id), { method: 'POST', body: JSON.stringify({ userId }) }); }
  leaveGroup(id: Id) { return this.request<null>(routes.groups.leave(id), { method: 'DELETE' }); }
  groupMessages(id: Id, before?: string) {
    const query = new URLSearchParams({ limit: '50' });
    if (before) query.set('before', before);
    return this.page<GroupChatMessage>(`${routes.groups.messages(id)}?${query.toString()}`);
  }
  async connectGroupChat(): Promise<Socket> {
    const tokens = await this.tokenStore.get();
    if (!tokens) throw new ApiError('Sign in to join group chat.', 401);
    return io(new URL(this.baseUrl).origin, { auth: { token: tokens.accessToken } });
  }
}
