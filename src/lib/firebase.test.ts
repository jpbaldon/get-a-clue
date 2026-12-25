import { expect, it } from 'vitest';

import { describeFirebaseError, isIpHostname, isPermissionDenied } from './firebase';

it('recognizes permission errors from both databases', () => {
  expect(isPermissionDenied(new Error('PERMISSION_DENIED: Permission denied'))).toBe(true);
  expect(isPermissionDenied({ code: 'permission-denied' })).toBe(true);
  expect(isPermissionDenied(new Error('network down'))).toBe(false);
  expect(isPermissionDenied(null)).toBe(false);
});

it('explains known errors and passes others through', () => {
  expect(describeFirebaseError({ code: 'auth/unauthorized-domain' })).toContain('does not allow this address');
  expect(describeFirebaseError(new Error('permission_denied at /games'))).toContain('Permission denied');
  expect(describeFirebaseError(new Error('Room not found.'))).toBe('Room not found.');
  expect(describeFirebaseError('odd')).toBe('Something went wrong.');
});

it('spots IP address hosts', () => {
  expect(isIpHostname('192.168.1.20')).toBe(true);
  expect(isIpHostname('localhost')).toBe(false);
  expect(isIpHostname()).toBe(false);
});
