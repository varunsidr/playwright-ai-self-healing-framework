import { readyForStaging } from '../scripts/ecommerce-staging-proof';

/** Operator confirmation and a fresh matching preflight are required for browser writes. */
export function isConfirmedEcommerceStaging(baseURL: string | undefined): boolean {
  return readyForStaging(baseURL);
}
