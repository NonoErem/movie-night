import { Controller, Get, Query, Req } from '@nestjs/common';
import { COSTLY, Limited } from '../auth/rate-limit.guard.js';
import { LibraryService } from '../library/library.service.js';
import type { Recommendations } from './recommend.js';
import { RecommendationsService } from './recommendations.service.js';

@Controller('recommendations')
export class RecommendationsController {
  constructor(
    private readonly recommendations: RecommendationsService,
    private readonly library: LibraryService,
  ) {}

  /** GET /api/recommendations?members=id1,id2 (add &method=genres to leave Gemini out) */
  @Limited(COSTLY)
  @Get()
  async get(
    @Req() { email }: { email?: string },
    @Query('members') members: unknown,
    @Query('method') method?: string,
  ): Promise<Recommendations> {
    const ids = typeof members === 'string' ? members.split(',') : [];
    this.library.checkVisible(await this.library.get(), ids, email);
    const { suggestions, ruledOut } = await this.recommendations.forMembers(ids, method);
    return { suggestions, ruledOut };
  }
}
