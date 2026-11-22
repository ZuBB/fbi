import { detectAchievementsListDetector } from './detect-achievements-list.detector.js';
import { detectAchievementsDetector } from './detect-achievements.detector.js';
import { detectActionRequiresSailingDetector } from './detect-action-requires-sailing.detector.js';
import { detectActionRequiresShoreDetector } from './detect-action-requires-shore.detector.js';
import { detectAdhocQuestStatusDetector } from './detect-adhoc-quest-status.detector.js';
import { detectAfterRestartDetector } from './detect-after-restart.detector.js';
import { detectAlreadyOnWaterDetector } from './detect-already-on-water.detector.js';
import { detectAquariumPartDetector } from './detect-aquarium-part.detector.js';
import { detectAquariumDetector } from './detect-aquarium.detector.js';
import {
  detectBankDepositExistsDetector,
  detectBankNoDepositDetector,
  detectBankOnlyAshoreDetector,
  detectBankWithdrawalCooldownDetector,
} from './detect-bank-refusal.detector.js';
import { detectBoatAtMaxLevelDetector } from './detect-boat-at-max-level.detector.js';
import { detectBoatDetailsDetector } from './detect-boat-details.detector.js';
import { detectBoatImprovedDetector } from './detect-boat-improved.detector.js';
import { detectBoatLeftMarinaDetector } from './detect-boat-left-marina.detector.js';
import { detectByMessagePrefixDetector } from './detect-by-message-prefix.detector.js';
import { detectByOriginalTypeDetector } from './detect-by-original-type.detector.js';
import { detectCaughtFishEpicDetector } from './detect-caught-fish-epic.detector.js';
import { detectCaughtFishLegendaryDetector } from './detect-caught-fish-legendary.detector.js';
import { detectCaughtFishRareDetector } from './detect-caught-fish-rare.detector.js';
import { detectCaughtFishRegularDetector } from './detect-caught-fish-regular.detector.js';
import { detectCaughtTrashDetector } from './detect-caught-fish-trash.detector.js';
import { detectCookMealDetector } from './detect-cook-meal.detector.js';
import { detectCookPotionDetector } from './detect-cook-potion.detector.js';
import { detectDailyBonusAlreadyClaimedDetector } from './detect-daily-bonus-already-claimed.detector.js';
import { detectDailyCupAutoStatusDetector } from './detect-daily-cup-auto-status.detector.js';
import { detectDailyCupManualStatusDetector } from './detect-daily-cup-manual-status.detector.js';
import { detectDailyCupResultsDetector } from './detect-daily-cup-results.detector.js';
import { detectDailyQuestAlreadyCompletedDetector } from './detect-daily-quest-already-completed.detector.js';
import { detectDailyQuestConfirmedDetector } from './detect-daily-quest-confirmed.detector.js';
import { detectDailyQuestNotActiveDetector } from './detect-daily-quest-not-active.detector.js';
import { detectDailyQuestOptionsDetector } from './detect-daily-quest-options.detector.js';
import { detectDailyQuestStatusDetector } from './detect-daily-quest-status.detector.js';
import { detectEndOfFishingDetector } from './detect-end-of-fishing.detector.js';
import { detectEquipmentBoughtDetector } from './detect-equipment-bought.detector.js';
import { detectEventTwoDayTournamentDetector } from './detect-event-two-day-tournament.detector.js';
import {
  EXPEDITION_MARKED_DETECTORS,
  EXPEDITION_REPLY_DETECTORS,
} from './detect-expedition.detector.js';
import { detectExtendedPrestigeBumpDetector } from './detect-extended-prestige-bump.detector.js';
import { detectFishCountMilestoneDetector } from './detect-fish-count-milestone.detector.js';
import { detectFisherLevelRequiredDetector } from './detect-fisher-level-required.detector.js';
import { detectFishingCooldownPenaltyDetector } from './detect-fishing-cooldown-penalty.detector.js';
import { detectFurBalanceDetector } from './detect-fur-balance.detector.js';
import { detectGardenImprovedDetector } from './detect-garden-improved.detector.js';
// import { detectDailyQuestCompletedDetector } from './detect-daily-quest-completed.detector.js';
import { detectGatheringNotReadyDetector } from './detect-gathering-not-ready.detector.js';
import { detectGatheringReturnedDetector } from './detect-gathering-returned.detector.js';
import { detectGatheringStartedDetector } from './detect-gathering-started.detector.js';
import { detectGoodsAvailabilityDetector } from './detect-goods-availability.detector.js';
import { detectGoodsNotEnoughDetector } from './detect-goods-not-enough.detector.js';
import { detectGoodsNotOwnedDetector } from './detect-goods-not-owned.detector.js';
import { detectGoodsSoldDetector } from './detect-goods-sold.detector.js';
import { detectGoodsUnknownDetector } from './detect-goods-unknown.detector.js';
import {
  detectGuildRaidAttackCooldownDetector,
  detectGuildRaidBossTookHitDetector,
  detectGuildRaidStartedDetector,
  detectGuildRaidSummonedDetector,
  detectGuildRaidWonDetector,
} from './detect-guild-raid.detector.js';
import { detectGuildDetector } from './detect-guild.detector.js';
import { detectGuildsBankDepositedDetector } from './detect-guilds-bank-deposited.detector.js';
import { detectGullStealFishDetector } from './detect-gull-steal-fish.detector.js';
import { detectHintFromStrangerDetector } from './detect-hint-from-stranger.detector.js';
import { detectIntelligenceNotReadyDetector } from './detect-intelligence-not-ready.detector.js';
import { detectMealCookedDetector } from './detect-meal-cooked.detector.js';
import { detectMiningNotReadyDetector } from './detect-mining-not-ready.detector.js';
import { detectMiningProgressDetector } from './detect-mining-progress.detector.js';
import { detectMiningReturnedDetector } from './detect-mining-returned.detector.js';
import { detectMiningStartedDetector } from './detect-mining-started.detector.js';
import { detectNoHarvestYetDetector } from './detect-no-harvest-yet.detector.js';
import { detectNoScoutedPositionDetector } from './detect-no-scouted-position.detector.js';
import { detectNotEnoughMembersForRaidDetector } from './detect-not-enough-members-for-raid.detector.js';
import { detectOnRestartDetector } from './detect-on-restart.detector.js';
import { detectPlayerLeveledUpDetector } from './detect-player-leveled-up.detector.js';
import { detectPoliceCheckMissedDetector } from './detect-police-check-missed.detector.js';
import { detectPoliceCheckWaitingDetector } from './detect-police-check-waiting.detector.js';
import { detectPotionCookedDetector } from './detect-potion-cooked.detector.js';
import { detectPrestigeBumpDetector } from './detect-prestige-bump.detector.js';
import { detectProfileResponseDetector } from './detect-profile-response.detector.js';
import { detectPushedToShoreDetector } from './detect-pushed-to-shore.detector.js';
import {
  detectBottleQuestCancelledDetector,
  detectDailyQuestCancelledDetector,
} from './detect-quest-cancelled.detector.js';
import { detectRepositionToScoutedLocationDetector } from './detect-reposition-to-scouted-locatation.detector.js';
import { detectRequrryingQuestInDetector } from './detect-requrring-quest-in.detector.js';
import { detectReturnWithEmptyBoatDetector } from './detect-return-with-empty-boat.detector.js';
import { detectRobberyBustedDetector } from './detect-robbery-busted.detector.js';
import { detectRobberyNotReadyDetector } from './detect-robbery-not-ready.detector.js';
import { detectRodNotReadyDetector } from './detect-rod-not-ready.detector.js';
import { detectSeaMonsterAppearanceDetector } from './detect-sea-monster-appearance.detector.js';
import { detectSeaMonsterDefeatedDetector } from './detect-sea-monster-defeated.detector.js';
import { detectSeaMonsterFledDetector } from './detect-sea-monster-fled.detector.js';
import {
  detectSeaMonsterAbsentDetector,
  detectSeaMonsterAttackCooldownDetector,
  detectSeaMonsterBlocksReturnDetector,
} from './detect-sea-monster-replies.detector.js';
import { detectSeaMonsterTookHitDetector } from './detect-sea-monster-took-hit.detector.js';
import { detectSeedPlantedDetector } from './detect-seed-planted.detector.js';
import { detectShovelImprovedDetector } from './detect-shovel-improved.detector.js';
import { detectSickleImprovedDetector } from './detect-sickle-improved.detector.js';
import { detectStillBusyWithGatheringDetector } from './detect-still-busy-with-gathering.detector.js';
import { detectStillBusyWithMiningDetector } from './detect-still-busy-with-mining.detector.js';
import { detectStillGatheringDetector } from './detect-still-gathering.detector.js';
import { detectStillMiningDetector } from './detect-still-mining.detector.js';
import { detectSummaryOfCatchDetector } from './detect-summary-of-catch.detector.js';
import { detectThisTitulusAlreadyGoneDetector } from './detect-this-titulus-alreadygone.detector.js';
import { detectTopFurEarnersDetector } from './detect-top-fur-earners.detector.js';
import { detectTopXpEarnersDetector } from './detect-top-xp-earners.detector.js';
import { detectUnknownOriginalTypeDetector } from './detect-unknown-original-type.detector.js';
import { detectUpgradeResourcesMissingDetector } from './detect-upgrade-resources-missing.detector.js';
import { detectWeeklyCupResultsDetector } from './detect-weekly-cup-results.detector.js';
import { detectWeeklyCupStatusDetector } from './detect-weekly-cup-status.detector.js';
import {
  detectWeeklyQuestRewardClaimedDetector,
  detectWeeklyQuestShareDoneDetector,
} from './detect-weekly-quest.detector.js';
import { detectWelcomeDetector } from './detect-welcome.detector.js';
import {
  detectWishAlreadyMadeDetector,
  detectWishMadeDetector,
} from './detect-wish.detector.js';

// NOTE & ATTENTION: new detectors should not be added at start of the list
// unless you 1000% sure about it.
export const MESSAGE_TYPE_DETECTORS = [
  // It must beat the 🎣💀 marker below, and it needs that exact marker plus
  // the cooldown wording, so no other line can match it.
  detectFishingCooldownPenaltyDetector,
  // '🗺️' expedition replies would otherwise be read as intelligence by the
  // marker table below; each is matched by its exact opening.
  ...EXPEDITION_MARKED_DETECTORS,
  detectByOriginalTypeDetector,
  detectGoodsAvailabilityDetector,
  detectEquipmentBoughtDetector,
  detectByMessagePrefixDetector,
  detectProfileResponseDetector,
  // MARKER: new detectors should only added after this comment
  // The aquarium parts share the summary's marker, so they go first.
  detectAquariumPartDetector,
  detectAquariumDetector,
  detectCaughtFishLegendaryDetector,
  detectCaughtFishEpicDetector,
  detectCaughtFishRareDetector,
  detectCaughtTrashDetector,
  // Keep the broad regular-fish detector behind the rare-fish content check.
  detectCaughtFishRegularDetector,
  detectSummaryOfCatchDetector,
  detectEndOfFishingDetector,
  detectDailyQuestOptionsDetector,
  detectDailyQuestConfirmedDetector,
  detectDailyQuestStatusDetector,
  // detectDailyQuestCompletedDetector,
  detectDailyQuestAlreadyCompletedDetector,
  detectDailyQuestNotActiveDetector,
  // Keep the broad '❌' bottle-quest detector behind the daily quest's.
  detectDailyQuestCancelledDetector,
  detectBottleQuestCancelledDetector,
  detectDailyBonusAlreadyClaimedDetector,
  detectWishMadeDetector,
  detectWishAlreadyMadeDetector,
  detectAdhocQuestStatusDetector,
  detectSeedPlantedDetector,
  detectIntelligenceNotReadyDetector,
  detectStillGatheringDetector,
  detectStillMiningDetector,
  detectWelcomeDetector,
  detectGatheringNotReadyDetector,
  detectGullStealFishDetector,
  detectAlreadyOnWaterDetector,
  detectPushedToShoreDetector,
  detectRepositionToScoutedLocationDetector,
  detectCookMealDetector,
  detectCookPotionDetector,
  detectPotionCookedDetector,
  detectMealCookedDetector,
  detectGardenImprovedDetector,
  detectNoHarvestYetDetector,
  detectThisTitulusAlreadyGoneDetector,
  detectEventTwoDayTournamentDetector,
  detectTopFurEarnersDetector,
  detectBoatImprovedDetector,
  detectPoliceCheckMissedDetector,
  detectRobberyBustedDetector,
  detectRobberyNotReadyDetector,
  detectPlayerLeveledUpDetector,
  detectTopXpEarnersDetector,
  detectDailyCupManualStatusDetector,
  detectDailyCupAutoStatusDetector,
  detectDailyCupResultsDetector,
  detectBoatLeftMarinaDetector,
  detectActionRequiresSailingDetector,
  detectActionRequiresShoreDetector,
  detectReturnWithEmptyBoatDetector,
  detectRodNotReadyDetector,
  detectNoScoutedPositionDetector,
  detectBoatDetailsDetector,
  detectHintFromStrangerDetector,
  detectStillBusyWithGatheringDetector,
  detectStillBusyWithMiningDetector,
  detectShovelImprovedDetector,
  detectSickleImprovedDetector,
  detectWeeklyCupStatusDetector,
  detectWeeklyCupResultsDetector,
  detectPoliceCheckWaitingDetector,
  detectPrestigeBumpDetector,
  detectExtendedPrestigeBumpDetector,
  detectMiningNotReadyDetector,
  detectAchievementsDetector,
  detectFishCountMilestoneDetector,
  detectAchievementsListDetector,
  detectWeeklyQuestShareDoneDetector,
  detectWeeklyQuestRewardClaimedDetector,
  detectGuildsBankDepositedDetector,
  detectGuildDetector,
  detectNotEnoughMembersForRaidDetector,
  detectGuildRaidSummonedDetector,
  detectGuildRaidStartedDetector,
  detectGuildRaidBossTookHitDetector,
  detectGuildRaidAttackCooldownDetector,
  detectGuildRaidWonDetector,
  detectSeaMonsterAppearanceDetector,
  detectSeaMonsterDefeatedDetector,
  detectSeaMonsterFledDetector,
  detectSeaMonsterAttackCooldownDetector,
  detectSeaMonsterAbsentDetector,
  detectSeaMonsterBlocksReturnDetector,
  detectOnRestartDetector,
  detectAfterRestartDetector,
  detectMiningStartedDetector,
  detectMiningProgressDetector,
  detectMiningReturnedDetector,
  detectGatheringStartedDetector,
  detectGatheringReturnedDetector,
  detectSeaMonsterTookHitDetector,
  detectGoodsSoldDetector,
  detectGoodsUnknownDetector,
  detectGoodsNotOwnedDetector,
  detectGoodsNotEnoughDetector,
  detectFurBalanceDetector,
  detectBoatAtMaxLevelDetector,
  detectFisherLevelRequiredDetector,
  detectUpgradeResourcesMissingDetector,
  detectBankDepositExistsDetector,
  detectBankNoDepositDetector,
  detectBankWithdrawalCooldownDetector,
  detectBankOnlyAshoreDetector,
  ...EXPEDITION_REPLY_DETECTORS,
  // no new detectors should be added after this comment unless you 1000% sure about it
  detectUnknownOriginalTypeDetector,
  detectRequrryingQuestInDetector,
];
