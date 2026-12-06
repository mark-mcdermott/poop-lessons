// Topics to try, for somebody who has come to the front page with nothing in
// mind. There are three hundred, in thirty kinds of ten. Six are shown at a
// time, of six different kinds, so no one subject crowds the rest out. Each
// topic has a little picture of its own, of the thing itself: the kinds are
// not shown, so a picture of a kind would look like the wrong picture.
//
// Each is a thing that can be taught in short sittings, named the way
// somebody would type it, and short enough to sit on one line of a pill.

/** One kind of topic. Kinds that are near each other share a family, and no two of a family are shown together: music and sound, say. Each topic is written with the name of its own picture. */
export const STARTERS = [
  { family: 'sound', topics: [["History of hip-hop", 'record'], ["Jazz theory", 'sax'], ["Reading sheet music", 'staff'], ["Music theory basics", 'notes'], ["Guitar chords", 'guitar'], ["The blues scale", 'harmonica'], ["Songwriting basics", 'songsheet'], ["How a piano works", 'piano'], ["The history of punk", 'amp'], ["Time signatures", 'metronome']] },
  { family: 'sound', topics: [["Sound design", 'wave'], ["How synthesizers work", 'synth'], ["Mixing a song", 'faders'], ["How microphones work", 'mic'], ["How vinyl records work", 'record'], ["Podcast editing", 'mic'], ["How speakers work", 'speaker'], ["Sampling in music", 'pads'], ["How radio works", 'radio'], ["Noise cancelling", 'headphones']] },
  { family: 'past', topics: [["The French Revolution", 'flag'], ["The Roman Empire", 'colosseum'], ["The Cold War", 'wall'], ["The Silk Road", 'camel'], ["The Ottoman Empire", 'crescent'], ["The Industrial Revolution", 'factory'], ["The Mongol Empire", 'bow'], ["World War I", 'helmet'], ["The Renaissance", 'frame'], ["The Aztec Empire", 'sunstone']] },
  { family: 'past', topics: [["Ancient Egypt", 'ankh'], ["Ancient Greece", 'column'], ["Building the pyramids", 'pyramid'], ["Gothic cathedrals", 'gothic'], ["The Roman Republic", 'laurel'], ["Mesopotamia", 'tablet'], ["The Maya", 'steppyramid'], ["How arches work", 'arch'], ["The fall of Rome", 'brokencolumn'], ["Stonehenge", 'stonehenge']] },
  { family: 'languages', topics: [["Spanish conjugations", 'sayEs'], ["French pronunciation", 'sayFr'], ["Japanese hiragana", 'sayJa'], ["Italian for travel", 'suitcase'], ["German word order", 'sayDe'], ["Mandarin tones", 'sayZh'], ["The Korean alphabet", 'sayKo'], ["Sign language basics", 'hand'], ["Portuguese basics", 'sayPt'], ["Latin roots in English", 'roots']] },
  { family: 'computing', topics: [["AI side hustles", 'robot'], ["How ChatGPT works", 'chatspark'], ["How computers work", 'chip'], ["Machine learning basics", 'network'], ["How encryption works", 'padlock'], ["Prompt writing", 'speech'], ["How the internet works", 'globe'], ["Quantum computing", 'atom'], ["How GPS works", 'mappin'], ["Cybersecurity basics", 'shield']] },
  { family: 'computing', topics: [["Python basics", 'snake'], ["How websites work", 'browser'], ["SQL basics", 'database'], ["JavaScript basics", 'braces'], ["Git and GitHub", 'branch'], ["How APIs work", 'plug'], ["HTML and CSS", 'code'], ["Regular expressions", 'regex'], ["Data structures", 'nodes'], ["The command line", 'prompt']] },
  { family: 'space', topics: [["How black holes work", 'hole'], ["The life of a star", 'star'], ["The Moon landings", 'astronaut'], ["How rockets work", 'rocket'], ["Life on Mars", 'rover'], ["The Big Bang", 'burst'], ["How telescopes work", 'telescope'], ["The solar system", 'orbits'], ["Exoplanets", 'planet'], ["How eclipses happen", 'eclipse']] },
  { family: 'chemistry', topics: [["The periodic table", 'element'], ["How soap works", 'bubbles'], ["Acids and bases", 'testtube'], ["How batteries work", 'battery'], ["Chemistry of cooking", 'flask'], ["How fireworks work", 'firework'], ["What plastic is", 'bottle'], ["How fermentation works", 'jar'], ["Why metals rust", 'anchor'], ["Carbon dating", 'bone']] },
  { family: 'physics', topics: [["Quantum physics basics", 'atom'], ["Special relativity", 'emc'], ["How magnets work", 'magnet'], ["How light works", 'prism'], ["Newton's laws", 'apple'], ["How nuclear power works", 'radiation'], ["Why the sky is blue", 'suncloud'], ["Thermodynamics", 'flame'], ["How lasers work", 'laser'], ["String theory", 'loop']] },
  { family: 'plants', topics: [["How photosynthesis works", 'leaf'], ["Houseplant care", 'potplant'], ["Vegetable gardening", 'carrot'], ["How trees talk", 'oak'], ["Identifying wildflowers", 'flower'], ["Composting", 'core'], ["How mushrooms grow", 'mushroom'], ["Rainforest ecosystems", 'palm'], ["Growing herbs indoors", 'sprig'], ["How seeds work", 'sprout']] },
  { family: 'body', topics: [["How sleep works", 'sleep'], ["How the heart works", 'heart'], ["The immune system", 'shieldplus'], ["How vaccines work", 'syringe'], ["Stretching basics", 'stretch'], ["How muscles grow", 'dumbbell'], ["Nutrition basics", 'apple'], ["How digestion works", 'stomach'], ["First aid basics", 'firstaid'], ["How DNA works", 'dna']] },
  { family: 'mind', topics: [["Stoic philosophy", 'scroll'], ["Cognitive biases", 'glasses'], ["How memory works", 'brain'], ["How habits form", 'cycle'], ["Logical fallacies", 'notequal'], ["Intro to ethics", 'scales'], ["Critical thinking", 'magnifier'], ["How dreams work", 'dream'], ["Existentialism", 'question'], ["Game theory", 'grid2']] },
  { family: 'money', topics: [["How stocks work", 'trend'], ["Personal budgeting", 'piggy'], ["How inflation works", 'balloon'], ["Index funds", 'pie'], ["How credit scores work", 'gauge'], ["How taxes work", 'receipt'], ["Compound interest", 'stacks'], ["How banks make money", 'coin'], ["Supply and demand", 'curves'], ["How crypto works", 'chain']] },
  { family: 'food', topics: [["Bread baking science", 'bread'], ["Knife skills", 'knife'], ["How to make pasta", 'bowl'], ["The five mother sauces", 'saucepan'], ["Sushi basics", 'sushi'], ["How to season food", 'shaker'], ["Sourdough starter", 'jar'], ["Indian spices", 'chili'], ["Cooking eggs", 'egg'], ["How cheese is made", 'cheese']] },
  { family: 'art', topics: [["Color theory", 'palette'], ["Drawing in perspective", 'cube'], ["Watercolor basics", 'brush'], ["Graphic design basics", 'layout'], ["Typography", 'aa'], ["Impressionism", 'easel'], ["How to draw faces", 'face'], ["Art Deco", 'deco'], ["Logo design", 'bezier'], ["Bauhaus", 'shapes']] },
  { family: 'writing', topics: [["Writing a short story", 'pen'], ["Shakespeare's tragedies", 'skull'], ["Poetry forms", 'quill'], ["Greek mythology", 'trident'], ["Grammar essentials", 'pilcrow'], ["How to write a novel", 'book'], ["The hero's journey", 'sword'], ["Norse mythology", 'hammer'], ["Science fiction history", 'ufo'], ["Haiku", 'fuji']] },
  { family: 'film', topics: [["Photography basics", 'camera'], ["How film cameras work", 'filmroll'], ["Film editing", 'filmstrip'], ["Screenwriting", 'clapper'], ["Film noir", 'fedora'], ["Lighting a portrait", 'spotlight'], ["How animation works", 'bounce'], ["Documentary filmmaking", 'videocam'], ["Phone photography", 'phone'], ["History of cinema", 'reel']] },
  { family: 'making', topics: [["Basic woodworking", 'saw'], ["Fixing a leaky faucet", 'faucet'], ["How to paint a room", 'roller'], ["Home wiring basics", 'outlet'], ["Knitting basics", 'yarn'], ["Sewing by hand", 'spool'], ["Bike repair", 'bike'], ["How to tile a floor", 'tiles'], ["Tool basics", 'toolbox'], ["Car maintenance", 'car']] },
  { family: 'machines', topics: [["How engines work", 'piston'], ["How bridges stay up", 'bridge'], ["How airplanes fly", 'plane'], ["How elevators work", 'elevator'], ["How clocks work", 'clock'], ["3D printing", 'layers'], ["How electric cars work", 'evcar'], ["How skyscrapers stand", 'skyscraper'], ["How locks work", 'key'], ["How trains work", 'train']] },
  { family: 'sport', topics: [["Rules of soccer", 'soccer'], ["How to run a 5K", 'shoe'], ["Basketball strategy", 'ball'], ["Yoga basics", 'yoga'], ["Rock climbing basics", 'carabiner'], ["Swimming technique", 'goggles'], ["Baseball statistics", 'baseball'], ["Strength training", 'kettlebell'], ["History of the Olympics", 'torch'], ["Tennis basics", 'racket']] },
  { family: 'animals', topics: [["Dog training", 'paw'], ["How cats think", 'cat'], ["Bird watching", 'binoculars'], ["How bees make honey", 'honeycomb'], ["Octopus intelligence", 'octopus'], ["Dinosaurs", 'dino'], ["How whales sing", 'whale'], ["Animal migration", 'flock'], ["Beekeeping", 'bee'], ["Shark biology", 'fin']] },
  { family: 'law', topics: [["How elections work", 'ballot'], ["The US Constitution", 'scroll'], ["How laws are made", 'document'], ["The Supreme Court", 'gavel'], ["Human rights", 'dove'], ["How the UN works", 'globe'], ["Contract basics", 'contract'], ["Copyright basics", 'copyright'], ["How juries work", 'people'], ["Types of government", 'capitol']] },
  { family: 'maths', topics: [["Basic probability", 'dice'], ["Statistics basics", 'bellcurve'], ["Algebra refresher", 'xy'], ["How calculus works", 'integral'], ["Prime numbers", 'prime'], ["Mental math tricks", 'abacus'], ["The Fibonacci sequence", 'spiral'], ["Reading graphs", 'chart'], ["Geometry basics", 'protractor'], ["Pi and circles", 'pi']] },
  { family: 'energy', topics: [["How solar panels work", 'solar'], ["Climate change basics", 'thermometer'], ["How electricity works", 'bolt'], ["Wind power", 'turbine'], ["How the power grid works", 'pylon'], ["Nuclear fusion", 'sun'], ["Electric vs gas cars", 'pump'], ["The greenhouse effect", 'greenhouse'], ["How heat pumps work", 'fanunit'], ["Recycling", 'recycle']] },
  { family: 'water', topics: [["How weather works", 'raincloud'], ["Ocean currents", 'swirl'], ["How hurricanes form", 'hurricane'], ["The water cycle", 'drop'], ["How tides work", 'tide'], ["Coral reefs", 'coral'], ["Why oceans are salty", 'waves'], ["How clouds form", 'cloud'], ["Reading a forecast", 'umbrella'], ["The deep sea", 'submarine']] },
  { family: 'earth', topics: [["Plate tectonics", 'plates'], ["How volcanoes work", 'volcano'], ["How mountains form", 'mountain'], ["Reading a map", 'map'], ["Hiking basics", 'boot'], ["How earthquakes happen", 'seismo'], ["The ice ages", 'snowflake'], ["Rocks and minerals", 'gem'], ["Camping basics", 'tent'], ["How glaciers move", 'iceberg']] },
  { family: 'games', topics: [["Chess openings", 'pawn'], ["Poker strategy", 'cards'], ["Solving a Rubik's cube", 'rubik'], ["Sudoku strategies", 'sudoku'], ["Game design basics", 'gamepad'], ["History of video games", 'invader'], ["Go for beginners", 'go'], ["Crossword tricks", 'crossword'], ["D&D basics", 'd20'], ["Backgammon basics", 'backgammon']] },
  { family: 'drinks', topics: [["How coffee is made", 'bean'], ["Wine tasting basics", 'wineglass'], ["Types of tea", 'teapot'], ["How beer is brewed", 'beer'], ["Espresso at home", 'cup'], ["Cocktail basics", 'cocktail'], ["How whiskey is made", 'barrel'], ["Coffee brewing methods", 'pourover'], ["How chocolate is made", 'chocolate'], ["Matcha", 'whisk']] },
  { family: 'people', topics: [["Public speaking", 'podium'], ["Negotiation basics", 'dialog'], ["Writing better emails", 'envelope'], ["How to give feedback", 'thumb'], ["Job interview skills", 'briefcase'], ["Storytelling", 'openbook'], ["Time management", 'hourglass'], ["Active listening", 'ear'], ["Running a meeting", 'checklist'], ["Body language", 'figure']] },
] as const satisfies readonly { family: string; topics: readonly (readonly [topic: string, icon: string])[] }[];

/** The pictures there are: one name for each the page must be able to draw. */
export type StarterIcon = (typeof STARTERS)[number]['topics'][number][1];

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
  const kinds: { family: string; topics: readonly (readonly [string, StarterIcon])[] }[] = [...STARTERS];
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
    const fresh = kind.topics.filter(([topic]) => !avoid.includes(topic));
    const [topic, icon] = any<readonly [string, StarterIcon]>(fresh.length > 0 ? fresh : kind.topics);
    picked.push({ topic, icon });
  }
  return picked;
}
