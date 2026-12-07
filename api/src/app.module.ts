import { Module } from '@nestjs/common';
import { FilmsController } from './films/films.controller.js';
import { FilmsService } from './films/films.service.js';
import { LibraryController } from './library/library.controller.js';
import { LibraryService } from './library/library.service.js';
import { LibraryStore } from './library/library.store.js';
import { RecommendationsController } from './recommendations/recommendations.controller.js';

@Module({
  controllers: [FilmsController, LibraryController, RecommendationsController],
  providers: [FilmsService, LibraryService, LibraryStore],
})
export class AppModule {}
