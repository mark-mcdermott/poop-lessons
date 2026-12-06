import shopData from '../data/shop.json';
import { foldSizes, ShopCatalogSchema, type ShopCatalog } from './index';

/** What is for sale, as `pnpm shop:sync` last read it from Printful, with a thing that comes in several sizes on one card. For the server: a page asks the site for it. */
export const SHOP: ShopCatalog = foldSizes(ShopCatalogSchema.parse(shopData));
