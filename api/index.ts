import * as SecureStore from 'expo-secure-store';

import { ChaloSaveApi, type TokenStore } from './api-client';
import type { Tokens } from './chalosave-api';

const SESSION_KEY = 'chalosave.session.tokens';
const tokenStore: TokenStore = {
  async get() { const saved = await SecureStore.getItemAsync(SESSION_KEY); return saved ? JSON.parse(saved) as Tokens : null; },
  set(tokens) { return SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(tokens)); },
  clear() { return SecureStore.deleteItemAsync(SESSION_KEY); },
};

const baseUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
console.info(`[ChaloSave API] Using ${baseUrl ?? 'no configured API URL'}`);

export const api = baseUrl ? new ChaloSaveApi(baseUrl, tokenStore) : null;
export const apiConfigurationError = 'Set EXPO_PUBLIC_API_URL to your backend URL ending in /api/v1, then restart Expo.';
export async function hasStoredSession() { return (await tokenStore.get()) !== null; }
export async function persistTokens(tokens: Tokens) { return tokenStore.set(tokens); }
export async function clearTokens() { return tokenStore.clear(); }
