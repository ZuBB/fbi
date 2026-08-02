const FIELD_SEPARATOR = '|';

export type GoodsCatalogEntry = {
  internalName: string;
  icon: string | null;
  externalName: string | null;
};

export type RawGoodsIdentity = {
  icon: string | null;
  externalName: string | null;
};

export type UnknownGoodsCatalogCandidate = RawGoodsIdentity & {
  rawSegment: string;
};

const LEADING_ICON_REGEX =
  /^(?<icon>(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)+)/u;

export const normalizeGoodsText = (value: string): string | null => {
  const normalized = value.trim().replace(/\s+/gu, ' ');

  return normalized.length > 0 ? normalized : null;
};

export const parseRawGoodsIdentity = (label: string): RawGoodsIdentity => {
  const normalizedLabel = normalizeGoodsText(label);

  if (!normalizedLabel) {
    return {
      icon: null,
      externalName: null,
    };
  }

  const match = normalizedLabel.match(LEADING_ICON_REGEX);
  const icon = match?.groups?.icon ?? null;

  if (!icon) {
    return {
      icon: null,
      externalName: normalizedLabel,
    };
  }

  return {
    icon,
    externalName: normalizeGoodsText(normalizedLabel.slice(icon.length)),
  };
};

const matchesExternalName = (
  entry: GoodsCatalogEntry,
  externalName: string,
): boolean => {
  return normalizeGoodsText(entry.externalName ?? '') === externalName;
};

export const resolveGoodsInternalName = (
  identity: RawGoodsIdentity,
  catalog: GoodsCatalogEntry[],
): string | null => {
  const { icon, externalName } = identity;

  if (icon && externalName) {
    const exactMatch = catalog.find(
      (entry): boolean =>
        entry.icon === icon && matchesExternalName(entry, externalName),
    );

    if (exactMatch) {
      return exactMatch.internalName;
    }
  }

  if (externalName) {
    const externalNameMatches = catalog.filter((entry): boolean =>
      matchesExternalName(entry, externalName),
    );

    if (externalNameMatches.length === 1) {
      return externalNameMatches[0].internalName;
    }
  }

  if (icon) {
    const iconMatches = catalog.filter((entry): boolean => entry.icon === icon);

    if (iconMatches.length === 1) {
      return iconMatches[0].internalName;
    }

    if (!externalName && iconMatches.length > 1) {
      // Temporary v1 fallback until duplicate-icon goods get deeper handling.
      return iconMatches[0].internalName;
    }
  }

  return null;
};

export const createGoodsCandidateKey = (
  messageType: string,
  candidate: UnknownGoodsCatalogCandidate,
): string => {
  const normalizedRawSegment = normalizeGoodsText(candidate.rawSegment) ?? '';
  const hasParsedIdentity = Boolean(candidate.icon || candidate.externalName);
  const candidateKey = hasParsedIdentity
    ? [candidate.icon ?? '', candidate.externalName ?? ''].join('|')
    : normalizedRawSegment;

  return [messageType, candidateKey].join(FIELD_SEPARATOR);
};
