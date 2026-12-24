import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

import { api } from '@/api';
import type { GroupChatMessage, Id } from '@/api/chalosave-api';
import { groupChatEvents } from '@/api/chalosave-api';
import { useSession } from '@/providers/SessionProvider';

type UnreadCounts = Record<Id, number>;
type GroupChatAck = { success: boolean; message?: string };
type TrackedGroups = { userId: Id | null; ids: Id[] };
type CommunityUnreadValue = {
  unreadByGroup: UnreadCounts;
  unreadTotal: number;
  setTrackedGroups: (groupIds: Id[]) => void;
  setOpenGroup: (groupId: Id | null) => void;
  clearGroupUnread: (groupId: Id) => void;
};

const CommunityUnreadContext = createContext<CommunityUnreadValue | null>(null);
const STORAGE_KEY_PREFIX = 'chalosave.community.unread.';

function readCounts(value: string | null): UnreadCounts {
  if (!value) return {};
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Saved unread message counts have an invalid format.');
  }
  return Object.fromEntries(
    Object.entries(parsed).filter((entry): entry is [string, number] =>
      typeof entry[1] === 'number' && Number.isSafeInteger(entry[1]) && entry[1] > 0),
  );
}

function messageUserId(message: GroupChatMessage) {
  return typeof message.user === 'string' ? message.user : message.user._id;
}

export function CommunityUnreadProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const userId = user?._id ?? null;
  const currentUserId = useRef<Id | null>(userId);
  currentUserId.current = userId;
  const [unreadByGroup, setUnreadByGroup] = useState<UnreadCounts>({});
  const unreadRef = useRef<UnreadCounts>({});
  const [loadedUserId, setLoadedUserId] = useState<Id | null>(null);
  const [trackedGroups, setTrackedGroups] = useState<TrackedGroups>({ userId: null, ids: [] });
  const activeGroupId = useRef<Id | null>(null);
  const chatSocket = useRef<Socket | null>(null);
  const loadGeneration = useRef(0);
  const storageQueue = useRef(Promise.resolve());

  const queuePersist = useCallback((accountId: Id, counts: UnreadCounts) => {
    const key = `${STORAGE_KEY_PREFIX}${accountId}`;
    const write = storageQueue.current.then(() => Object.keys(counts).length
      ? SecureStore.setItemAsync(key, JSON.stringify(counts))
      : SecureStore.deleteItemAsync(key));
    storageQueue.current = write.catch((error: unknown) => {
      console.warn('[Community] Could not persist unread message counts', error);
    });
  }, []);

  const commitUnread = useCallback((accountId: Id, counts: UnreadCounts) => {
    if (currentUserId.current !== accountId) return;
    unreadRef.current = counts;
    setUnreadByGroup(counts);
    queuePersist(accountId, counts);
  }, [queuePersist]);

  const trackGroups = useCallback((groupIds: Id[]) => {
    if (!userId) return;
    const ids = [...new Set(groupIds)].sort();
    setTrackedGroups((current) => {
      if (current.userId === userId && current.ids.length === ids.length
        && current.ids.every((id, index) => id === ids[index])) return current;
      return { userId, ids };
    });
  }, [userId]);

  const clearGroupUnread = useCallback((groupId: Id) => {
    const accountId = currentUserId.current;
    if (!groupId || !accountId || !unreadRef.current[groupId]) return;
    const next = { ...unreadRef.current };
    delete next[groupId];
    commitUnread(accountId, next);
  }, [commitUnread]);

  const setOpenGroup = useCallback((groupId: Id | null) => {
    activeGroupId.current = groupId;
    if (groupId) clearGroupUnread(groupId);
  }, [clearGroupUnread]);

  useEffect(() => {
    const generation = ++loadGeneration.current;
    unreadRef.current = {};
    setUnreadByGroup({});
    setLoadedUserId(null);
    activeGroupId.current = null;
    if (!userId) return;

    let active = true;
    void SecureStore.getItemAsync(`${STORAGE_KEY_PREFIX}${userId}`).then((saved) => {
      if (!active || generation !== loadGeneration.current) return;
      let counts: UnreadCounts;
      let shouldPersist = false;
      try {
        counts = readCounts(saved);
      } catch (error) {
        console.warn('[Community] Could not read unread message counts', error);
        counts = {};
        shouldPersist = true;
      }
      if (activeGroupId.current && counts[activeGroupId.current]) {
        delete counts[activeGroupId.current];
        shouldPersist = true;
      }
      unreadRef.current = counts;
      setUnreadByGroup(counts);
      setLoadedUserId(userId);
      if (shouldPersist) queuePersist(userId, counts);
    }).catch((error: unknown) => {
      if (!active || generation !== loadGeneration.current) return;
      console.warn('[Community] Could not load unread message counts', error);
      setLoadedUserId(userId);
    });
    return () => { active = false; };
  }, [queuePersist, userId]);

  useEffect(() => {
    const client = api;
    if (!client || !userId || loadedUserId !== userId) return;
    let active = true;
    void client.groups().then((memberships) => {
      if (!active) return;
      const ids = memberships.map((membership) => membership.group._id);
      trackGroups(ids);
      const memberIds = new Set(ids);
      const validCounts = Object.fromEntries(Object.entries(unreadRef.current).filter(([id]) => memberIds.has(id)));
      if (Object.keys(validCounts).length !== Object.keys(unreadRef.current).length) commitUnread(userId, validCounts);
    }).catch((error: unknown) => {
      if (active) console.warn('[Community] Could not load groups for unread tracking', error);
    });
    return () => { active = false; };
  }, [commitUnread, loadedUserId, trackGroups, userId]);

  useEffect(() => {
    const client = api;
    const groups = trackedGroups.userId === userId ? trackedGroups.ids : [];
    if (!client || !userId || loadedUserId !== userId || !groups.length) return;
    let active = true;
    let socket: Socket | null = null;
    const handledMessages = new Set<Id>();

    const joinGroups = (connectedSocket: Socket) => {
      groups.forEach((groupId) => {
        connectedSocket.emit(groupChatEvents.join, { groupId }, (result: GroupChatAck) => {
          if (active && !result.success) {
            console.warn(`[Community] Could not join group ${groupId} chat: ${result.message ?? 'Unknown error'}`);
          }
        });
      });
    };
    const receiveMessage = (message: GroupChatMessage) => {
      if (!active || messageUserId(message) === userId || handledMessages.has(message._id)) return;
      handledMessages.add(message._id);
      if (handledMessages.size > 500) handledMessages.clear();
      if (activeGroupId.current === message.group) return;
      const next = { ...unreadRef.current, [message.group]: (unreadRef.current[message.group] ?? 0) + 1 };
      commitUnread(userId, next);
    };

    void client.connectGroupChat().then((connectedSocket) => {
      if (!active) {
        connectedSocket.disconnect();
        return;
      }
      socket = connectedSocket;
      chatSocket.current = connectedSocket;
      connectedSocket.on(groupChatEvents.received, receiveMessage);
      connectedSocket.on('connect_error', (error: Error) => {
        if (active) console.warn('[Community] Group chat connection failed', error.message);
      });
      connectedSocket.on('connect', () => joinGroups(connectedSocket));
      if (connectedSocket.connected) joinGroups(connectedSocket);
    }).catch((error: unknown) => {
      if (active) console.warn('[Community] Could not connect to group chats', error);
    });

    return () => {
      active = false;
      if (chatSocket.current === socket) chatSocket.current = null;
      socket?.disconnect();
    };
  }, [commitUnread, loadedUserId, trackedGroups, userId]);

  const unreadTotal = useMemo(
    () => Object.values(unreadByGroup).reduce((total, count) => total + count, 0),
    [unreadByGroup],
  );
  const value = useMemo(
    () => ({ unreadByGroup, unreadTotal, setTrackedGroups: trackGroups, setOpenGroup, clearGroupUnread }),
    [unreadByGroup, unreadTotal, trackGroups, setOpenGroup, clearGroupUnread],
  );

  return <CommunityUnreadContext.Provider value={value}>{children}</CommunityUnreadContext.Provider>;
}

export function useCommunityUnread() {
  const value = useContext(CommunityUnreadContext);
  if (!value) throw new Error('useCommunityUnread must be used inside CommunityUnreadProvider');
  return value;
}
