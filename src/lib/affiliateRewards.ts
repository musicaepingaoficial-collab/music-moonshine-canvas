export interface AffiliateRewardRule {
  referralsPerReward?: number;
  monthsPerReward?: number;
  bonusInterval?: number;
  bonusMonths?: number;
}

export function calculateAffiliateRewardMonths(
  rewardedReferrals: number,
  rule: AffiliateRewardRule = {},
): number {
  const referrals = Math.max(0, Math.floor(rewardedReferrals));
  const referralsPerReward = Math.max(1, Math.floor(rule.referralsPerReward ?? 2));
  const monthsPerReward = Math.max(0, Math.floor(rule.monthsPerReward ?? 1));
  const bonusInterval = Math.max(1, Math.floor(rule.bonusInterval ?? 10));
  const bonusMonths = Math.max(0, Math.floor(rule.bonusMonths ?? 6));
  return Math.floor(referrals / referralsPerReward) * monthsPerReward
    + Math.floor(referrals / bonusInterval) * bonusMonths;
}

export function nextAffiliateBonusAt(rewardedReferrals: number, bonusInterval = 10): number {
  const referrals = Math.max(0, Math.floor(rewardedReferrals));
  const interval = Math.max(1, Math.floor(bonusInterval));
  return (Math.floor(referrals / interval) + 1) * interval;
}
