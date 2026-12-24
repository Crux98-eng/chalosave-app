import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { Socket } from 'socket.io-client';

import { api } from '@/api';
import type { Group, GroupChatMessage, GroupMember, GroupMembership, Id } from '@/api/chalosave-api';
import { groupChatEvents } from '@/api/chalosave-api';
import { PageTitle, PrimaryButton, Screen, SectionTitle, ui } from '@/components/AppUI';
import { palette } from '@/constants/Colors';
import { useCommunityUnread } from '@/providers/CommunityUnreadProvider';
import { useSession } from '@/providers/SessionProvider';

const REFRESH_COOLDOWN_MS = 30_000;
const CHAT_HISTORY_LIMIT = 50;
type ChatAck = { success: true; data: { groupId?: Id; message?: GroupChatMessage } } | { success: false; message: string };
type InFlightGroupsLoad = { userId: Id; promise: Promise<void> };
type GroupPrivacy = Group['privacy'];

function userNameOf(value: GroupMember['user'] | GroupChatMessage['user']): string {
  return typeof value === 'string' ? 'ChaloSave member' : value.fullName;
}

function mergeMessages(...lists: GroupChatMessage[][]) {
  const messagesById = new Map<string, GroupChatMessage>();
  lists.flat().forEach((message) => messagesById.set(message._id, message));
  return [...messagesById.values()].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

const CommunityScreen = () => {
  const { user } = useSession();
  const { unreadByGroup, setTrackedGroups, setOpenGroup, clearGroupUnread } = useCommunityUnread();
  const userId = user?._id ?? null;
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<GroupMembership[]>([]);
  const [discoverableGroups, setDiscoverableGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [messages, setMessages] = useState<GroupChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [loadingGroup, setLoadingGroup] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [chatError, setChatError] = useState('');
  const [draft, setDraft] = useState('');
  const [tab, setTab] = useState<'mine' | 'discover'>('mine');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupPrivacy, setGroupPrivacy] = useState<GroupPrivacy>('PUBLIC');
  const [memberSavingsVisible, setMemberSavingsVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyGroupId, setBusyGroupId] = useState<Id | null>(null);
  const [inviteId, setInviteId] = useState('');
  const [inviting, setInviting] = useState(false);
  const inFlight = useRef<InFlightGroupsLoad | null>(null);
  const lastLoad = useRef<{ userId: Id; completedAt: number } | null>(null);
  const loadGeneration = useRef(0);
  const chatSocket = useRef<Socket | null>(null);

  const loadGroups = useCallback(() => {
    const client = api;
    if (!client || !userId) {
      loadGeneration.current += 1;
      setGroups([]);
      setDiscoverableGroups([]);
      setSelectedGroup(null);
      setLoading(false);
      return Promise.resolve();
    }
    if (inFlight.current?.userId === userId) return inFlight.current.promise;
    if (lastLoad.current?.userId === userId && Date.now() - lastLoad.current.completedAt < REFRESH_COOLDOWN_MS) {
      return Promise.resolve();
    }

    setLoading(true);
    const requestGeneration = ++loadGeneration.current;
    const request = (async () => {
      try {
        const [nextGroups, nextDiscoverable] = await Promise.all([
          client.groups(),
          client.discoverGroups('?limit=100'),
        ]);
        if (requestGeneration !== loadGeneration.current) return;
        setGroups(nextGroups);
        setDiscoverableGroups(nextDiscoverable.items);
        lastLoad.current = { userId, completedAt: Date.now() };
      } catch (error) {
        if (requestGeneration === loadGeneration.current) {
          Alert.alert('Could not load community groups', error instanceof Error ? error.message : 'Please try again.');
        }
      } finally {
        if (requestGeneration === loadGeneration.current) setLoading(false);
      }
    })();
    inFlight.current = { userId, promise: request };
    void request.then(() => {
      if (inFlight.current?.promise === request) inFlight.current = null;
    });
    return request;
  }, [userId]);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    void loadGroups();
    return () => setFocused(false);
  }, [loadGroups]));

  useEffect(() => {
    setTrackedGroups(groups.map((membership) => membership.group._id));
  }, [groups, setTrackedGroups]);

  useEffect(() => {
    setOpenGroup(focused ? selectedGroup?._id ?? null : null);
    return () => setOpenGroup(null);
  }, [focused, selectedGroup, setOpenGroup]);

  useEffect(() => {
    const client = api;
    const group = selectedGroup;
    if (!focused || !client || !userId || !group) return;
    let active = true;
    let socket: Socket | null = null;
    setLoadingGroup(true);
    setChatReady(false);
    setChatError('');
    setMembers([]);
    setMessages([]);
    setHasMoreMessages(false);

    const receiveMessage = (message: GroupChatMessage) => {
      if (!active || message.group !== group._id) return;
      setMessages((current) => mergeMessages(current, [message]));
    };
    const joinGroupRoom = (connectedSocket: Socket) => {
      connectedSocket.emit(groupChatEvents.join, { groupId: group._id }, (result: ChatAck) => {
        if (!active) return;
        if (result.success) {
          setChatReady(true);
          setChatError('');
        } else {
          setChatError(result.message);
        }
      });
    };

    void Promise.all([client.groupMembers(group._id), client.groupMessages(group._id)])
      .then(([nextMembers, result]) => {
        if (!active) return;
        setMembers(nextMembers);
        setMessages((current) => mergeMessages(current, result.items));
        setHasMoreMessages(result.meta.hasMore === true);
      })
      .catch((error: unknown) => {
        if (active) Alert.alert('Could not load this group', error instanceof Error ? error.message : 'Please try again.');
      })
      .finally(() => {
        if (active) setLoadingGroup(false);
      });

    void client.connectGroupChat().then((connectedSocket) => {
      if (!active) {
        connectedSocket.disconnect();
        return;
      }
      socket = connectedSocket;
      chatSocket.current = connectedSocket;
      connectedSocket.on(groupChatEvents.received, receiveMessage);
      connectedSocket.on(groupChatEvents.error, (result: { message?: string }) => {
        if (active) setChatError(result.message || 'Group chat could not process that request.');
      });
      connectedSocket.on('connect_error', (error: Error) => {
        if (active) {
          setChatReady(false);
          setChatError(error.message || 'Could not connect to group chat.');
        }
      });
      connectedSocket.on('connect', () => joinGroupRoom(connectedSocket));
      if (connectedSocket.connected) joinGroupRoom(connectedSocket);
    }).catch((error: unknown) => {
      if (active) setChatError(error instanceof Error ? error.message : 'Could not connect to group chat.');
    });

    return () => {
      active = false;
      if (chatSocket.current === socket) chatSocket.current = null;
      socket?.disconnect();
    };
  }, [focused, selectedGroup, userId]);

  const createGroup = async () => {
    const client = api;
    const name = groupName.trim();
    const description = groupDescription.trim();
    if (!client) {
      Alert.alert('API unavailable', 'Reconnect to the service and try again.');
      return;
    }
    if (name.length < 2 || name.length > 100) {
      Alert.alert('Check the group name', 'Use between 2 and 100 characters.');
      return;
    }
    if (description.length > 1000) {
      Alert.alert('Description is too long', 'Use 1,000 characters or fewer.');
      return;
    }
    setCreating(true);
    try {
      const result = await client.createGroup({
        name,
        ...(description ? { description } : {}),
        privacy: groupPrivacy,
        memberSavingsVisible,
      });
      const membership = { group: result.group, role: 'OWNER' as const };
      setGroups((current) => [membership, ...current.filter((item) => item.group._id !== result.group._id)]);
      setDiscoverableGroups((current) => current.filter((item) => item._id !== result.group._id));
      setSelectedGroup(result.group);
      setShowCreateForm(false);
      setGroupName('');
      setGroupDescription('');
    } catch (error) {
      Alert.alert('Could not create group', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const joinGroup = async (group: Group) => {
    if (!api) return;
    setBusyGroupId(group._id);
    try {
      await api.joinGroup(group._id);
      setGroups((current) => [{ group, role: 'MEMBER' }, ...current.filter((item) => item.group._id !== group._id)]);
      setDiscoverableGroups((current) => current.filter((item) => item._id !== group._id));
      setSelectedGroup(group);
    } catch (error) {
      Alert.alert('Could not join group', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusyGroupId(null);
    }
  };

  const leaveGroup = () => {
    const client = api;
    if (!selectedGroup || !client) return;
    const group = selectedGroup;
    Alert.alert('Leave this group?', `You will leave ${group.name} and its chat.`, [
      { text: 'Stay', style: 'cancel' },
      {
        text: 'Leave group',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setBusyGroupId(group._id);
            try {
              await client.leaveGroup(group._id);
              clearGroupUnread(group._id);
              setGroups((current) => [...current.filter((item) => item.group._id !== group._id)]);
              setDiscoverableGroups((current) => group.privacy === 'PUBLIC' ? [group, ...current] : current);
              setSelectedGroup(null);
            } catch (error) {
              Alert.alert('Could not leave group', error instanceof Error ? error.message : 'Please try again.');
            } finally {
              setBusyGroupId(null);
            }
          })();
        },
      },
    ]);
  };

  const loadOlderMessages = async () => {
    const client = api;
    if (!client || !selectedGroup || !messages.length || loadingOlderMessages) return;
    setLoadingOlderMessages(true);
    try {
      const result = await client.groupMessages(selectedGroup._id, messages[0].createdAt);
      setMessages((current) => mergeMessages(result.items, current));
      setHasMoreMessages(result.meta.hasMore === true);
    } catch (error) {
      Alert.alert('Could not load earlier messages', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const inviteMember = async () => {
    if (!api || !selectedGroup) return;
    const id = inviteId.trim();
    if (!/^[a-f\d]{24}$/i.test(id)) {
      Alert.alert('Check the member ID', 'Enter a valid 24-character account ID.');
      return;
    }
    setInviting(true);
    try {
      await api.inviteGroupMember(selectedGroup._id, id);
      setInviteId('');
      setMembers(await api.groupMembers(selectedGroup._id));
    } catch (error) {
      Alert.alert('Could not add member', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setInviting(false);
    }
  };

  const sendMessage = () => {
    const text = draft.trim();
    const socket = chatSocket.current;
    if (!text || !selectedGroup || !socket || !chatReady) return;
    if (text.length > 2000) {
      setChatError('Messages must be 2,000 characters or fewer.');
      return;
    }
    socket.emit(groupChatEvents.send, { groupId: selectedGroup._id, text }, (result: ChatAck) => {
      if (!result.success) {
        setChatError(result.message);
        return;
      }
      setDraft('');
      setChatError('');
    });
  };

  if (!user) {
    return <Screen><PageTitle eyebrow="Together feels lighter" title="Community" /><View style={[ui.card, styles.emptyCard]}><Text style={styles.heading}>Find your saving circle</Text><Text style={styles.body}>Sign in to discover groups, create a circle, and chat with its members.</Text><PrimaryButton label="Sign in" onPress={() => router.push('/login')} /></View></Screen>;
  }

  const selectedMembership = groups.find((item) => item.group._id === selectedGroup?._id);

  return (
    <Screen>
      <PageTitle eyebrow="Together feels lighter" title="Community" action={selectedGroup ? <Pressable onPress={() => setSelectedGroup(null)}><Text style={styles.back}>‹ Groups</Text></Pressable> : undefined} />

      {selectedGroup ? (
        <View style={styles.groupDetails}>
          <View style={[ui.card, styles.groupHeader]}>
            <View style={styles.groupHeaderRow}>
              <View style={styles.groupCopy}>
                <Text style={styles.groupName}>{selectedGroup.name}</Text>
                <Text style={styles.groupMeta}>{selectedGroup.privacy.replace('_', ' ')} · {members.length} members</Text>
              </View>
              {selectedMembership?.role === 'MEMBER' ? <Pressable disabled={busyGroupId === selectedGroup._id} onPress={leaveGroup}><Text style={styles.leave}>Leave</Text></Pressable> : null}
            </View>
            {selectedGroup.description ? <Text style={styles.body}>{selectedGroup.description}</Text> : null}
          </View>

          <View style={[ui.card, styles.membersCard]}>
            <SectionTitle title="Members" />
            {loadingGroup ? <ActivityIndicator color={palette.rose} /> : members.length ? members.map((member) => (
              <View key={member._id} style={styles.memberRow}>
                <Text style={styles.memberName}>{userNameOf(member.user)}</Text>
                <Text style={styles.memberRole}>{member.role.toLowerCase()}</Text>
              </View>
            )) : <Text style={styles.body}>No members to show.</Text>}
            {selectedMembership?.role === 'OWNER' ? (
              <View style={styles.inviteRow}>
                <TextInput value={inviteId} onChangeText={setInviteId} placeholder="Member account ID" placeholderTextColor={palette.mauve} style={[styles.input, styles.inviteInput]} autoCapitalize="none" accessibilityLabel="Member account ID" />
                <Pressable disabled={inviting} onPress={() => void inviteMember()} style={styles.smallButton}><Text style={styles.smallButtonText}>{inviting ? '…' : 'Add'}</Text></Pressable>
              </View>
            ) : null}
          </View>

          <View style={[ui.card, styles.chatCard]}>
            <View style={styles.chatTitle}><SectionTitle title="Group chat" /><Text style={[styles.chatStatus, chatReady ? styles.connected : styles.disconnected]}>{chatReady ? 'Live' : 'Connecting'}</Text></View>
            {hasMoreMessages ? <Pressable disabled={loadingOlderMessages} onPress={() => void loadOlderMessages()}><Text style={styles.loadOlder}>{loadingOlderMessages ? 'Loading…' : 'Load earlier messages'}</Text></Pressable> : null}
            {messages.length ? messages.slice(-CHAT_HISTORY_LIMIT).map((message) => {
              const mine = typeof message.user !== 'string' && message.user._id === userId;
              return (
                <View key={message._id} style={[styles.message, mine && styles.ownMessage]}>
                  <Text style={styles.messageSender}>{mine ? 'You' : userNameOf(message.user)}</Text>
                  <Text style={styles.messageText}>{message.text}</Text>
                </View>
              );
            }) : <Text style={styles.body}>{loadingGroup ? 'Loading messages…' : 'No messages yet. Start the conversation.'}</Text>}
            {chatError ? <Text style={styles.error}>{chatError}</Text> : null}
            <View style={styles.composer}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={chatReady ? 'Write a message' : 'Connecting to chat…'}
                placeholderTextColor={palette.mauve}
                style={[styles.input, styles.messageInput]}
                editable={chatReady}
                multiline
                maxLength={2000}
                accessibilityLabel="Group chat message"
              />
              <Pressable disabled={!chatReady || !draft.trim()} onPress={sendMessage} style={[styles.smallButton, (!chatReady || !draft.trim()) && styles.disabledButton]}>
                <Text style={styles.smallButtonText}>Send</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : (
        <>
          <View style={styles.topActions}>
            <Text style={styles.body}>Create a supportive circle or join a public group.</Text>
            <Pressable onPress={() => setShowCreateForm((visible) => !visible)} style={styles.createAction}><Text style={styles.createActionText}>{showCreateForm ? 'Close' : '+ Create'}</Text></Pressable>
          </View>

          {showCreateForm ? (
            <View style={[ui.card, styles.form]}>
              <Text style={styles.formTitle}>Create a group</Text>
              <TextInput value={groupName} onChangeText={setGroupName} placeholder="Group name" placeholderTextColor={palette.mauve} style={styles.input} maxLength={100} accessibilityLabel="Group name" />
              <TextInput value={groupDescription} onChangeText={setGroupDescription} placeholder="Description (optional)" placeholderTextColor={palette.mauve} style={[styles.input, styles.descriptionInput]} maxLength={1000} multiline accessibilityLabel="Group description" />
              <Text style={styles.fieldLabel}>Who can find this group?</Text>
              <View style={styles.privacyChoices}>
                {(['PUBLIC', 'PRIVATE', 'INVITE_ONLY'] as const).map((privacy) => (
                  <Pressable key={privacy} onPress={() => setGroupPrivacy(privacy)} style={[styles.privacyChoice, groupPrivacy === privacy && styles.privacyChoiceActive]}>
                    <Text style={[styles.privacyChoiceText, groupPrivacy === privacy && styles.privacyChoiceTextActive]}>{privacy.replace('_', ' ')}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.switchRow}><Text style={styles.body}>Show member savings amounts</Text><Switch value={memberSavingsVisible} onValueChange={setMemberSavingsVisible} trackColor={{ false: '#E7D5DE', true: palette.blush }} thumbColor={memberSavingsVisible ? palette.rose : '#FFFFFF'} accessibilityLabel="Show member savings amounts" /></View>
              <PrimaryButton label={creating ? 'Creating…' : 'Create group'} onPress={() => void createGroup()} compact />
            </View>
          ) : null}

          <View style={styles.tabs}>
            <Pressable onPress={() => setTab('mine')} style={[styles.tab, tab === 'mine' && styles.activeTab]}><Text style={[styles.tabText, tab === 'mine' && styles.activeTabText]}>My groups ({groups.length})</Text></Pressable>
            <Pressable onPress={() => setTab('discover')} style={[styles.tab, tab === 'discover' && styles.activeTab]}><Text style={[styles.tabText, tab === 'discover' && styles.activeTabText]}>Discover</Text></Pressable>
          </View>

          {loading ? <ActivityIndicator color={palette.rose} /> : tab === 'mine' ? (
            groups.length ? groups.map((membership) => <GroupCard key={membership.group._id} group={membership.group} detail={membership.role.toLowerCase()} unreadCount={unreadByGroup[membership.group._id] ?? 0} onPress={() => setSelectedGroup(membership.group)} />) : <View style={[ui.card, styles.emptyCard]}><Text style={styles.heading}>Your circles start here</Text><Text style={styles.body}>Create a group or discover public groups to start saving together.</Text></View>
          ) : discoverableGroups.filter((group) => !groups.some((membership) => membership.group._id === group._id)).length ? (
            discoverableGroups.filter((group) => !groups.some((membership) => membership.group._id === group._id)).map((group) => (
              <GroupCard key={group._id} group={group} detail="Public group" action={busyGroupId === group._id ? 'Joining…' : 'Join'} disabled={busyGroupId === group._id} onPress={() => void joinGroup(group)} />
            ))
          ) : <View style={[ui.card, styles.emptyCard]}><Text style={styles.heading}>No public groups yet</Text><Text style={styles.body}>Check back later or create a public group for others to discover.</Text></View>}
        </>
      )}
    </Screen>
  );
};

function GroupCard({ group, detail, action, unreadCount = 0, disabled = false, onPress }: { group: Group; detail: string; action?: string; unreadCount?: number; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={({ pressed }) => [ui.card, styles.groupCard, pressed && styles.pressed]}>
      <View style={styles.groupCopy}><Text style={styles.groupName}>{group.name}</Text><Text style={styles.groupMeta}>{detail} · {group.privacy.replace('_', ' ')}</Text>{group.description ? <Text style={styles.groupDescription} numberOfLines={2}>{group.description}</Text> : null}</View>
      {action ? <Text style={styles.joinAction}>{action}</Text> : unreadCount > 0 ? <Text style={styles.unreadBadge}>{unreadCount > 99 ? '99+' : unreadCount}</Text> : <Text style={styles.cardChevron}>›</Text>}
    </Pressable>
  );
}

export default CommunityScreen;

const styles = StyleSheet.create({
  emptyCard: { gap: 10 },
  heading: { color: palette.plum, fontSize: 17, fontWeight: '800' },
  body: { color: palette.mauve, fontSize: 12, lineHeight: 18 },
  back: { color: palette.rose, fontSize: 13, fontWeight: '800' },
  topActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  createAction: { backgroundColor: palette.rose, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 10 },
  createActionText: { color: palette.white, fontSize: 12, fontWeight: '800' },
  form: { gap: 12 },
  formTitle: { color: palette.plum, fontSize: 16, fontWeight: '800' },
  input: { minHeight: 48, borderWidth: 1, borderColor: palette.border, backgroundColor: '#FFFCFD', borderRadius: 13, paddingHorizontal: 13, paddingVertical: 11, color: palette.plum, fontSize: 13 },
  descriptionInput: { minHeight: 72, textAlignVertical: 'top' },
  fieldLabel: { color: palette.plum, fontSize: 12, fontWeight: '700' },
  privacyChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  privacyChoice: { borderRadius: 20, backgroundColor: palette.softPink, paddingVertical: 8, paddingHorizontal: 10 },
  privacyChoiceActive: { backgroundColor: palette.rose },
  privacyChoiceText: { color: palette.mauve, fontSize: 10, fontWeight: '700' },
  privacyChoiceTextActive: { color: palette.white },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tabs: { flexDirection: 'row', backgroundColor: '#F5E7EE', borderRadius: 14, padding: 4 },
  tab: { flex: 1, borderRadius: 11, alignItems: 'center', paddingVertical: 10 },
  activeTab: { backgroundColor: palette.white },
  tabText: { color: palette.mauve, fontSize: 12, fontWeight: '700' },
  activeTabText: { color: palette.roseDark },
  groupCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 15 },
  groupCopy: { flex: 1, gap: 4 },
  groupName: { color: palette.plum, fontSize: 15, fontWeight: '800' },
  groupMeta: { color: palette.mauve, fontSize: 10, textTransform: 'capitalize' },
  groupDescription: { color: palette.mauve, fontSize: 11, lineHeight: 16, marginTop: 2 },
  joinAction: { color: palette.rose, fontSize: 12, fontWeight: '800' },
  cardChevron: { color: palette.rose, fontSize: 22, fontWeight: '700' },
  unreadBadge: { overflow: 'hidden', borderRadius: 12, minWidth: 24, textAlign: 'center', color: palette.white, backgroundColor: '#D94D83', fontSize: 11, fontWeight: '800', paddingHorizontal: 7, paddingVertical: 4 },
  pressed: { opacity: 0.85 },
  groupDetails: { gap: 12 },
  groupHeader: { gap: 10 },
  groupHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  leave: { color: '#B4233F', fontSize: 12, fontWeight: '800' },
  membersCard: { gap: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: palette.border, paddingVertical: 8 },
  memberName: { color: palette.plum, fontSize: 12, fontWeight: '700' },
  memberRole: { color: palette.mauve, fontSize: 10, textTransform: 'capitalize' },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  inviteInput: { flex: 1 },
  smallButton: { minHeight: 43, minWidth: 58, borderRadius: 12, backgroundColor: palette.rose, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  smallButtonText: { color: palette.white, fontSize: 12, fontWeight: '800' },
  chatCard: { gap: 11 },
  chatTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chatStatus: { fontSize: 10, fontWeight: '800' },
  connected: { color: palette.green },
  disconnected: { color: palette.mauve },
  loadOlder: { color: palette.rose, fontSize: 11, fontWeight: '700', textAlign: 'center', paddingVertical: 4 },
  message: { alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: '#F8EDF2', borderRadius: 14, padding: 10, gap: 3 },
  ownMessage: { alignSelf: 'flex-end', backgroundColor: '#FCE2ED' },
  messageSender: { color: palette.roseDark, fontSize: 9, fontWeight: '800' },
  messageText: { color: palette.plum, fontSize: 12, lineHeight: 17 },
  error: { color: '#B4233F', fontSize: 11, lineHeight: 16 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  messageInput: { flex: 1, maxHeight: 110, textAlignVertical: 'top' },
  disabledButton: { opacity: 0.5 },
});
