import Hero from './Hero/Hero';
import Carousel from './Carousel/Carousel';
import Advantages from './Advantages/Advantages';
import Dashboard from './Dashboard/Dashboard';
import Prices from './Prices/Prices';
import { BETA_MODE } from '@/shared/config/beta';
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
    </>
  );
};
