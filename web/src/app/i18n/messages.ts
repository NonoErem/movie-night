/*
 * Every word the app shows, once per language. French has the type of English,
 * so a missing or misspelt entry stops the build.
 */

import { MAX_STARS } from '../library/rating';

/** The languages of the app. */
export type Language = 'en' | 'fr';

/** Why a film was ranked as it was, as the API sends it. */
export type Reason =
  | { key: 'onWatchlist' | 'unrated' }
  | { key: 'rated'; name: string; stars: number }
  | { key: 'likes' | 'dislikes' | 'lukewarm'; name: string; genre: string; stars: number }
  | { key: 'closest'; name: string; filmId: number; title: string; stars: number }
  | { key: 'unknown'; names: string[] }
  | { key: 'taste'; name: string; stars: number; why: Record<Language, string> };

const EN = {
  language: 'Language',
  loading: 'Loading…',

  chooseName: 'Choose your name',
  nameIsYours: 'It will be yours: only you can rate and vote with it.',
  alreadyInFamily: 'Already in the family?',
  iAmName: (name: string) => `I am ${name}`,
  otherwise: 'Otherwise, pick a new name.',
  yourName: 'Your name',
  continue: 'Continue',
  signedInAs: (email: string) => `Signed in as ${email}`,
  signOut: 'Sign out',
  navSearch: 'Search',
  navOurFilms: 'Our films',
  navTonight: 'Tonight',
  navProfile: 'Taste',
  profileHeading: 'Your taste',
  profileIntro: (goal: number) =>
    `Rate films you have seen, so suggestions learn what you like. Rate ${goal} to get started.`,
  profileProgress: (count: number, goal: number) => `${count} of ${goal} rated`,
  notSeen: 'Haven’t seen it / Don’t remember',
  profileDone: 'Your taste profile is ready: suggestions on Tonight now take it into account.',
  goToTonight: 'Go to Tonight',
  rateMore: 'Rate more films',
  noMoreFilms: 'No more films to show.',
  loadingFilms: 'Loading films…',
  profileFailed: 'The film database is not responding.',
  tryAgain: 'Try again',
  resetTastes: 'Reset my tastes',
  yourRatings: (count: number) => `Films you rated (${count})`,
  resetQuestion: 'Reset your tastes?',
  resetExplained: (ratings: number, notes: number) =>
    `This removes your ${ratings} rating${ratings === 1 ? '' : 's'}` +
    (notes ? ` and ${notes} note${notes === 1 ? '' : 's'}` : '') +
    ', and the films you skipped here. Your watchlist stays. This cannot be undone.',
  resetConfirm: 'Yes, reset my tastes',
  iAm: 'I am:',
  addMember: 'Add a family member',
  newMember: 'New family member',
  addAName: 'Add a name',
  group: 'Group:',
  everyone: 'Everyone',
  newGroup: 'New group',
  editGroup: 'Edit group',
  groupName: 'Group name',
  whoIsIn: 'Who is in it',
  deleteGroup: 'Delete group',
  leaveGroup: 'Leave group',
  leaveGroupConfirm: 'Leave this group? You will no longer see its people, unless they are in another of your groups.',
  joinGroup: 'Join a group',
  groupCode: 'Group code',
  join: 'Join',
  shareCode: 'Give this code to people you want in the group:',
  copyCode: 'Copy code',
  shareLink: 'Share link',
  shareText: (group: string) => `Join "${group}" on Movie Night to pick films together.`,
  copied: 'Copied.',
  linkCopied: 'Link copied. Send it to them.',
  copyFailed: 'Could not copy. Hold the code to select it.',
  paste: 'Paste',
  pasteFailed: 'Could not paste. Hold the box and choose Paste.',
  add: 'Add',
  hello: (name: string) => `Hello, ${name}`,
  privateApp: 'This app is private. Sign in to continue.',
  signIn: 'Sign in with Google',

  searchHeading: 'What are you looking for?',
  filmTitle: 'Film title',
  search: 'Search',
  searching: 'Searching…',
  noFilms: 'No films found.',
  typeATitle: 'Type a title to start.',
  sampleFilms: 'Showing sample films.',
  attribution: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
  databaseDown: 'The film database is not responding. Click Search to try again.',
  searchFailed: 'Search failed. Check that the API is running.',

  onWatchlist: 'On watchlist ✓',
  addToWatchlist: 'Add to watchlist',
  alsoWantedBy: (names: string) => `On the watchlist of ${names}`,
  yourRating: (title: string) => `Your rating for ${title}`,
  outOf: (stars: number, max: number) => `${stars} out of ${max}`,
  chooseToRate: 'Choose who you are to rate.',
  addNote: 'Say why',
  editNote: 'Edit note',
  yourNote: 'Your note',
  notePlaceholder: 'Why did you like or dislike it?',
  noteHint: 'Gemini reads this to pick films for you. Only you can read it.',
  saveNote: 'Save',
  cancel: 'Cancel',
  watchlist: 'Watchlist',
  nothingYet: 'Nothing yet. Add films from the search page.',

  whoIsWatching: 'Who is watching tonight?',
  addMembersFirst: 'Add family members above first.',
  suggestionsFailed: 'Could not get suggestions. Check that the API is running.',
  thinking: 'Thinking…',
  startVote: 'Start a vote',
  bestMatch: 'Best match',
  newForYou: 'New for you',
  why: 'Why this one',
  noSuggestion: 'No suggestion. Rate a few more films, or add some to the watchlist.',
  notTonight: 'Not tonight',

  whereToWatch: 'Where can you watch?',
  country: 'Country',
  tickPlatforms: 'Tick the platforms you use: films on them come first.',
  subscriptions: 'Subscriptions and free',
  shops: 'Rent or buy',
  onlyOurPlatforms: 'Only films on our platforms',
  notOnOurPlatforms: 'Not on your platforms',
  hiddenFilms: (count: number) => `${count} film${count === 1 ? '' : 's'} hidden: not on your platforms.`,
  noneOnOurPlatforms: 'None of the suggestions is on your platforms.',
  fewOnOurPlatforms: (count: number) =>
    count ? `Only ${count} suggestion${count === 1 ? ' is' : 's are'} on your platforms.` : 'None of the suggestions is on your platforms.',
  findMore: 'Find more films on our platforms',
  fromOurPlatforms: 'New films now come from your platforms.',
  usualSuggestions: 'Back to the usual suggestions',
  rentOrBuyOn: (count: number) => `Rent or buy on ${count} site${count === 1 ? '' : 's'}`,
  rentOrBuyElsewhere: (count: number) => `or ${count} other site${count === 1 ? '' : 's'}`,
  rent: 'rent',
  buy: 'buy',
  nowhere: 'On no platform in this country.',
  watchOn: 'Where to watch',
  justWatch: 'Where to watch: data from',

  tonightIs: (title: string) => `Tonight: ${title}`,
  voteInProgress: 'Vote in progress',
  waitingFor: (names: string) => `Waiting for ${names}`,
  pickOne: (name: string) => `${name}, pick one:`,
  chooseToVote: 'To vote, choose your name next to "I am".',
  notAVoter: 'You are not one of the voters this time.',
  close: 'Close',
  cancelVote: 'Cancel vote',

  genre: (name: string) => name,
  reason: (reason: Reason, language: Language): string => {
    switch (reason.key) {
      case 'onWatchlist':
        return 'On your watchlist';
      case 'unrated':
        return 'Nobody watching has rated it yet';
      case 'rated':
        return `${reason.name} rated it ${reason.stars}/${MAX_STARS}`;
      case 'likes':
        return `${reason.name} likes ${reason.genre} (${reason.stars}/${MAX_STARS} on average)`;
      case 'dislikes':
        return `${reason.name} dislikes ${reason.genre} (${reason.stars}/${MAX_STARS} on average)`;
      case 'lukewarm':
        return `${reason.name} is lukewarm on ${reason.genre} (${reason.stars}/${MAX_STARS} on average)`;
      case 'closest':
        return `Closest film ${reason.name} rated: ${reason.title} (${reason.stars}/${MAX_STARS})`;
      case 'unknown':
        return `Not enough ratings yet to judge for ${reason.names.join(', ')}`;
      case 'taste':
        return `From their notes, ${reason.name} would give about ${reason.stars}/${MAX_STARS}: ${reason.why[language]}`;
    }
  },
  /** The API writes its errors in English, so English shows them as they are. */
  error: (message: string) => message,
};

export type Messages = typeof EN;

const FR_GENRES: Record<string, string> = {
  Action: 'Action', Adventure: 'Aventure', Animation: 'Animation', Comedy: 'Comédie', Crime: 'Crime',
  Documentary: 'Documentaire', Drama: 'Drame', Family: 'Familial', Fantasy: 'Fantastique', History: 'Histoire',
  Horror: 'Horreur', Music: 'Musique', Mystery: 'Mystère', Romance: 'Romance',
  'Science Fiction': 'Science-Fiction', 'TV Movie': 'Téléfilm', Thriller: 'Thriller', War: 'Guerre', Western: 'Western',
};

const FR_ERRORS: Record<string, string> = {
  'A name needs 1 to 30 characters.': 'Un prénom doit contenir de 1 à 30 caractères.',
  'A name cannot contain line breaks or invisible characters.':
    'Un nom ne peut pas contenir de retours à la ligne ni de caractères invisibles.',
  'The library is full. Remove some films or notes first.':
    'La bibliothèque est pleine. Retirez d’abord des films ou des commentaires.',
  'That group name is already used.': 'Ce nom de groupe est déjà utilisé.',
  'No group has that code.': 'Aucun groupe n’a ce code.',
  'That group link is not valid.': 'Ce lien de groupe n’est pas valide.',
  'You made this group: delete it instead.': 'Vous avez créé ce groupe : supprimez-le plutôt.',
  'Only the person who made this group can delete it.': 'Seule la personne qui a créé ce groupe peut le supprimer.',
  'Unknown group.': 'Groupe inconnu.',
  'Unknown film.': 'Film inconnu.',
  'None of the suggestions is on your platforms.': 'Aucune suggestion n’est sur vos plateformes.',
  'Choose a country and platforms to look for films on.':
    'Choisissez un pays et des plateformes où chercher des films.',
  'Choose who you are first.': 'Choisissez d’abord qui vous êtes.',
  'Search is limited to 100 characters.': 'La recherche est limitée à 100 caractères.',
  'Too many requests. Wait a little and try again.': 'Trop de demandes. Attendez un peu avant de réessayer.',
  'Choose who is watching.': 'Choisissez qui regarde.',
  'Each person chooses their own name when they sign in.': 'Chacun choisit son prénom en se connectant.',
  'No vote is running.': 'Aucun vote n’est en cours.',
  'Nobody watching has signed in yet, so nobody can vote.':
    'Aucun des spectateurs ne s’est encore connecté, personne ne peut voter.',
  'Please sign in.': 'Veuillez vous connecter.',
  'That film is not in this vote.': 'Ce film ne fait pas partie de ce vote.',
  'That invite link is not valid.': 'Ce lien d’invitation n’est pas valide.',
  'That name is already taken.': 'Ce prénom est déjà pris.',
  'That name is already used.': 'Ce prénom est déjà utilisé.',
  'The film database is not responding.': 'La base de films ne répond pas.',
  'The vote is over.': 'Le vote est terminé.',
  'There is nothing to vote on. Add films to the watchlist.':
    'Il n’y a rien à départager. Ajoutez des films à la liste.',
  'This account does not have access. Ask for the invite link.':
    'Ce compte n’a pas accès. Demandez le lien d’invitation.',
  'Unknown family member.': 'Membre de la famille inconnu.',
  'You already have a name.': 'Vous avez déjà un prénom.',
  'You are not part of this vote.': 'Vous ne participez pas à ce vote.',
  'You can only rate and vote as yourself.': 'Vous ne pouvez noter et voter qu’en votre nom.',
  'Could not reach the API.': 'Impossible de joindre l’API.',
  'Could not reach the API. Reload the page to try again.':
    'Impossible de joindre l’API. Rechargez la page pour réessayer.',
  'Could not use the invite link.': 'Impossible d’utiliser le lien d’invitation.',
};

/** Messages with a value in them. */
const FR_PATTERNS: [RegExp, (value: string) => string][] = [
  [/^Movie Night is full: (\d+) people already use it\.$/, (n) => `Movie Night est complet : ${n} personnes l’utilisent déjà.`],
  [/^Sign-in did not finish \((.+)\)\.$/, (code) => `La connexion n’a pas abouti (${code}).`],
];

const number = (value: number) => value.toLocaleString('fr-FR');

const FR: Messages = {
  language: 'Langue',
  loading: 'Chargement…',

  chooseName: 'Choisissez votre prénom',
  nameIsYours: 'Il sera à vous : vous seul pourrez noter et voter avec.',
  alreadyInFamily: 'Déjà dans la famille ?',
  iAmName: (name) => `Je suis ${name}`,
  otherwise: 'Sinon, choisissez un nouveau prénom.',
  yourName: 'Votre prénom',
  continue: 'Continuer',
  signedInAs: (email) => `Compte : ${email}`,
  signOut: 'Se déconnecter',
  navSearch: 'Recherche',
  navOurFilms: 'Nos films',
  navTonight: 'Ce soir',
  navProfile: 'Goûts',
  profileHeading: 'Vos goûts',
  profileIntro: (goal) =>
    `Notez des films que vous avez vus, pour que les suggestions apprennent ce que vous aimez. Notez-en ${goal} pour commencer.`,
  profileProgress: (count, goal) => `${count} sur ${goal} notés`,
  notSeen: 'Pas vu / Je ne sais plus',
  profileDone: 'Votre profil est prêt : les suggestions de Ce soir en tiennent compte.',
  goToTonight: 'Aller à Ce soir',
  rateMore: 'Noter d’autres films',
  noMoreFilms: 'Plus de films à proposer.',
  loadingFilms: 'Chargement des films…',
  profileFailed: 'La base de films ne répond pas.',
  tryAgain: 'Réessayer',
  resetTastes: 'Réinitialiser mes goûts',
  yourRatings: (count) => `Films notés (${count})`,
  resetQuestion: 'Réinitialiser vos goûts ?',
  resetExplained: (ratings, notes) =>
    `Cela supprime vos ${ratings} note${ratings > 1 ? 's' : ''}` +
    (notes ? ` et ${notes} commentaire${notes > 1 ? 's' : ''}` : '') +
    ', ainsi que les films passés ici. Votre liste reste. C’est définitif.',
  resetConfirm: 'Oui, réinitialiser mes goûts',
  iAm: 'Je suis :',
  addMember: 'Ajouter un membre de la famille',
  newMember: 'Nouveau membre de la famille',
  addAName: 'Ajouter un prénom',
  group: 'Groupe :',
  everyone: 'Tout le monde',
  newGroup: 'Nouveau groupe',
  editGroup: 'Modifier le groupe',
  groupName: 'Nom du groupe',
  whoIsIn: 'Qui en fait partie',
  deleteGroup: 'Supprimer le groupe',
  leaveGroup: 'Quitter le groupe',
  leaveGroupConfirm: 'Quitter ce groupe ? Vous ne verrez plus ses membres, sauf s’ils sont dans un autre de vos groupes.',
  joinGroup: 'Rejoindre un groupe',
  groupCode: 'Code du groupe',
  join: 'Rejoindre',
  shareCode: 'Donnez ce code aux personnes à ajouter au groupe :',
  copyCode: 'Copier le code',
  shareLink: 'Partager le lien',
  shareText: (group: string) => `Rejoignez « ${group} » sur Movie Night pour choisir des films ensemble.`,
  copied: 'Copié.',
  linkCopied: 'Lien copié. Envoyez-le-leur.',
  copyFailed: 'Copie impossible. Appuyez longuement sur le code pour le sélectionner.',
  paste: 'Coller',
  pasteFailed: 'Impossible de coller. Appuyez longuement sur la case et choisissez Coller.',
  add: 'Ajouter',
  hello: (name) => `Bonjour, ${name}`,
  privateApp: 'Cette application est privée. Connectez-vous pour continuer.',
  signIn: 'Se connecter avec Google',

  searchHeading: 'Que cherchez-vous ?',
  filmTitle: 'Titre du film',
  search: 'Chercher',
  searching: 'Recherche en cours…',
  noFilms: 'Aucun film trouvé.',
  typeATitle: 'Saisissez un titre pour commencer.',
  sampleFilms: 'Films d’exemple.',
  attribution: 'Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.',
  databaseDown: 'La base de films ne répond pas. Cliquez sur Chercher pour réessayer.',
  searchFailed: 'La recherche a échoué. Vérifiez que l’API est lancée.',

  onWatchlist: 'Dans la liste ✓',
  addToWatchlist: 'Ajouter à la liste',
  alsoWantedBy: (names: string) => `Dans la liste de ${names}`,
  yourRating: (title) => `Votre note pour ${title}`,
  outOf: (stars, max) => `${stars} sur ${max}`,
  chooseToRate: 'Choisissez qui vous êtes pour noter.',
  addNote: 'Dire pourquoi',
  editNote: 'Modifier la note',
  yourNote: 'Votre note',
  notePlaceholder: 'Pourquoi avez-vous aimé ou non ?',
  noteHint: 'Gemini la lit pour choisir des films pour vous. Vous seul pouvez la lire.',
  saveNote: 'Enregistrer',
  cancel: 'Annuler',
  watchlist: 'À voir',
  nothingYet: 'Rien pour l’instant. Ajoutez des films depuis la recherche.',

  whoIsWatching: 'Qui regarde ce soir ?',
  addMembersFirst: 'Ajoutez d’abord des membres de la famille ci-dessus.',
  suggestionsFailed: 'Impossible d’obtenir des suggestions. Vérifiez que l’API est lancée.',
  thinking: 'Réflexion…',
  startVote: 'Lancer un vote',
  bestMatch: 'Meilleur choix',
  newForYou: 'Nouveau pour vous',
  why: 'Pourquoi ce film',
  noSuggestion: 'Aucune suggestion. Notez quelques films de plus, ou ajoutez-en à la liste.',
  notTonight: 'Pas ce soir',

  whereToWatch: 'Où regarder ?',
  country: 'Pays',
  tickPlatforms: 'Cochez les plateformes que vous utilisez : leurs films passent en premier.',
  subscriptions: 'Abonnements et gratuit',
  shops: 'Location ou achat',
  onlyOurPlatforms: 'Seulement les films sur nos plateformes',
  notOnOurPlatforms: 'Pas sur vos plateformes',
  hiddenFilms: (count) =>
    `${count} film${count === 1 ? '' : 's'} masqué${count === 1 ? '' : 's'} : pas sur vos plateformes.`,
  noneOnOurPlatforms: 'Aucune suggestion n’est sur vos plateformes.',
  fewOnOurPlatforms: (count) =>
    count
      ? `Seulement ${count} suggestion${count === 1 ? ' est' : 's sont'} sur vos plateformes.`
      : 'Aucune suggestion n’est sur vos plateformes.',
  findMore: 'Trouver plus de films sur nos plateformes',
  fromOurPlatforms: 'Les nouveaux films viennent maintenant de vos plateformes.',
  usualSuggestions: 'Revenir aux suggestions habituelles',
  rentOrBuyOn: (count) => `À louer ou acheter sur ${count} site${count === 1 ? '' : 's'}`,
  rentOrBuyElsewhere: (count) => `ou ${count} autre${count === 1 ? '' : 's'} site${count === 1 ? '' : 's'}`,
  rent: 'location',
  buy: 'achat',
  nowhere: 'Sur aucune plateforme dans ce pays.',
  watchOn: 'Où regarder',
  justWatch: 'Où regarder : données de',

  tonightIs: (title) => `Ce soir : ${title}`,
  voteInProgress: 'Vote en cours',
  waitingFor: (names) => `En attente : ${names}`,
  pickOne: (name) => `${name}, choisissez un film :`,
  chooseToVote: 'Pour voter, choisissez votre prénom à côté de « Je suis ».',
  notAVoter: 'Vous ne faites pas partie des votants cette fois.',
  close: 'Fermer',
  cancelVote: 'Annuler le vote',

  genre: (name) => FR_GENRES[name] ?? name,
  reason: (reason, language) => {
    switch (reason.key) {
      case 'onWatchlist':
        return 'Dans votre liste';
      case 'unrated':
        return 'Aucun des spectateurs ne l’a encore noté';
      case 'rated':
        return `${reason.name} lui a donné ${number(reason.stars)}/${MAX_STARS}`;
      case 'likes':
        return `${reason.name} aime le genre ${FR.genre(reason.genre)} (${number(reason.stars)}/${MAX_STARS} en moyenne)`;
      case 'dislikes':
        return `${reason.name} n’aime pas le genre ${FR.genre(reason.genre)} (${number(reason.stars)}/${MAX_STARS} en moyenne)`;
      case 'lukewarm':
        return `Avis mitigé pour ${reason.name} sur le genre ${FR.genre(reason.genre)} (${number(reason.stars)}/${MAX_STARS} en moyenne)`;
      case 'closest':
        return `Film le plus proche noté par ${reason.name} : ${reason.title} (${number(reason.stars)}/${MAX_STARS})`;
      case 'unknown':
        return `Pas encore assez de notes pour juger : ${reason.names.join(', ')}`;
      case 'taste':
        return `Selon ses notes, ${reason.name} donnerait environ ${reason.stars}/${MAX_STARS} : ${reason.why[language]}`;
    }
  },
  error: (message) => {
    const known = FR_ERRORS[message];
    if (known) return known;
    for (const [pattern, translate] of FR_PATTERNS) {
      const match = pattern.exec(message);
      if (match) return translate(match[1]);
    }
    return message;
  },
};

export const MESSAGES: Record<Language, Messages> = { en: EN, fr: FR };
