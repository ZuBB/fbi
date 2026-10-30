export type FishingPoliceResolverResult = {
  answer: string | null;
  puzzleType: string;
};

export type FishingPoliceResolver = {
  puzzleType: string;
  resolve(
    question: string,
  ): FishingPoliceResolverResult | Promise<FishingPoliceResolverResult>;
};
