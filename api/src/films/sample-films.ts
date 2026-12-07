import type { Film } from './film.js';

// Negative ids never collide with real TMDB ids.

export const SAMPLE_FILMS: Film[] = [
  { id: -1, title: 'Spirited Away', year: 2001, overview: 'A girl works in a bathhouse for spirits to save her parents.', genres: ['Animation', 'Family', 'Fantasy'] },
  { id: -2, title: 'The Grand Budapest Hotel', year: 2014, overview: 'A hotel concierge and a lobby boy are caught up in a theft and a murder.', genres: ['Comedy', 'Drama'] },
  { id: -3, title: 'Inception', year: 2010, overview: 'A thief who steals secrets from dreams is asked to plant an idea instead.', genres: ['Action', 'Science Fiction', 'Thriller'] },
  { id: -4, title: 'Amélie', year: 2001, overview: 'A shy waitress in Paris quietly changes the lives of people around her.', genres: ['Comedy', 'Romance'] },
  { id: -5, title: 'Paddington 2', year: 2017, overview: 'A polite bear tries to clear his name after a book is stolen.', genres: ['Animation', 'Comedy', 'Family'] },
  { id: -6, title: 'Parasite', year: 2019, overview: 'A struggling family works its way into a wealthy household.', genres: ['Comedy', 'Drama', 'Thriller'] },
  { id: -7, title: 'Knives Out', year: 2019, overview: 'A detective investigates the death of a famous crime novelist.', genres: ['Comedy', 'Mystery', 'Thriller'] },
  { id: -8, title: 'Interstellar', year: 2014, overview: 'Explorers travel through a wormhole to find a new home for humanity.', genres: ['Adventure', 'Drama', 'Science Fiction'] },
];
