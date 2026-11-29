'use client';
import { useState } from 'react';
import { useUnit } from 'effector-react';
import { $isAuth } from '@/shared/config/store';
import { trackingGate, useDeviceTrackingMutation, useTrackedDevices } from '@/models/tracking';
import { useUserAccess } from '@/models/user';
import { RemoveTrackingDialog } from './RemoveTrackingDialog';

export function DeviceTrackButton({ id, name }: { id: number; name: string }) {
  const [removing, setRemoving] = useState(false);
  const isAuth = useUnit($isAuth);
  const access = useUserAccess({ enabled: isAuth });
  const enabled = isAuth && access.data?.effective_plan === 'advanced';
  const devices = useTrackedDevices(enabled);
  const mutation = useDeviceTrackingMutation();
  if (!enabled) return null;
  const tracked = devices.data?.some((device) => device.id === id) ?? false;
  return (
    <div className="py-4">
      <button
        className="btn-secondary btn-sm"
        disabled={devices.isPending || devices.isError || mutation.isPending}
        onClick={() => {
          if (tracked) {
            mutation.reset();
            setRemoving(true);
          } else {
            mutation.mutate({ id });
          }
        }}
      >
        {tracked ? 'Перестать отслеживать устройство' : 'Отслеживать новые запчасти'}
      </button>
      {(devices.isError || mutation.isError) && (
        <p role="alert">
          {trackingGate(mutation.error)?.message ?? `Не удалось изменить отслеживание ${name}. Попробуйте ещё раз.`}
        </p>
      )}
      {removing && (
        <RemoveTrackingDialog
          name={name}
          pending={mutation.isPending}
          error={mutation.isError}
          onCancel={() => setRemoving(false)}
          onConfirm={() => mutation.mutate(
            { id, remove: true },
            { onSuccess: () => setRemoving(false) },
          )}
        />
      )}
    </div>
  );
}
