import React from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import {
  FormationType,
  PALETTES,
  PaletteId,
  SimulationConfig,
} from '../types/particle';

interface ControlPanelProps {
  config: SimulationConfig;
  isActive: boolean;
  onChange: (next: SimulationConfig) => void;
  onScatter: () => void;
  onReset: () => void;
}

const FORMATIONS: { id: FormationType; label: string }[] = [
  { id: 'sphere', label: 'Sphere' },
  { id: 'ring', label: 'Ring' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'lattice', label: 'Lattice' },
];

const PALETTE_LIST = Object.values(PALETTES);

export const ControlPanel: React.FC<ControlPanelProps> = ({
  config,
  isActive,
  onChange,
  onScatter,
  onReset,
}) => {
  const activePalette = PALETTES[config.palette];

  const updateField = <K extends keyof SimulationConfig>(
    key: K,
    value: SimulationConfig[K]
  ) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <aside
      aria-label="Particle sculpture controls"
      className="w-full sm:w-[328px] rounded-2xl border border-white/10 bg-[#11131b]/88 backdrop-blur-xl p-5 shadow-2xl shadow-black/60 text-zinc-100"
    >
      <div className="space-y-5">
        {/* Formation selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Formation</span>
            <span className="text-zinc-300 capitalize">{config.formation}</span>
          </div>
          <div
            role="group"
            aria-label="Particle formation"
            className="grid grid-cols-4 gap-1 rounded-xl bg-white/[0.04] p-1 border border-white/[0.06]"
          >
            {FORMATIONS.map((item) => {
              const active = config.formation === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => updateField('formation', item.id)}
                  className={`px-2 py-2 text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white ${
                    active
                      ? 'bg-white/14 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Palette selector */}
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-xs text-zinc-400">Spectrum</span>
          <div role="group" aria-label="Color spectrum" className="flex items-center gap-2.5">
            {PALETTE_LIST.map((pal) => {
              const active = config.palette === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => updateField('palette', pal.id as PaletteId)}
                  aria-label={pal.label}
                  aria-pressed={active}
                  title={pal.label}
                  className={`h-6 w-6 rounded-full transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                    active ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#11131b]' : 'opacity-70 hover:opacity-100 hover:scale-105'
                  }`}
                  style={{ backgroundColor: pal.swatch }}
                />
              );
            })}
          </div>
        </div>

        <div className="h-px bg-white/[0.08]" />

        {/* Motion & density sliders */}
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Particle Density</span>
              <span className="font-mono-num text-zinc-200">
                {config.particleCount.toLocaleString()} pts
              </span>
            </div>
            <input
              type="range"
              min={400}
              max={2400}
              step={100}
              value={config.particleCount}
              onChange={(e) => updateField('particleCount', Number(e.target.value))}
              className="studio-slider"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Motion Speed</span>
              <span className="font-mono-num text-zinc-200">
                <span className="text-zinc-400 font-sans">
                  {isActive ? 'Active' : 'Inactive'}
                </span>{' '}
                · {config.rotationSpeed.toFixed(1)}×
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={2.5}
              step={0.1}
              value={config.rotationSpeed}
              onChange={(e) => updateField('rotationSpeed', Number(e.target.value))}
              className="studio-slider"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Return Tension</span>
              <span className="font-mono-num text-zinc-200">
                {config.springTension.toFixed(3)}
              </span>
            </div>
            <input
              type="range"
              min={0.02}
              max={0.14}
              step={0.005}
              value={config.springTension}
              onChange={(e) => updateField('springTension', Number(e.target.value))}
              className="studio-slider"
            />
          </label>
        </div>

        {/* Constellation toggle */}
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-xs text-zinc-400">Constellation Links</span>
          <button
            type="button"
            role="switch"
            aria-checked={config.showLinks}
            onClick={() => updateField('showLinks', !config.showLinks)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
              config.showLinks ? 'bg-white/25' : 'bg-white/10'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-150 ${
                config.showLinks ? 'translate-x-6' : 'translate-x-1'
              }`}
              style={{
                backgroundColor: config.showLinks ? activePalette.accentHex : '#a1a1aa',
              }}
            />
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onScatter}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl text-zinc-950 transition-opacity duration-150 hover:opacity-90 active:scale-[0.99] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            style={{ backgroundColor: activePalette.accentHex }}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Scatter Pulse</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            aria-label="Reset parameters to defaults"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08] hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
