// Topics to try, for somebody who has come to the front page with nothing in
// mind. There are three hundred, in thirty kinds of ten, and each kind has a
// little picture the page draws beside it. Six are shown at a time, of six
// different kinds, so no one subject crowds the rest out.
//
// Each is a thing that can be taught in short sittings, named the way
// somebody would type it, and short enough to sit on one line of a pill.

/** The little pictures there are. The page draws one for each name. */
export const STARTER_ICONS = [
  'headphones', 'wave', 'crown', 'column', 'globe', 'chip', 'code', 'planet', 'flask', 'atom',
  'leaf', 'heart', 'bulb', 'coin', 'pot', 'brush', 'pen', 'camera', 'hammer', 'gear',
  'ball', 'paw', 'scales', 'chart', 'bolt', 'drop', 'mountain', 'dice', 'cup', 'speech',
] as const;
export type StarterIcon = (typeof STARTER_ICONS)[number];

export interface StarterKind {
  icon: StarterIcon;
  /** Kinds that are near each other share a family, and no two of a family are shown together: music and sound, say. */
  family: string;
  topics: readonly string[];
}

export const STARTERS: readonly StarterKind[] = [
  { icon: 'headphones', family: 'sound', topics: ['History of hip-hop', 'Jazz theory', 'Reading sheet music', 'Music theory basics', 'Guitar chords', 'The blues scale', 'Songwriting basics', 'How a piano works', 'The history of punk', 'Time signatures'] },
  { icon: 'wave', family: 'sound', topics: ['Sound design', 'How synthesizers work', 'Mixing a song', 'How microphones work', 'How vinyl records work', 'Podcast editing', 'How speakers work', 'Sampling in music', 'How radio works', 'Noise cancelling'] },
  { icon: 'crown', family: 'past', topics: ['The French Revolution', 'The Roman Empire', 'The Cold War', 'The Silk Road', 'The Ottoman Empire', 'The Industrial Revolution', 'The Mongol Empire', 'World War I', 'The Renaissance', 'The Aztec Empire'] },
  { icon: 'column', family: 'past', topics: ['Ancient Egypt', 'Ancient Greece', 'Building the pyramids', 'Gothic cathedrals', 'The Roman Republic', 'Mesopotamia', 'The Maya', 'How arches work', 'The fall of Rome', 'Stonehenge'] },
  { icon: 'globe', family: 'languages', topics: ['Spanish conjugations', 'French pronunciation', 'Japanese hiragana', 'Italian for travel', 'German word order', 'Mandarin tones', 'The Korean alphabet', 'Sign language basics', 'Portuguese basics', 'Latin roots in English'] },
  { icon: 'chip', family: 'computing', topics: ['AI side hustles', 'How ChatGPT works', 'How computers work', 'Machine learning basics', 'How encryption works', 'Prompt writing', 'How the internet works', 'Quantum computing', 'How GPS works', 'Cybersecurity basics'] },
  { icon: 'code', family: 'computing', topics: ['Python basics', 'How websites work', 'SQL basics', 'JavaScript basics', 'Git and GitHub', 'How APIs work', 'HTML and CSS', 'Regular expressions', 'Data structures', 'The command line'] },
  { icon: 'planet', family: 'space', topics: ['How black holes work', 'The life of a star', 'The Moon landings', 'How rockets work', 'Life on Mars', 'The Big Bang', 'How telescopes work', 'The solar system', 'Exoplanets', 'How eclipses happen'] },
  { icon: 'flask', family: 'chemistry', topics: ['The periodic table', 'How soap works', 'Acids and bases', 'How batteries work', 'Chemistry of cooking', 'How fireworks work', 'What plastic is', 'How fermentation works', 'Why metals rust', 'Carbon dating'] },
  { icon: 'atom', family: 'physics', topics: ['Quantum physics basics', 'Special relativity', 'How magnets work', 'How light works', "Newton's laws", 'How nuclear power works', 'Why the sky is blue', 'Thermodynamics', 'How lasers work', 'String theory'] },
  { icon: 'leaf', family: 'plants', topics: ['How photosynthesis works', 'Houseplant care', 'Vegetable gardening', 'How trees talk', 'Identifying wildflowers', 'Composting', 'How mushrooms grow', 'Rainforest ecosystems', 'Growing herbs indoors', 'How seeds work'] },
  { icon: 'heart', family: 'body', topics: ['How sleep works', 'How the heart works', 'The immune system', 'How vaccines work', 'Stretching basics', 'How muscles grow', 'Nutrition basics', 'How digestion works', 'First aid basics', 'How DNA works'] },
  { icon: 'bulb', family: 'mind', topics: ['Stoic philosophy', 'Cognitive biases', 'How memory works', 'How habits form', 'Logical fallacies', 'Intro to ethics', 'Critical thinking', 'How dreams work', 'Existentialism', 'Game theory'] },
  { icon: 'coin', family: 'money', topics: ['How stocks work', 'Personal budgeting', 'How inflation works', 'Index funds', 'How credit scores work', 'How taxes work', 'Compound interest', 'How banks make money', 'Supply and demand', 'How crypto works'] },
  { icon: 'pot', family: 'food', topics: ['Bread baking science', 'Knife skills', 'How to make pasta', 'The five mother sauces', 'Sushi basics', 'How to season food', 'Sourdough starter', 'Indian spices', 'Cooking eggs', 'How cheese is made'] },
  { icon: 'brush', family: 'art', topics: ['Color theory', 'Drawing in perspective', 'Watercolor basics', 'Graphic design basics', 'Typography', 'Impressionism', 'How to draw faces', 'Art Deco', 'Logo design', 'Bauhaus'] },
  { icon: 'pen', family: 'writing', topics: ['Writing a short story', "Shakespeare's tragedies", 'Poetry forms', 'Greek mythology', 'Grammar essentials', 'How to write a novel', "The hero's journey", 'Norse mythology', 'Science fiction history', 'Haiku'] },
  { icon: 'camera', family: 'film', topics: ['Photography basics', 'How film cameras work', 'Film editing', 'Screenwriting', 'Film noir', 'Lighting a portrait', 'How animation works', 'Documentary filmmaking', 'Phone photography', 'History of cinema'] },
  { icon: 'hammer', family: 'making', topics: ['Basic woodworking', 'Fixing a leaky faucet', 'How to paint a room', 'Home wiring basics', 'Knitting basics', 'Sewing by hand', 'Bike repair', 'How to tile a floor', 'Tool basics', 'Car maintenance'] },
  { icon: 'gear', family: 'machines', topics: ['How engines work', 'How bridges stay up', 'How airplanes fly', 'How elevators work', 'How clocks work', '3D printing', 'How electric cars work', 'How skyscrapers stand', 'How locks work', 'How trains work'] },
  { icon: 'ball', family: 'sport', topics: ['Rules of soccer', 'How to run a 5K', 'Basketball strategy', 'Yoga basics', 'Rock climbing basics', 'Swimming technique', 'Baseball statistics', 'Strength training', 'History of the Olympics', 'Tennis basics'] },
  { icon: 'paw', family: 'animals', topics: ['Dog training', 'How cats think', 'Bird watching', 'How bees make honey', 'Octopus intelligence', 'Dinosaurs', 'How whales sing', 'Animal migration', 'Beekeeping', 'Shark biology'] },
  { icon: 'scales', family: 'law', topics: ['How elections work', 'The US Constitution', 'How laws are made', 'The Supreme Court', 'Human rights', 'How the UN works', 'Contract basics', 'Copyright basics', 'How juries work', 'Types of government'] },
  { icon: 'chart', family: 'maths', topics: ['Basic probability', 'Statistics basics', 'Algebra refresher', 'How calculus works', 'Prime numbers', 'Mental math tricks', 'The Fibonacci sequence', 'Reading graphs', 'Geometry basics', 'Pi and circles'] },
  { icon: 'bolt', family: 'energy', topics: ['How solar panels work', 'Climate change basics', 'How electricity works', 'Wind power', 'How the power grid works', 'Nuclear fusion', 'Electric vs gas cars', 'The greenhouse effect', 'How heat pumps work', 'Recycling'] },
  { icon: 'drop', family: 'water', topics: ['How weather works', 'Ocean currents', 'How hurricanes form', 'The water cycle', 'How tides work', 'Coral reefs', 'Why oceans are salty', 'How clouds form', 'Reading a forecast', 'The deep sea'] },
  { icon: 'mountain', family: 'earth', topics: ['Plate tectonics', 'How volcanoes work', 'How mountains form', 'Reading a map', 'Hiking basics', 'How earthquakes happen', 'The ice ages', 'Rocks and minerals', 'Camping basics', 'How glaciers move'] },
  { icon: 'dice', family: 'games', topics: ['Chess openings', 'Poker strategy', "Solving a Rubik's cube", 'Sudoku strategies', 'Game design basics', 'History of video games', 'Go for beginners', 'Crossword tricks', 'D&D basics', 'Backgammon basics'] },
  { icon: 'cup', family: 'drinks', topics: ['How coffee is made', 'Wine tasting basics', 'Types of tea', 'How beer is brewed', 'Espresso at home', 'Cocktail basics', 'How whiskey is made', 'Coffee brewing methods', 'How chocolate is made', 'Matcha'] },
  { icon: 'speech', family: 'people', topics: ['Public speaking', 'Negotiation basics', 'Writing better emails', 'How to give feedback', 'Job interview skills', 'Storytelling', 'Time management', 'Active listening', 'Running a meeting', 'Body language'] },
];

export interface Starter {
  topic: string;
  icon: StarterIcon;
}

/**
 * A few topics to show, drawn by chance: each of a different family, so six
 * are six different subjects. Topics in `avoid` are passed over while there
 * is another of their kind to show, which is how a page that is loaded again
 * shows new ones.
 */
export function pickStarters(count = 6, avoid: readonly string[] = [], random: () => number = Math.random): Starter[] {
  const any = <T>(of: readonly T[]): T => of[Math.min(of.length - 1, Math.floor(random() * of.length))]!;
  // The kinds in a chance order: each is swapped with one drawn from those not yet placed.
  const kinds = [...STARTERS];
  for (let at = kinds.length - 1; at > 0; at--) {
    const other = Math.min(at, Math.floor(random() * (at + 1)));
    [kinds[at], kinds[other]] = [kinds[other]!, kinds[at]!];
  }
  const picked: Starter[] = [];
  const families = new Set<string>();
  for (const kind of kinds) {
    if (picked.length >= count) break;
    if (families.has(kind.family)) continue;
    families.add(kind.family);
    const fresh = kind.topics.filter((topic) => !avoid.includes(topic));
    picked.push({ topic: any(fresh.length > 0 ? fresh : kind.topics), icon: kind.icon });
  }
  return picked;
}
