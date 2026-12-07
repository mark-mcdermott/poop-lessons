// Which units a reader's lessons are written in.
//
// A lesson full of kilometers is a lesson an American reader converts in
// their head, or does not. Which a reader uses is told from the time zone
// their days are already counted in: nothing new is asked of them, and no
// service is asked where they are. Somebody in a zone of the United States
// gets miles, feet, pounds and Fahrenheit; everybody else gets metric.

export const UNIT_SYSTEMS = ['us', 'metric'] as const;
export type Units = (typeof UNIT_SYSTEMS)[number];

/** The zones of the United States. The rest of America/ is other countries: Toronto, Mexico City, São Paulo. */
const US_ZONES = new Set([
  'America/New_York',
  'America/Detroit',
  'America/Chicago',
  'America/Menominee',
  'America/Denver',
  'America/Boise',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'America/Juneau',
  'America/Sitka',
  'America/Metlakatla',
  'America/Yakutat',
  'America/Nome',
  'America/Adak',
  'Pacific/Honolulu',
]);
/** And the ones named for a state with several: America/Indiana/Knox, America/Kentucky/Louisville, America/North_Dakota/Center. */
const US_ZONE_FAMILIES = /^America\/(Indiana|Kentucky|North_Dakota)\//;
/** Old names for the same places, which some browsers still give. */
const US_OLD_NAMES = /^US\//;

/**
 * The units for somebody whose days are counted in this zone. With no zone
 * known it is the American kind, as the spelling of every lesson already is.
 */
export function unitsFor(timeZone: string | null | undefined): Units {
  if (!timeZone) return 'us';
  return US_ZONES.has(timeZone) || US_ZONE_FAMILIES.test(timeZone) || US_OLD_NAMES.test(timeZone) ? 'us' : 'metric';
}

/** What the writer of a lesson is told about them. */
export const UNITS_GUIDANCE: Record<Units, string> = {
  us: 'Units: the reader is in the United States. Give every distance, height, weight, speed, area, volume and temperature in US customary units (miles, feet, inches, pounds, mph, acres, gallons, °F), converted correctly and rounded the way a person would say it, in the text and in any diagram. Give ONE unit, not both: no metric figure in parentheses after it. The exception is a unit the field itself works in and nobody converts, which stays as it is: nanometers, light-years, grams and liters in chemistry, calories, watts, a 5K race, a magnitude.',
  metric: 'Units: give every distance, height, weight, speed, area, volume and temperature in metric units (kilometers, meters, kilograms, km/h, °C), in the text and in any diagram. Give ONE unit, not both: no US figure in parentheses after it. The exception is a unit a thing is known by, which stays as it is: a 12-inch record, a quarter-pounder, a mile race.',
};
