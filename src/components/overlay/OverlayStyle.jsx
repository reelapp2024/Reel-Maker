import React from 'react';

export default function OverlayStyle({ activeOverlayIndex, config, updateOverlayConfig }) {
  return (
    <div className="bg-indigo-500/[0.03] p-2.5 rounded-xl border border-indigo-500/[0.06]">
      <p className="text-[10px] text-gray-500 mb-2 font-medium">STYLE</p>

      <div className="grid grid-cols-2 gap-1 mb-2">
        {['box', 'stroke'].map((style) => (
          <button
            key={style}
            onClick={() => updateOverlayConfig(activeOverlayIndex, 'styleType', style)}
            className={`p-1.5 rounded text-xs transition ${
              config.overlays[activeOverlayIndex].styleType === style
                ? 'bg-purple-600 text-white'
                : 'bg-indigo-500/[0.05] text-gray-500 hover:bg-indigo-500/[0.08]'
            }`}
          >
            {style === 'box' ? '▣ Box' : '◯ Stroke'}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 mb-2">
        <div>
          <label className="text-[10px] text-gray-500 block mb-1">Text Color</label>
          <div className="flex items-center gap-1 bg-gray-700 rounded p-1">
            <input
              type="color"
              value={config.overlays[activeOverlayIndex].color}
              onChange={(e) => updateOverlayConfig(activeOverlayIndex, 'color', e.target.value)}
              className="w-8 h-6 rounded bg-transparent border-none cursor-pointer"
            />
            <span className="text-[9px] text-gray-400 flex-1">{config.overlays[activeOverlayIndex].color}</span>
          </div>
        </div>
        <div>
          <label className="text-[10px] text-gray-500 block mb-1">
            {config.overlays[activeOverlayIndex].styleType === 'box' ? 'Bg Color' : 'Stroke Color'}
          </label>
          <div className="flex items-center gap-1 bg-gray-700 rounded p-1">
            {config.overlays[activeOverlayIndex].styleType === 'box' ? (
              <input
                type="color"
                value={config.overlays[activeOverlayIndex].bgColor}
                onChange={(e) => updateOverlayConfig(activeOverlayIndex, 'bgColor', e.target.value)}
                className="w-8 h-6 rounded bg-transparent border-none cursor-pointer"
              />
            ) : (
              <input
                type="color"
                value={config.overlays[activeOverlayIndex].strokeColor}
                onChange={(e) => updateOverlayConfig(activeOverlayIndex, 'strokeColor', e.target.value)}
                className="w-8 h-6 rounded bg-transparent border-none cursor-pointer"
              />
            )}
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              className="flex-1 h-1.5 bg-gray-600 rounded"
              value={
                config.overlays[activeOverlayIndex].styleType === 'box'
                  ? config.overlays[activeOverlayIndex].bgOpacity
                  : config.overlays[activeOverlayIndex].strokeOpacity || 1
              }
              onChange={(e) =>
                updateOverlayConfig(
                  activeOverlayIndex,
                  config.overlays[activeOverlayIndex].styleType === 'box' ? 'bgOpacity' : 'strokeOpacity',
                  parseFloat(e.target.value)
                )
              }
            />
          </div>
        </div>
      </div>

      {config.overlays[activeOverlayIndex].styleType === 'box' && (
        <div className="pt-2 border-t border-gray-700/50 space-y-2">
          <p className="text-[10px] text-gray-500 font-medium">Box Background</p>
          <div>
            <label className="text-[9px] text-gray-500 block mb-0.5">Box Opacity</label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                className="flex-1 h-1.5 bg-gray-600 rounded"
                value={config.overlays[activeOverlayIndex].bgOpacity ?? 1}
                onChange={(e) => updateOverlayConfig(activeOverlayIndex, 'bgOpacity', parseFloat(e.target.value))}
              />
              <span className="text-[9px] w-8">{(config.overlays[activeOverlayIndex].bgOpacity ?? 1).toFixed(1)}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[9px] text-gray-500 block mb-0.5">Box Position X (%)</label>
              <input
                type="number"
                min="-10"
                max="10"
                step="0.5"
                value={config.overlays[activeOverlayIndex].boxOffsetX ?? 0}
                onChange={(e) => updateOverlayConfig(activeOverlayIndex, 'boxOffsetX', parseFloat(e.target.value) || 0)}
                className="w-full bg-[#080b16] border border-indigo-500/[0.1] rounded-lg text-[10px] p-1"
              />
            </div>
            <div>
              <label className="text-[9px] text-gray-500 block mb-0.5">Box Position Y (%)</label>
              <input
                type="number"
                min="-10"
                max="10"
                step="0.5"
                value={config.overlays[activeOverlayIndex].boxOffsetY ?? 0}
                onChange={(e) => updateOverlayConfig(activeOverlayIndex, 'boxOffsetY', parseFloat(e.target.value) || 0)}
                className="w-full bg-[#080b16] border border-indigo-500/[0.1] rounded-lg text-[10px] p-1"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
