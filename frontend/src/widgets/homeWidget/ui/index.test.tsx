import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { HomeWidget } from './index';

vi.mock('./Hero/Hero', () => ({ default: () => null }));
vi.mock('./Carousel/Carousel', () => ({ default: () => null }));
vi.mock('./Advantages/Advantages', () => ({ default: () => null }));
vi.mock('./Dashboard/Dashboard', () => ({ default: () => null }));
vi.mock('./Prices/Prices', () => ({ default: () => null }));
vi.mock('./BannerAccount/BannerAccount', () => ({ default: () => null }));
vi.mock('@/shared/config/beta', () => ({ BETA_MODE: true }));

it('offers guests a sign-in route to support', () => {
  render(<HomeWidget />);

  expect(screen.getByRole('link', { name: 'Войти для поддержки' })).toHaveAttribute('href', '/login?from=support');
});
