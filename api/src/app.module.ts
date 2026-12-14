import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessService } from './auth/access.service.js';
import { AuthGuard } from './auth/auth.guard.js';
import { ConfigController } from './auth/config.controller.js';
import { JoinController } from './auth/join.controller.js';
import { RateLimitGuard } from './auth/rate-limit.guard.js';
import { SameOriginGuard } from './auth/same-origin.guard.js';
import { SessionController } from './auth/session.controller.js';
import { TokenVerifier } from './auth/token-verifier.js';
import { EmbeddingsService } from './embeddings/embeddings.service.js';
import { FilmsController } from './films/films.controller.js';
import { FilmsService } from './films/films.service.js';
import { LibraryController } from './library/library.controller.js';
import { LibraryService } from './library/library.service.js';
import { storageProviders } from './storage/storage.providers.js';
import { WatchService } from './films/watch.service.js';
import { RecommendationsController } from './recommendations/recommendations.controller.js';
import { RecommendationsService } from './recommendations/recommendations.service.js';
import { TasteService } from './taste/taste.service.js';
import { VoteController } from './vote/vote.controller.js';
import { VoteService } from './vote/vote.service.js';

@Module({
  controllers: [JoinController, SessionController, ConfigController, FilmsController, LibraryController, RecommendationsController, VoteController],
  providers: [{ provide: APP_GUARD, useClass: SameOriginGuard }, { provide: APP_GUARD, useClass: AuthGuard }, { provide: APP_GUARD, useClass: RateLimitGuard }, TokenVerifier, AccessService, EmbeddingsService, FilmsService, LibraryService, ...storageProviders, RecommendationsService, TasteService, VoteService, WatchService],
})
export class AppModule {}
