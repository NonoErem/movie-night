import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { LibraryService } from '../library/library.service.js';
import { recommend, type Recommendations } from './recommend.js';

@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly library: LibraryService) {}

  /** GET /api/recommendations?members=id1,id2 */
  @Get()
  get(@Query('members') members: unknown): Recommendations {
    const library = this.library.get();
    const ids = new Set(typeof members === 'string' ? members.split(',') : []);
    const viewers = library.members.filter((m) => ids.has(m.id));
    if (!viewers.length) {
      throw new BadRequestException('Choose who is watching.');
    }
    return recommend(library, viewers);
  }
}
