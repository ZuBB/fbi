import { detectAdhocQuestStatusDetector } from './detect-adhoc-quest-status.detector.js';
import { detectByMessagePrefixDetector } from './detect-by-message-prefix.detector.js';
import { detectByOriginalTypeDetector } from './detect-by-original-type.detector.js';
import { detectDailyQuestConfirmedDetector } from './detect-daily-quest-confirmed.detector.js';
import { detectDailyQuestOptionsDetector } from './detect-daily-quest-options.detector.js';
import { detectProfileResponseDetector } from './detect-profile-response.detector.js';
import { detectIntelligenceNotReadyDetector } from './detect-intelligence-not-ready.detector.js';
import { detectRodNotReadyDetector } from './detect-rod-not-ready.detector.js';
import { detectStillGatheringDetector } from './detect-still-gathering.detector.js';
import { detectStillMiningDetector } from './detect-still-mining.detector.js';
import { detectUnknownOriginalTypeDetector } from './detect-unknown-original-type.detector.js';
import { detectEndOfFishingDetector } from './detect-end-of-fishing.detector.js';
import { detectDailyQuestStatusDetector } from './detect-daily-quest-status.detector.js';
import { detectSeedPlantedDetector } from './detect-seed-planted.detector.js';
import { detectGuideDetector } from './detect-guide.detector.js';
import { detectWelcomeDetector } from './detect-welcome.detector.js';
import { detectRequrryingQuestInDetector } from './detect-requrring-quest-in.detector.js';
// import { detectDailyQuestCompletedDetector } from './detect-daily-quest-completed.detector.js';
import { detectGatheringNotReadyDetector } from './detect-gathering-not-ready.detector.js';
import { detectGullStealFishDetector } from './detect-gull-steal-fish.detector.js';
import { detectPushedToShoreDetector } from './detect-pushed-to-shore.detector.js';
import { detectMealCookedDetector } from './detect-meal-cooked.detector.js';
import { detectGardenImprovedDetector } from './detect-garden-improved.detector.js';
import { detectNoHarvestYetDetector } from './detect-no-harvest-yet.detector.js';
import { detectThisTitulusAlreadyGoneDetector } from './detect-this-titulus-alreadygone.detector.js';
import { detectEventTwoDayTournamentDetector } from './detect-event-two-day-tournament.detector.js';
import { detectTopFurEarnersDetector } from './detect-top-fur-earners.detector.js';

export const MESSAGE_TYPE_DETECTORS = [
  detectByOriginalTypeDetector,
  detectByMessagePrefixDetector,
  detectProfileResponseDetector,
  detectRodNotReadyDetector,
  detectEndOfFishingDetector,
  detectDailyQuestOptionsDetector,
  detectDailyQuestConfirmedDetector,
  detectDailyQuestStatusDetector,
  // detectDailyQuestCompletedDetector,
  detectAdhocQuestStatusDetector,
  detectSeedPlantedDetector,
  detectIntelligenceNotReadyDetector,
  detectStillGatheringDetector,
  detectStillMiningDetector,
  detectGuideDetector,
  detectWelcomeDetector,
  detectGatheringNotReadyDetector,
  detectGullStealFishDetector,
  detectPushedToShoreDetector,
  detectMealCookedDetector,
  detectGardenImprovedDetector,
  detectNoHarvestYetDetector,
  detectThisTitulusAlreadyGoneDetector,
  detectEventTwoDayTournamentDetector,
  detectTopFurEarnersDetector,
  // no new detectors should be added after this comment unless you 1000% sure about it
  detectUnknownOriginalTypeDetector,
  detectRequrryingQuestInDetector,
];
