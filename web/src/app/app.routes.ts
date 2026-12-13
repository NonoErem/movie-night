import { Routes } from '@angular/router';
import { FilmSearch } from './films/film-search';
import { OurFilms } from './library/our-films';
import { TasteProfile } from './profile/taste-profile';
import { Tonight } from './tonight/tonight';

export const routes: Routes = [
  { path: '', component: FilmSearch },
  { path: 'our-films', component: OurFilms },
  { path: 'tonight', component: Tonight },
  { path: 'taste', component: TasteProfile },
];
