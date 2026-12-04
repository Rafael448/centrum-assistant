export type FormationType = 'sphere' | 'ring' | 'spiral' | 'lattice';

export type PaletteId = 'amber' | 'glacier' | 'rose' | 'silver';

export interface VoiceSignal {
  speaking: boolean;
  pulse: number;
  hasBoundary: boolean;
  lastBoundaryAt: number;
  startedAt: number;
  text: string;
}

export interface PaletteConfig {
  id: PaletteId;
  label: string;
  swatch: string;
  coreRgb: [number, number, number];
  edgeRgb: [number, number, number];
  accentHex: string;
}

export interface SimulationConfig {
  formation: FormationType;
  palette: PaletteId;
  particleCount: number;
  rotationSpeed: number;
  springTension: number;
  showLinks: boolean;
}

export const PALETTES: Record<PaletteId, PaletteConfig> = {
  amber: {
    id: 'amber',
    label: 'Solar Amber',
    swatch: '#F59E0B',
    coreRgb: [253, 224, 71],
    edgeRgb: [234, 88, 12],
    accentHex: '#F59E0B',
  },
  glacier: {
    id: 'glacier',
    label: 'Glacier Blue',
    swatch: '#38BDF8',
    coreRgb: [224, 242, 254],
    edgeRgb: [2, 132, 199],
    accentHex: '#38BDF8',
  },
  rose: {
    id: 'rose',
    label: 'Cinnabar',
    swatch: '#FB7185',
    coreRgb: [255, 228, 230],
    edgeRgb: [225, 29, 72],
    accentHex: '#FB7185',
  },
  silver: {
    id: 'silver',
    label: 'Monochrome',
    swatch: '#E5E7EB',
    coreRgb: [255, 255, 255],
    edgeRgb: [148, 163, 184],
    accentHex: '#E5E7EB',
  },
};

export const DEFAULT_CONFIG: SimulationConfig = {
  formation: 'sphere',
  palette: 'glacier',
  particleCount: 1000,
  rotationSpeed: 0.2,
  springTension: 0.065,
  showLinks: false,
};
