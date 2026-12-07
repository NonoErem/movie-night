import { Controller, Get, Query } from '@nestjs/common';
import type { Recommendations } from './recommend.js';
import { RecommendationsService } from './recommendations.service.js';

@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}

  /** GET /api/recommendations?members=id1,id2 (add &method=genres to leave Gemini out) */
  @Get()
  async get(
    @Query('members') members: unknown,
    @Query('method') method?: string,
  ): Promise<Recommendations> {
    const ids = typeof members === 'string' ? members.split(',') : [];
    const { suggestions, ruledOut } = await this.recommendations.forMembers(ids, method);
    return { suggestions, ruledOut };
  }
}
