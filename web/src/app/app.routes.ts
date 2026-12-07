import { Routes } from '@angular/router';
import { FilmSearch } from './films/film-search';
import { OurFilms } from './library/our-films';
import { Tonight } from './tonight/tonight';

export const routes: Routes = [
  { path: '', component: FilmSearch },
  { path: 'our-films', component: OurFilms },
  { path: 'tonight', component: Tonight },
];
