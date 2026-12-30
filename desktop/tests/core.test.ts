// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { demoUrlError } from '../src/utils';
import { mockFindings } from '../src/services/mock/findings';
import { mockHistory } from '../src/services/mock/history';
import { FINDINGS } from '../src/mock/data';
import { applyFixes, getState, resetAll, set, startScan, recordConsent, hasConsent, latestScan } from '../src/hooks/store';

beforeEach(() => resetAll());

describe('honesty rules', () => {
  it('never reports an uncheckable area as PASS', () => {
    const areas = mockFindings.areaStatuses([]);
    for (const id of ['backups', 'bots', 'payments', 'password-reset']) expect(areas[id]).toBe('NOT VERIFIED');
    expect(Object.keys(areas)).toHaveLength(15);
  });
  it('only accepts reserved demo addresses', () => {
    expect(demoUrlError('https://shop.example')).toBe('');
    expect(demoUrlError('https://google.com')).not.toBe('');
    expect(demoUrlError('https://badexample.com')).not.toBe('');
    expect(demoUrlError('http://shop.example')).not.toBe('');
  });
  it('contains no unmasked secrets in mock data', () => {
    expect(JSON.stringify(FINDINGS)).not.toMatch(/sk_(live|test)_[A-Za-z0-9]|AIza[0-9A-Za-z_-]{10}|ghp_[A-Za-z0-9]{10}/);
  });
});

describe('workflow', () => {
  it('keeps an applied fix unverified until a rescan', async () => {
    set({ githubConnected: true });
    recordConsent('authorisation:corner-shop', true); recordConsent('gemini', true);
    await applyFixes('corner-shop', ['idor']);
    expect(getState().projects[0].findingStates.idor).toBe('fix-applied');
    await startScan('corner-shop', 'verify', 1);
    expect(getState().projects[0].findingStates.idor).toBe('resolved');
    const scan = latestScan(getState(), 'corner-shop')!;
    expect(scan.findingIds).not.toContain('idor');
    expect(scan.areas.permissions).toBe('FAIL'); // the other permissions finding remains
  });
  it('does not save a report when GitHub is disconnected or a scan fails', async () => {
    const before = getState().scans.length;
    await startScan('corner-shop', 'manual', 1);
    expect(getState().run?.status).toBe('error');
    recordConsent('authorisation:corner-shop', true); recordConsent('gemini', true);
    set({ githubConnected: true, sim: { offline: false, denied: false, failScan: true } });
    await startScan('corner-shop', 'manual', 1);
    expect(getState().run?.message).toContain('Dependency analysis');
    expect(getState().scans).toHaveLength(before);
  });
  it('records consent with version and date, and honours withdrawal', () => {
    recordConsent('gemini', true);
    expect(hasConsent(getState(), 'gemini')).toBe(true);
    recordConsent('gemini', false);
    expect(hasConsent(getState(), 'gemini')).toBe(false);
    expect(getState().consents[0]).toMatchObject({ item: 'gemini', granted: false });
    expect(getState().consents[0].version).toBeTruthy();
  });
  it('never scans without permission and Gemini consent, whatever the entry point', async () => {
    set({ githubConnected: true });
    const before = getState().scans.length;
    await startScan('corner-shop', 'verify', 1);
    expect(getState().run?.message).toContain('Permission to test');
    recordConsent('authorisation:corner-shop', true);
    await startScan('corner-shop', 'push', 1);
    expect(getState().run?.message).toContain('Gemini');
    expect(getState().scans).toHaveLength(before);
  });
  it('compares two reports', () => {
    const scan = (ids: string[]) => ({ id: 'x', projectId: 'p', date: '', trigger: 'manual' as const, findingIds: ids, areas: {} });
    expect(mockHistory.compare(scan(['a', 'b']), scan(['b', 'c']))).toEqual({ added: ['c'], resolved: ['a'], unchanged: ['b'] });
  });
});
