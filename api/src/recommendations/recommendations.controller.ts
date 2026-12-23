import { Controller, Get, Query, Req } from '@nestjs/common';
import { COSTLY, Limited } from '../auth/rate-limit.guard.js';
import { genresLeftOut } from '../films/tmdb-genres.js';
import { platformSearch } from '../films/watch.service.js';
import { LibraryService } from '../library/library.service.js';
import type { Recommendations } from './recommend.js';
import { RecommendationsService } from './recommendations.service.js';

@Controller('recommendations')
export class RecommendationsController {
  constructor(
    private readonly recommendations: RecommendationsService,
    private readonly library: LibraryService,
  ) {}

  /**
   * GET /api/recommendations?members=id1,id2 (add &method=genres to leave Gemini out, and
   * &country=FR&platforms=Netflix,Canal%2B to look for new films on those platforms only, and &without=Animation,Horror to leave those genres out tonight)
   */
  @Limited(COSTLY)
  @Get()
  async get(
    @Req() { email }: { email?: string },
    @Query('members') members: unknown,
    @Query('method') method?: string,
    @Query('country') country?: unknown,
    @Query('platforms') platforms?: unknown,
    @Query('without') without?: unknown,
  ): Promise<Recommendations> {
    const on = platformSearch(country, platforms);
    const leftOut = genresLeftOut(without);
    const ids = typeof members === 'string' ? members.split(',') : [];
    this.library.checkVisible(await this.library.get(), ids, email);
    const { suggestions, ruledOut } = await this.recommendations.forMembers(ids, method, on, leftOut);
    return { suggestions, ruledOut };
  }
}
