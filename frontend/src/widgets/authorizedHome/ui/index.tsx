'use client';

import React from 'react';
import { useUnit } from 'effector-react';
import { $isAuth } from '@/shared/config/store';
import { useMe, useUserAccess } from '@/models/user';
import { useTrackingUsage } from '@/models/tracking';
import { useUnreadNotificationCount } from '@/models/notification';
import { AuthorizedHero } from './AuthorizedHero';
import { TariffStrip } from './TariffStrip';
import { BETA_MODE } from '@/shared/config/beta';
import { DeviceTracking } from './DeviceTracking';
import { TrackingOverview } from './TrackingOverview';
import { QuickAccess } from './QuickAccess';
import { NotificationsFeed } from './NotificationsFeed';
import { SupportPanel } from '@/widgets/SupportPanel/ui/SupportPanel';

export const AuthorizedHome: React.FC = () => {
  const isAuth = useUnit($isAuth);
  const { data: me } = useMe({ enabled: isAuth });
  const { data: access } = useUserAccess({ enabled: isAuth });
  const { data: usage } = useTrackingUsage({ enabled: isAuth });
  const { data: unread } = useUnreadNotificationCount({ enabled: isAuth });

  return (
    <>
      <AuthorizedHero me={me} used={usage?.used} unread={unread?.unread_count} />
      {!BETA_MODE && <TariffStrip />}
      <TrackingOverview />
      {access?.effective_plan === 'advanced' && <DeviceTracking />}
      <QuickAccess used={usage?.used} />
      <NotificationsFeed />
      <SupportPanel betaActive={Boolean(access?.beta?.active)} />
    </>
  );
};
