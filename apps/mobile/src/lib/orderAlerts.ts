import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getApiBaseUrl } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const key = 'order-push-device';
export async function registered(userId: string) {
  const value = await AsyncStorage.getItem(key);
  if (!value) return null;
  const device = JSON.parse(value);
  return device.userId === userId ? device.token as string : null;
}

export async function changeAlerts(userId: string, auth: string, language: string, enable: boolean) {
  let token = await registered(userId);
  if (enable) {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('orders', {
        name: 'Orders', importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) throw new Error('permission');
    const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  }
  if (!token) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(getApiBaseUrl() + '/notifications/' + (enable ? 'register' : 'unregister'), {
      method: 'POST', headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, language }), signal: controller.signal,
    });
    if (!res.ok) throw new Error('Registration failed');
    if (enable) await AsyncStorage.setItem(key, JSON.stringify({ userId, token }));
    else await AsyncStorage.removeItem(key);
  } finally { clearTimeout(timeout); }
}
