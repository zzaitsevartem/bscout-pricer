import Hero from './Hero/Hero';
import Carousel from './Carousel/Carousel';
import Advantages from './Advantages/Advantages';
import Dashboard from './Dashboard/Dashboard';
import Prices from './Prices/Prices';
import { BETA_MODE } from '@/shared/config/beta';
import Link from 'next/link';
import BannerAccount from './BannerAccount/BannerAccount';

export const HomeWidget: React.FC = () => {
  return (
    <>
      <Hero />
      <Carousel />
      <Advantages />
      <Dashboard />
      {!BETA_MODE && <Prices />}
      <BannerAccount />
      <div className="fixed bottom-5 right-5 z-40 max-sm:bottom-3 max-sm:right-3">
        <Link href="/login?from=support" className="btn-primary ml-auto flex shadow-lg">
          Войти для поддержки
        </Link>
      </div>
    </>
  );
};
