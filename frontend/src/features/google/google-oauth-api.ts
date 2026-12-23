import { authedFetch } from '@/lib/api-client';
import { getApiBaseUrl } from '@/lib/api-base';

export async function fetchGoogleOAuthStartUrl(): Promise<string> {
  const url = `${getApiBaseUrl()}/integrations/google/start`;
  const res = await authedFetch(url);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Start failed (${res.status})`);
  }
  const data = (await res.json()) as { url?: string };
  if (!data.url) {
    throw new Error('Invalid start response');
  }
  return data.url;
}

export async function fetchGoogleConnectionStatus(): Promise<boolean> {
  const url = `${getApiBaseUrl()}/integrations/google/status`;
  const res = await authedFetch(url);
  if (!res.ok) {
    return false;
  }
  const data = (await res.json()) as { connected?: boolean };
  return Boolean(data.connected);
}
