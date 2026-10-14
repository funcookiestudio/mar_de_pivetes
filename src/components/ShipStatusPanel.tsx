import React from 'react';

interface ShipStatusPanelProps {
  isOpen: boolean;
  onClose: () => void;
  hullIntegrity: number;
  wood: number;
  isRepairing: boolean;
}

export const ShipStatusPanel: React.FC<ShipStatusPanelProps> = ({
  isOpen,
  onClose,
  hullIntegrity,
  wood,
  isRepairing
}) => {
  if (!isOpen) return null;

  const hullColor = hullIntegrity < 30 ? "bg-red-500" : "bg-green-400";

  return (
    <div
      className="fixed z-40 bg-[#150b06]/95 border-2 border-[#ffc247] rounded-lg p-5 text-white shadow-2xl backdrop-blur-md"
      style={{
        top: '120px',
        right: '20px',
        width: '260px'
      }}
    >
      <div className="flex justify-between items-center mb-4 border-b border-[#ffc247]/30 pb-2">
        <h2 className="text-lg font-black text-[#ffc247] tracking-widest">SHIP STATUS</h2>
        <button onClick={onClose} className="text-white hover:text-[#ffc247] font-bold text-lg">✕</button>
      </div>
      
      <div className="space-y-4">
        {/* Hull Health Progress Bar */}
        <div>
          <div className="flex justify-between text-xs mb-1 font-bold">
            <span>HULL INTEGRITY</span>
            <span>{Math.floor(hullIntegrity)}%</span>
          </div>
          <div className="w-full h-3 bg-black rounded-full overflow-hidden border border-[#ffc247]/50">
            <div 
              className={`h-full ${hullColor} transition-all duration-500`}
              style={{ width: `${hullIntegrity}%` }}
            />
          </div>
        </div>

        {/* Resources */}
        <div className="flex justify-between items-center bg-[#26160c] p-2 rounded border border-[#ffc247]/20">
          <span className="text-xs font-bold text-[#ffc247]">WOOD RESOURCES</span>
          <span className="text-sm font-mono font-bold text-white">🪵 {Math.floor(wood)}</span>
        </div>

        {/* Repair Status */}
        <div className={`p-3 rounded border text-center font-bold text-sm ${isRepairing ? 'bg-[#ffc247]/20 border-[#ffc247] text-[#ffc247] animate-pulse' : 'bg-black/30 border-transparent text-gray-400'}`}>
          {isRepairing ? '⚡ REPAIRING HULL...' : 'STATUS: SECURE'}
        </div>
      </div>
    </div>
  );
};
