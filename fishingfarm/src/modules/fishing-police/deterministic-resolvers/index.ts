import { arithmeticResolver } from './arithmetic-resolver.js';
import { categoryExclusionResolver } from './category-exclusion-resolver.js';
import { fishCountResolver } from './fish-count-resolver.js';
import { genericMultipleChoiceResolver } from './generic-multiple-choice-resolver.js';
import { missingLetterResolver } from './missing-letter-resolver.js';
import type { FishingPoliceResolver } from './types.js';
import { unscrambleResolver } from './unscramble-resolver.js';

export const defaultFishingPoliceResolvers: FishingPoliceResolver[] = [
  fishCountResolver,
  missingLetterResolver,
  unscrambleResolver,
  arithmeticResolver,
  categoryExclusionResolver,
  genericMultipleChoiceResolver,
];
