export function resultAfterAds(revenue: number, spend: number) {
  return revenue - spend;
}

export function returnOnAdSpend(revenue: number, spend: number) {
  return spend > 0 ? revenue / spend : null;
}

export function averageTicket(revenue: number, purchases: number) {
  return purchases > 0 ? revenue / purchases : null;
}
