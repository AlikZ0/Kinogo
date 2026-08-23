/**
 * Demo catalogue definition.
 *
 * IMPORTANT — licensing:
 * Every title below is a *fictional placeholder* created for this project; none
 * of them is a real film, and no copyrighted metadata or artwork is used.
 * Artwork is generated on the fly as SVG by the API (`/placeholder/*`).
 *
 * The playable assets point at well-known, openly licensed demo streams
 * (Blender Foundation open movies, distributed by their publishers as public
 * test streams). They exist so the player can be exercised end to end. Replace
 * them with your own or licensed assets before running in production — see
 * docs/VIDEO.md.
 */

export interface DemoStream {
  key: string
  hls: string
  progressive: string | null
  licenseNote: string
}

export const DEMO_STREAMS: DemoStream[] = [
  {
    key: 'bbb',
    hls: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    progressive:
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    licenseNote:
      'Demo asset: "Big Buck Bunny" — © Blender Foundation, licensed CC BY 3.0 (www.bigbuckbunny.org). Placeholder metadata is fictional.',
  },
  {
    key: 'sintel',
    hls: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
    progressive: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    licenseNote:
      'Demo asset: "Sintel" — © Blender Foundation, licensed CC BY 3.0 (durian.blender.org). Placeholder metadata is fictional.',
  },
  {
    key: 'tos',
    hls: 'https://bitdash-a.akamaihd.net/content/MI201109210084_1/m3u8s/f08e80da-bf1d-4e3d-8899-f0f6155f6efa.m3u8',
    progressive:
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    licenseNote:
      'Demo asset: "Tears of Steel" — © Blender Foundation, licensed CC BY 3.0 (mango.blender.org). Placeholder metadata is fictional.',
  },
  {
    key: 'ed',
    hls: 'https://test-streams.mux.dev/pts_shift/master.m3u8',
    progressive:
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    licenseNote:
      'Demo asset: "Elephants Dream" — © Blender Foundation, licensed CC BY 2.5 (orange.blender.org). Placeholder metadata is fictional.',
  },
  {
    key: 'bipbop',
    hls: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    progressive: null,
    licenseNote:
      'Demo asset: Apple "BipBop" HLS reference stream, published by Apple for HLS testing. Placeholder metadata is fictional.',
  },
]

export const DEMO_GENRES = [
  { name: 'Action', slug: 'action', description: 'Chases, stunts and high stakes.' },
  { name: 'Adventure', slug: 'adventure', description: 'Journeys into the unknown.' },
  { name: 'Animation', slug: 'animation', description: 'Hand-drawn and computer-generated worlds.' },
  { name: 'Comedy', slug: 'comedy', description: 'Light, sharp and very quotable.' },
  { name: 'Documentary', slug: 'documentary', description: 'Real places, real people.' },
  { name: 'Drama', slug: 'drama', description: 'Character-driven stories with weight.' },
  { name: 'Fantasy', slug: 'fantasy', description: 'Myth, magic and invented histories.' },
  { name: 'Horror', slug: 'horror', description: 'Slow dread and sudden shocks.' },
  { name: 'Sci-Fi', slug: 'sci-fi', description: 'Futures, machines and first contact.' },
  { name: 'Thriller', slug: 'thriller', description: 'Tight plots that refuse to let go.' },
]

export type DemoAgeRating = 'G' | 'PG' | 'PG13' | 'R' | 'NC17'

export interface DemoTitle {
  title: string
  originalTitle?: string
  year: number
  /** Minutes. */
  duration: number
  rating: number
  ageRating: DemoAgeRating
  language: string
  genres: string[]
  type: 'MOVIE' | 'SERIES'
  description: string
  /** Number of episodes per season, for series only. */
  seasons?: number[]
}

/** 44 placeholder films + 6 placeholder series = 50 catalogue entries. */
export const DEMO_TITLES: DemoTitle[] = [
  { title: 'Neon Harbour', year: 2023, duration: 118, rating: 8.1, ageRating: 'PG13', language: 'en', genres: ['thriller', 'drama'], type: 'MOVIE', description: 'A dock inspector finds a shipping manifest that should not exist, and a city learns what it has been importing.' },
  { title: 'The Quiet Signal', year: 2022, duration: 104, rating: 7.6, ageRating: 'PG', language: 'en', genres: ['sci-fi', 'drama'], type: 'MOVIE', description: 'A radio astronomer spends thirty years listening to one repeating pulse, and finally answers it.' },
  { title: 'Paper Lanterns', year: 2021, duration: 96, rating: 7.9, ageRating: 'PG', language: 'en', genres: ['drama'], type: 'MOVIE', description: 'Three siblings return to a festival town to settle an inheritance made entirely of promises.' },
  { title: 'Iron Meridian', year: 2024, duration: 132, rating: 7.2, ageRating: 'PG13', language: 'en', genres: ['action', 'adventure'], type: 'MOVIE', description: 'A cartographer and a smuggler race a railway across a continent that keeps redrawing itself.' },
  { title: 'Glasshouse Winter', year: 2020, duration: 111, rating: 8.4, ageRating: 'PG13', language: 'en', genres: ['drama', 'thriller'], type: 'MOVIE', description: 'A botanist agrees to testify about a seed patent and discovers how far a company will go for a flower.' },
  { title: 'Riverlight', year: 2019, duration: 88, rating: 7.1, ageRating: 'G', language: 'en', genres: ['animation', 'adventure'], type: 'MOVIE', description: 'A paper boat carries one wish downstream, through six towns and one very stubborn heron.' },
  { title: 'The Long Static', year: 2023, duration: 127, rating: 7.8, ageRating: 'R', language: 'en', genres: ['horror', 'thriller'], type: 'MOVIE', description: 'A night-shift transmission engineer starts receiving weather reports for a town that burned down.' },
  { title: 'Salt and Compass', year: 2018, duration: 121, rating: 7.4, ageRating: 'PG13', language: 'en', genres: ['adventure', 'drama'], type: 'MOVIE', description: 'Two rival navigators are stranded on the same island and must agree on where north is.' },
  { title: 'Vermilion Line', year: 2024, duration: 109, rating: 8.0, ageRating: 'PG13', language: 'en', genres: ['thriller', 'action'], type: 'MOVIE', description: 'A subway dispatcher notices a train that arrives every night but appears on no schedule.' },
  { title: 'Small Hours Cafe', year: 2022, duration: 92, rating: 7.7, ageRating: 'PG', language: 'en', genres: ['comedy', 'drama'], type: 'MOVIE', description: 'The only place open at 4am becomes a parliament for everyone who cannot sleep.' },
  { title: 'Understory', year: 2021, duration: 78, rating: 8.2, ageRating: 'G', language: 'en', genres: ['documentary'], type: 'MOVIE', description: 'A year on the forest floor, filmed at the height of a mushroom.' },
  { title: 'Cassiopeia Drift', year: 2023, duration: 141, rating: 7.5, ageRating: 'PG13', language: 'en', genres: ['sci-fi', 'adventure'], type: 'MOVIE', description: 'A generation ship votes on whether to wake the crew that planned its route.' },
  { title: 'The Bell Foundry', year: 2017, duration: 115, rating: 7.3, ageRating: 'PG13', language: 'en', genres: ['drama'], type: 'MOVIE', description: 'The last bellmaker in the valley takes an apprentice who cannot hear.' },
  { title: 'Nightjar', year: 2024, duration: 99, rating: 7.9, ageRating: 'R', language: 'en', genres: ['thriller'], type: 'MOVIE', description: 'A ranger tracking a bird migration keeps finding the same abandoned car, in different forests.' },
  { title: 'Copper Tuesday', year: 2020, duration: 106, rating: 6.9, ageRating: 'PG13', language: 'en', genres: ['comedy', 'action'], type: 'MOVIE', description: 'A very organised heist goes wrong on the one day the bank decided to repaint.' },
  { title: 'Lighthouse Grammar', year: 2019, duration: 84, rating: 8.3, ageRating: 'PG', language: 'en', genres: ['drama', 'fantasy'], type: 'MOVIE', description: 'A keeper writes a dictionary of the sea, and the sea starts writing back.' },
  { title: 'Ferrous', year: 2022, duration: 137, rating: 7.0, ageRating: 'R', language: 'en', genres: ['sci-fi', 'action'], type: 'MOVIE', description: 'Two mining rigs are the last machines still following an order nobody remembers giving.' },
  { title: 'Marigold Protocol', year: 2023, duration: 113, rating: 7.6, ageRating: 'PG13', language: 'en', genres: ['thriller', 'sci-fi'], type: 'MOVIE', description: 'A pandemic drill is run for the eleventh time, and this time the actors do not go home.' },
  { title: 'The Fig Orchard', year: 2016, duration: 101, rating: 7.8, ageRating: 'PG', language: 'en', genres: ['drama'], type: 'MOVIE', description: 'A widow keeps her husband\'s orchard alive with instructions written on the backs of receipts.' },
  { title: 'Hollow Season', year: 2021, duration: 94, rating: 7.2, ageRating: 'R', language: 'en', genres: ['horror'], type: 'MOVIE', description: 'A hunting cabin fills with visitors who all claim to have booked the same week.' },
  { title: 'Tessellate', year: 2024, duration: 89, rating: 8.1, ageRating: 'G', language: 'en', genres: ['animation', 'fantasy'], type: 'MOVIE', description: 'A tile-setter discovers the pattern on the palace floor is a map of somewhere else.' },
  { title: 'Bright Fault', year: 2020, duration: 124, rating: 7.4, ageRating: 'PG13', language: 'en', genres: ['drama', 'thriller'], type: 'MOVIE', description: 'A seismologist predicts a quake to the hour and cannot get anyone to write it down.' },
  { title: 'Anchor and Ash', year: 2018, duration: 117, rating: 7.1, ageRating: 'PG13', language: 'en', genres: ['adventure', 'action'], type: 'MOVIE', description: 'A salvage crew raises a ship that has been sinking, very slowly, for a hundred years.' },
  { title: 'Sunday Physics', year: 2022, duration: 82, rating: 7.9, ageRating: 'G', language: 'en', genres: ['documentary', 'comedy'], type: 'MOVIE', description: 'Six retired engineers spend a summer building a bridge nobody asked for.' },
  { title: 'The Cartographer\'s Wife', year: 2019, duration: 129, rating: 8.5, ageRating: 'PG13', language: 'en', genres: ['drama', 'adventure'], type: 'MOVIE', description: 'While her husband maps the coast, she maps the town — and hers is the one that survives.' },
  { title: 'Static Bloom', year: 2023, duration: 97, rating: 6.8, ageRating: 'PG13', language: 'en', genres: ['sci-fi', 'horror'], type: 'MOVIE', description: 'A greenhouse on a research station starts growing plants from broadcasts.' },
  { title: 'Northbound at Dusk', year: 2017, duration: 108, rating: 7.5, ageRating: 'PG', language: 'en', genres: ['drama'], type: 'MOVIE', description: 'A sleeper train, four strangers, and one conversation that changes each of their destinations.' },
  { title: 'Kite Weather', year: 2021, duration: 86, rating: 8.0, ageRating: 'G', language: 'en', genres: ['animation', 'comedy'], type: 'MOVIE', description: 'A city where the wind is a public utility, and someone has been stealing it.' },
  { title: 'Ledger of Small Debts', year: 2020, duration: 112, rating: 7.7, ageRating: 'PG13', language: 'en', genres: ['drama', 'thriller'], type: 'MOVIE', description: 'A village accountant keeps a second book, recording favours instead of money.' },
  { title: 'Cinders of Arcadia', year: 2024, duration: 145, rating: 7.3, ageRating: 'PG13', language: 'en', genres: ['fantasy', 'adventure'], type: 'MOVIE', description: 'The last royal gardener must persuade a dragon that the forest is worth more standing.' },
  { title: 'Undertow Radio', year: 2022, duration: 103, rating: 7.6, ageRating: 'PG13', language: 'en', genres: ['thriller', 'drama'], type: 'MOVIE', description: 'A pirate station broadcasts from a boat that keeps moving to stay ahead of a court order.' },
  { title: 'Grain', year: 2018, duration: 91, rating: 8.2, ageRating: 'PG', language: 'en', genres: ['documentary', 'drama'], type: 'MOVIE', description: 'Three harvests, one family, and a soil report nobody wants to publish.' },
  { title: 'The Glass Fleet', year: 2023, duration: 134, rating: 7.1, ageRating: 'PG13', language: 'en', genres: ['sci-fi', 'adventure'], type: 'MOVIE', description: 'Ships built to be seen through carry cargo that must never be seen.' },
  { title: 'Winterlight Alibi', year: 2019, duration: 107, rating: 7.8, ageRating: 'R', language: 'en', genres: ['thriller'], type: 'MOVIE', description: 'A detective in a town with two months of night must date a confession by candle wax.' },
  { title: 'Petrichor', year: 2021, duration: 79, rating: 8.4, ageRating: 'G', language: 'en', genres: ['documentary'], type: 'MOVIE', description: 'What a city smells like in the first ten minutes of rain, told by the people who notice.' },
  { title: 'Harrowgate', year: 2020, duration: 122, rating: 6.9, ageRating: 'R', language: 'en', genres: ['horror', 'drama'], type: 'MOVIE', description: 'A restoration crew reopens a hospital wing that the blueprints insist was never built.' },
  { title: 'Semaphore', year: 2024, duration: 95, rating: 7.7, ageRating: 'PG', language: 'en', genres: ['drama', 'sci-fi'], type: 'MOVIE', description: 'Two lighthouse keepers on opposite coasts invent a language out of interference.' },
  { title: 'The Understudy Wars', year: 2022, duration: 100, rating: 7.4, ageRating: 'PG13', language: 'en', genres: ['comedy'], type: 'MOVIE', description: 'A touring company where nobody has played the lead twice, and everyone has a plan.' },
  { title: 'Ashfall Line', year: 2017, duration: 126, rating: 7.5, ageRating: 'PG13', language: 'en', genres: ['action', 'thriller'], type: 'MOVIE', description: 'An evacuation train driver decides which villages are still on the route.' },
  { title: 'Moth Hour', year: 2023, duration: 87, rating: 7.9, ageRating: 'PG', language: 'en', genres: ['fantasy', 'drama'], type: 'MOVIE', description: 'For one hour each summer the streetlights choose who they follow home.' },
  { title: 'Quarry Song', year: 2019, duration: 114, rating: 7.2, ageRating: 'PG13', language: 'en', genres: ['drama', 'documentary'], type: 'MOVIE', description: 'A choir of quarry workers records an album in the hole they dug.' },
  { title: 'Faultless', year: 2024, duration: 119, rating: 7.0, ageRating: 'R', language: 'en', genres: ['action', 'sci-fi'], type: 'MOVIE', description: 'An accident investigator is assigned to a crash that has not happened yet.' },
  { title: 'Wildflower Frequency', year: 2021, duration: 93, rating: 8.1, ageRating: 'G', language: 'en', genres: ['animation', 'drama'], type: 'MOVIE', description: 'A meadow keeps a diary, and one summer somebody learns to read it.' },
  { title: 'Deep Field', year: 2022, duration: 138, rating: 8.6, ageRating: 'PG13', language: 'en', genres: ['sci-fi', 'drama'], type: 'MOVIE', description: 'A telescope operator spends a decade photographing nothing, and finds everything.' },

  { title: 'Harbourmaster', year: 2023, duration: 52, rating: 8.3, ageRating: 'PG13', language: 'en', genres: ['drama', 'thriller'], type: 'SERIES', seasons: [6, 6], description: 'Every ship that docks brings a problem the harbourmaster is not allowed to solve.' },
  { title: 'Orbit Class', year: 2024, duration: 44, rating: 7.8, ageRating: 'PG', language: 'en', genres: ['sci-fi', 'adventure'], type: 'SERIES', seasons: [8], description: 'Twelve students, one training station, and an instructor who is clearly hiding something.' },
  { title: 'The Allotment', year: 2022, duration: 28, rating: 8.0, ageRating: 'G', language: 'en', genres: ['comedy', 'documentary'], type: 'SERIES', seasons: [10, 10], description: 'Neighbouring gardeners wage a very polite war over four metres of soil.' },
  { title: 'Cold Chain', year: 2021, duration: 49, rating: 7.6, ageRating: 'R', language: 'en', genres: ['thriller', 'drama'], type: 'SERIES', seasons: [6], description: 'A refrigerated logistics network is the only witness to what it carries.' },
  { title: 'Inkwood', year: 2024, duration: 41, rating: 8.1, ageRating: 'PG13', language: 'en', genres: ['fantasy', 'animation'], type: 'SERIES', seasons: [7, 7], description: 'A forest where every tree remembers a story someone tried to unwrite.' },
  { title: 'Night Rota', year: 2020, duration: 46, rating: 7.4, ageRating: 'PG13', language: 'en', genres: ['drama'], type: 'SERIES', seasons: [8], description: 'One hospital, one night shift, and the decisions nobody logs.' },
]

export const DEMO_PLACEMENTS = [
  {
    name: 'Home page banner',
    slug: 'home-banner',
    type: 'BANNER' as const,
    provider: 'mock',
    enabled: true,
    config: { label: 'Sponsored', width: 970, height: 90 },
  },
  {
    name: 'Catalogue banner',
    slug: 'catalog-banner',
    type: 'BANNER' as const,
    provider: 'mock',
    enabled: true,
    config: { label: 'Sponsored', width: 728, height: 90 },
  },
  {
    name: 'Movie page banner',
    slug: 'movie-banner',
    type: 'BANNER' as const,
    provider: 'mock',
    enabled: true,
    config: { label: 'Sponsored', width: 728, height: 90 },
  },
  {
    name: 'Catalogue native recommendation',
    slug: 'catalog-native',
    type: 'NATIVE' as const,
    provider: 'mock',
    enabled: true,
    config: { label: 'Recommended' },
  },
  {
    name: 'Player pre-roll',
    slug: 'video-preroll',
    type: 'PREROLL' as const,
    provider: 'mock',
    enabled: true,
    config: { skipAfterSeconds: 5, maxDurationSeconds: 30 },
  },
  {
    name: 'Player mid-roll',
    slug: 'video-midroll',
    type: 'MIDROLL' as const,
    provider: 'mock',
    enabled: true,
    // Tighter than the global policy: long films get at most one break/hour.
    config: { skipAfterSeconds: 5, MAX_MIDROLL_PER_HOUR: 1 },
  },
  {
    name: 'Player post-roll',
    slug: 'video-postroll',
    type: 'POSTROLL' as const,
    provider: 'mock',
    enabled: false,
    config: { skipAfterSeconds: 0 },
  },
]
