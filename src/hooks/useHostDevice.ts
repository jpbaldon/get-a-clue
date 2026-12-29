'use client';

import { useEffect, useState } from 'react';

import { HOST_DEVICE_HEARTBEAT_MS } from '@/lib/constants';
import { claimHostDevice, getHostDeviceId, hostOpenGame, type HostDeviceRole } from '@/lib/game';

/**
 * Opens the room and claims one of the two host screens for this device, then keeps the claim fresh.
 * Returns why the screen could not be opened, or an empty string.
 */
export function useHostDevice(code: string, hostId: string | undefined, role: HostDeviceRole): string {
  const [error, setError] = useState('');

  useEffect(() => {
    if (!hostId) return undefined;
    let ignore = false;

    async function open(uid: string) {
      try {
        const exists = await hostOpenGame(code, uid);
        if (!exists) throw new Error('Room not found.');
        await claimHostDevice(code, uid, role, getHostDeviceId());
      } catch (err) {
        if (!ignore) setError(err instanceof Error ? err.message : 'Could not open this screen.');
      }
    }

    async function heartbeat(uid: string) {
      try {
        await claimHostDevice(code, uid, role, getHostDeviceId());
        // Whatever stopped this screen from opening is over, such as this device still having the other role.
        if (!ignore) setError('');
      } catch {
        // The next heartbeat tries again.
      }
    }

    void open(hostId);
    const timer = window.setInterval(() => void heartbeat(hostId), HOST_DEVICE_HEARTBEAT_MS);
    return () => {
      ignore = true;
      window.clearInterval(timer);
    };
  }, [code, hostId, role]);

  return error;
}
