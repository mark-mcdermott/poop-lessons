/** What Stripe says Pro costs. */
export interface Price {
  cents: number;
  currency: string;
  every: string;
  count: number;
}

/** A price as it is said: "$4.99 a month", "$49.00 a year", "$12.00 every 3 months". */
export function costOf(price: Price): string {
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: price.currency.toUpperCase() }).format(price.cents / 100);
  return price.count === 1 ? `${amount} a ${price.every}` : `${amount} every ${price.count} ${price.every}s`;
}
