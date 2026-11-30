import { renderHook, waitFor } from '@testing-library/react';
import * as SecureStore from 'expo-secure-store';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComplianceProvider } from '../../../context/ComplianceProvider';
import { SecureStoreAdapter } from '../../../expo';
import { useCompliance } from '../../../hooks/useCompliance';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

const adapter = new SecureStoreAdapter();
const domain = 'api.example.com';
const consentKey = 'dressipi_user_compliance';
const credentials = {
  access_token: 'test-access-token',
  refresh_token: 'test-refresh-token',
  token_type: 'Bearer',
  expires_in: 3600,
  trackingIdentity: { profileId: 'profile', networkUserId: 'user' },
};
const legacyCredentialEntry = JSON.stringify({
  username: 'dressipi-test-client',
  password: JSON.stringify(credentials),
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('SecureStoreAdapter', () => {
  it('reads credentials and a saved opt-out in the standalone format', async () => {
    vi.mocked(SecureStore.getItemAsync)
      .mockResolvedValueOnce(legacyCredentialEntry)
      .mockResolvedValueOnce('false');

    await expect(
      adapter.getCredentials('test-client', domain)
    ).resolves.toEqual(credentials);
    await expect(adapter.getItem(consentKey)).resolves.toBe('false');
    expect(SecureStore.getItemAsync).toHaveBeenNthCalledWith(1, domain);
    expect(SecureStore.getItemAsync).toHaveBeenNthCalledWith(2, consentKey);
  });

  it.each([
    { saved: 'false', expected: false },
    { saved: null, expected: true },
  ])(
    'loads consent $expected with stored value $saved',
    async ({ saved, expected }) => {
      vi.mocked(SecureStore.getItemAsync).mockResolvedValue(saved);

      const { result } = renderHook(useCompliance, {
        wrapper: ({ children }) =>
          createElement(ComplianceProvider, {
            storageAdapter: adapter,
            defaultConsent: true,
            children,
          }),
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.hasConsented).toBe(expected);
    }
  );

  it('writes and deletes the same entries as the standalone adapter', async () => {
    await adapter.setCredentials(
      'test-client',
      domain,
      JSON.stringify(credentials)
    );
    await adapter.setItem(consentKey, 'false');
    await adapter.removeCredentials(domain);
    await adapter.removeItem(consentKey);

    expect(SecureStore.setItemAsync).toHaveBeenNthCalledWith(
      1,
      domain,
      legacyCredentialEntry,
      { requireAuthentication: false }
    );
    expect(SecureStore.setItemAsync).toHaveBeenNthCalledWith(
      2,
      consentKey,
      'false',
      { requireAuthentication: false }
    );
    expect(SecureStore.deleteItemAsync).toHaveBeenNthCalledWith(1, domain);
    expect(SecureStore.deleteItemAsync).toHaveBeenNthCalledWith(2, consentKey);
  });

  it('preserves how the standalone adapter reports native write failures', async () => {
    vi.mocked(SecureStore.setItemAsync).mockRejectedValue(
      new Error('write failed')
    );

    await expect(
      adapter.setCredentials('test-client', domain, JSON.stringify(credentials))
    ).rejects.toThrow(
      'Could not set Dressipi credentials to secure store: write failed'
    );
    await expect(adapter.setItem(consentKey, 'false')).resolves.toBeNull();
  });
});
