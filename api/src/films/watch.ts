/** A streaming service or shop, such as Netflix or Canal VOD. Its name is its key. */
export interface Platform {
  name: string;
  logoUrl?: string;
}

/** Where a film can be watched in one country, from JustWatch through TMDB. Best known platforms first. */
export interface WatchOptions {
  /** TMDB's page listing every option, with links to the platforms. */
  link?: string;
  /** In a subscription, or free. */
  stream: Platform[];
  rent: Platform[];
  buy: Platform[];
}
