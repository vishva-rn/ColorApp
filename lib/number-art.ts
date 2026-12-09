export type ArtRegion = { id: string; path: string; color: number; x: number; y: number; r?: number };
export type ArtGradient = readonly [light: string, shade: string];

export type NumberArt = {
  id: string;
  title: string;
  category: string;
  palette: string[];
  gradients?: ArtGradient[];
  regions: ArtRegion[];
  details?: string[];
  size?: number;
  outline?: { uri: string };
  /** Optional painted picture (same size as the page): coloured areas show this instead of a flat colour. */
  painted?: { uri: string };
  lineWidth?: number;
};
