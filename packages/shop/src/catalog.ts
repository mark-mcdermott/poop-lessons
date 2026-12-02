import shopData from '../data/shop.json';
import { ShopCatalogSchema, type ShopCatalog } from './index';

/** What is for sale, as `pnpm shop:sync` last read it from Printful. For the server: a page asks the site for it. */
export const SHOP: ShopCatalog = ShopCatalogSchema.parse(shopData);
