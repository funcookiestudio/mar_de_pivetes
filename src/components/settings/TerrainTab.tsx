import React from 'react';
import type { SettingsModalProps } from './types';

export interface TerrainTabProps {
  onResetTerrainWorld: SettingsModalProps['onResetTerrainWorld'];
  onSaveTerrainWorld?: SettingsModalProps['onSaveTerrainWorld'];
  onLoadTerrainWorld?: SettingsModalProps['onLoadTerrainWorld'];
  terrainStats: SettingsModalProps['terrainStats'];
  showToast: (msg: string) => void;
  /** Online, só o servidor muda o mundo: gerar, salvar e carregar somem. */
  online?: boolean;
}

export const TerrainTab: React.FC<TerrainTabProps> = ({ onResetTerrainWorld, onSaveTerrainWorld, onLoadTerrainWorld, terrainStats, showToast, online }: TerrainTabProps) => (
    <div className="space-y-4 text-xs">
      <div className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-3 shadow-md">
        <div className="font-black text-sm text-[#ffd400] uppercase border-b border-white/10 pb-2">
          Estatísticas do Arquipélago
        </div>
        <div className="flex justify-between py-1">
          <span className="text-white/70">Chunks Ativos:</span>
          <span className="font-mono font-bold text-white">{terrainStats.chunks}</span>
        </div>
        <div className="flex justify-between py-1 border-t border-white/10">
          <span className="text-white/70">Deformações de Casco:</span>
          <span className="font-mono font-bold text-white">{terrainStats.edits}</span>
        </div>
        <div className="flex justify-between py-1 border-t border-white/10">
          <span className="text-white/70">Motor de Terreno:</span>
          <span className="text-[#38ef7d] font-bold">GPU Procedural Heightfield</span>
        </div>
      </div>

      {!online && (<>
      <button
        onClick={() => {
          onResetTerrainWorld();
          showToast('Novo mundo gerado!');
        }}
        className="w-full py-3 bg-[#d9954f] hover:bg-[#ffc247] text-[#231009] font-black rounded-2xl transition-all shadow-lg active:scale-98 cursor-pointer text-xs uppercase tracking-wider flex items-center justify-center gap-2"
      >
        <span>🏝️</span> Gerar Novo Arquipélago
      </button>

      {onSaveTerrainWorld && onLoadTerrainWorld && (
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => showToast(onSaveTerrainWorld() ? 'Mundo salvo!' : 'Não foi possível salvar o mundo.')}
            className="py-3 bg-black/40 hover:bg-white/10 border border-white/10 text-white font-black rounded-2xl transition-all active:scale-98 cursor-pointer text-xs uppercase tracking-wider"
          >
            💾 Salvar mundo
          </button>
          <button
            onClick={() => showToast(onLoadTerrainWorld() ? 'Mundo carregado!' : 'Nenhum mundo salvo para carregar.')}
            className="py-3 bg-black/40 hover:bg-white/10 border border-white/10 text-white font-black rounded-2xl transition-all active:scale-98 cursor-pointer text-xs uppercase tracking-wider"
          >
            📂 Carregar mundo
          </button>
        </div>
      )}
      </>)}
    </div>
);
