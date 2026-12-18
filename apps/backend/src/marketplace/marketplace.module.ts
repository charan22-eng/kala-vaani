import { RecommendationsController } from './recommendations.controller';
import { WishlistController } from './wishlist.controller';
import { AuthModule } from '../auth/auth.module';
import { Module } from '@nestjs/common';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceService } from './marketplace.service';
import { SearchModule } from '../search/search.module';

@Module({
  imports: [SearchModule, AuthModule],
  controllers: [MarketplaceController, WishlistController, RecommendationsController],
  providers: [MarketplaceService],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}
