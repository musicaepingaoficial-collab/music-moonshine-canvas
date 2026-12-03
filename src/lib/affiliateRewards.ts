export function calculateAffiliateRewardMonths(rewardedReferrals: number): number {
  const referrals = Math.max(0, Math.floor(rewardedReferrals));
  return Math.floor(referrals / 2) + Math.floor(referrals / 10) * 6;
}

export function nextAffiliateBonusAt(rewardedReferrals: number): number {
  const referrals = Math.max(0, Math.floor(rewardedReferrals));
  return (Math.floor(referrals / 10) + 1) * 10;
}
