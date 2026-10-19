import React from 'react';
import { NavTelemetry } from '../ocean/OceanScene';
import { fpvView } from '../core/state';
import { ISLAND_NAMES, viewHeadingDeg } from '../world/islands/compassMarks';
import { IslandGlyph, useIslandMarks } from './IslandMarks';
import { VitalsRing } from './VitalsRing';

interface WindCompassHUDProps {
  navTelemetry?: NavTelemetry;
  hullIntegrity: number;
  /** Vida do jogador (0..100), na metade esquerda do anel. */
  playerIntegrity?: number;
  wood: number;
  windSpeed: number;
  windDirDeg: number;
}

function getCardinalAbbr(deg: number): string {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  if (norm >= 337.5 || norm < 22.5) return 'N';
  if (norm >= 22.5 && norm < 67.5) return 'NE';
  if (norm >= 67.5 && norm < 112.5) return 'L';
  if (norm >= 112.5 && norm < 157.5) return 'SE';
  if (norm >= 157.5 && norm < 202.5) return 'S';
  if (norm >= 202.5 && norm < 247.5) return 'SO';
  if (norm >= 247.5 && norm < 292.5) return 'O';
  return 'NO';
}

function getPointOfSailBadge(name?: string): { label: string; color: string } {
  if (!name) return { label: 'POPA', color: '#38ef7d' };
  if (name.includes('Zona morta')) return { label: 'Z.MORTA', color: '#ff4d4d' };
  if (name.includes('Bolina')) return { label: 'BOLINA', color: '#f59e0b' };
  if (name.includes('Través')) return { label: 'TRAVÉS', color: '#38ef7d' };
  if (name.includes('Largo')) return { label: 'LARGO', color: '#38ef7d' };
  if (name.includes('Popa')) return { label: 'POPA', color: '#38ef7d' };
  return { label: name.slice(0, 7).toUpperCase(), color: '#7fe3f0' };
}

function useSmoothRotation(targetAngle: number): React.RefObject<HTMLDivElement | null> {
  const ref = React.useRef<HTMLDivElement>(null);
  const currentRef = React.useRef(targetAngle);
  const targetRef = React.useRef(targetAngle);
  React.useEffect(() => { targetRef.current = targetAngle; }, [targetAngle]);
  React.useEffect(() => {
    let frameId: number;
    const animate = () => {
      let diff = targetRef.current - currentRef.current;
      while (diff > 180) diff -= 360;
      while (diff < -180) diff += 360;
      if (Math.abs(diff) > 0.01) {
        currentRef.current += diff * 0.1;
        if (ref.current) {
          ref.current.style.transform = `rotate(${currentRef.current}deg)`;
        }
      }
      frameId = requestAnimationFrame(animate);
    };
    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, []);
  return ref;
}


/** Fora do navio o mostrador gira para o lado em que o jogador olha (o de cima é a frente); a bordo fica com o N fixo. */
function useViewRotation(active: boolean): React.RefObject<HTMLDivElement | null> {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!active) {
      if (ref.current) ref.current.style.transform = '';
      return;
    }
    let frameId: number;
    const animate = () => {
      if (ref.current) ref.current.style.transform = `rotate(${viewHeadingDeg(fpvView.yaw).toFixed(1)}deg)`;
      frameId = requestAnimationFrame(animate);
    };
    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [active]);
  return ref;
}

export const WindCompassHUD: React.FC<WindCompassHUDProps> = ({
  navTelemetry,
  hullIntegrity,
  playerIntegrity = 100,
  wood,
  windSpeed,
  windDirDeg
}) => {
  const speed = navTelemetry ? navTelemetry.windSpeed : windSpeed;
  const dirDeg = navTelemetry ? navTelemetry.windDirDeg : windDirDeg;
  const headingDeg = navTelemetry ? navTelemetry.headingDeg : 0;
  const sailBadge = getPointOfSailBadge(navTelemetry?.pointOfSail);
  const cardinal = getCardinalAbbr(dirDeg);
  
  const smoothDir = useSmoothRotation(dirDeg);
  const smoothHeading = useSmoothRotation(360 - headingDeg);
  const { marks, headingDeg: markHeading, offShip } = useIslandMarks();
  const dialRef = useViewRotation(offShip);

  return (
    <div
      id="wind-compass-hud"
      title={`Bússola do Vento: vem de ${Math.round(dirDeg)}° (${cardinal}), ${speed.toFixed(1)} m/s`}
      className="fixed z-[var(--z-hud)] flex flex-col items-center select-none pointer-events-none"
      style={{
        top: 'max(20px, var(--sa-top))',
        right: 'max(20px, var(--sa-right))'
      }}
    >
      {/* Mostrador Redondo da Bússola */}
      <div
        className="relative rounded-full shadow-2xl flex items-center justify-center"
        style={{
          width: 'clamp(87px, 21vmin, 114px)',
          height: 'clamp(87px, 21vmin, 114px)',
          background: 'radial-gradient(circle at 40% 35%, #2a3a52 0%, #121c2b 60%, #080d15 100%)',
          border: '3px solid #ffc247',
          margin: '10px', // espaço para o anel de vida, que fica por fora do mostrador
          boxShadow: '0 4px 15px rgba(0,0,0,0.7), inset 0 0 10px rgba(0,0,0,0.9), 0 0 12px rgba(255,194,71,0.25)'
        }}
      >
        {/* Anel de vida por fora do mostrador: jogador (esquerda) e casco (direita) */}
        <VitalsRing player={playerIntegrity} ship={hullIntegrity} />

        <div ref={dialRef} className="absolute inset-0 pointer-events-none" data-testid="dial">
        {/* Anel Externo de Graduação Náutica */}
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Círculo do Mostrador */}
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="rgba(255, 194, 71, 0.25)"
            strokeWidth="1"
          />
          <circle
            cx="50"
            cy="50"
            r="41"
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="0.5"
            strokeDasharray="2, 2"
          />

          {/* Marcas Cardinais de 45 em 45 graus */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
            const rad = (angle * Math.PI) / 180;
            const x1 = 50 + 44 * Math.sin(rad);
            const y1 = 50 - 44 * Math.cos(rad);
            const len = angle % 90 === 0 ? 5 : 3;
            const x2 = 50 + (44 - len) * Math.sin(rad);
            const y2 = 50 - (44 - len) * Math.cos(rad);
            return (
              <line
                key={angle}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={angle === 0 ? '#ffd400' : 'rgba(255, 255, 255, 0.4)'}
                strokeWidth={angle % 90 === 0 ? '1.8' : '1'}
              />
            );
          })}

          {/* Letras dos Pontos Cardinais */}
          <text x="50" y="16" fill="#ffd400" fontSize="8.5" fontWeight="900" textAnchor="middle" fontFamily="sans-serif">N</text>
          <text x="86" y="53" fill="rgba(255,255,255,0.7)" fontSize="7" fontWeight="bold" textAnchor="middle" fontFamily="sans-serif">L</text>
          <text x="50" y="89" fill="rgba(255,255,255,0.7)" fontSize="7" fontWeight="bold" textAnchor="middle" fontFamily="sans-serif">S</text>
          <text x="14" y="53" fill="rgba(255,255,255,0.7)" fontSize="7" fontWeight="bold" textAnchor="middle" fontFamily="sans-serif">O</text>
        </svg>

        {/* Pista externa dos marcadores de ilhas (quadro do mostrador: o N fica fixo; ângulo = -(rumo relativo + proa)) */}
        <svg
          viewBox="-12 -12 124 124"
          className="absolute pointer-events-none"
          style={{ inset: '-10%', width: '120%', height: '120%', overflow: 'visible' }}
          data-testid="island-track"
        >
          {marks.map((m) => {
            const a = (-(m.bearing + markHeading) * Math.PI) / 180;
            const x = 50 + 54 * Math.sin(a);
            const y = 50 - 54 * Math.cos(a);
            return (
              <g key={m.id} data-island={m.id} data-discovered={m.discovered ? '1' : '0'} transform={`translate(${x - 6} ${y - 6})`} style={{ color: m.id === 'ship' ? '#5ee1ff' : m.discovered ? '#ffd400' : '#9fb3c8' }}>
                <circle cx="6" cy="6" r="6.5" fill="#0b121c" stroke="currentColor" strokeWidth="0.8" />
                <svg x="1.5" y="1.5" width="9" height="9" viewBox="0 0 10 10"><IslandGlyph id={m.id} discovered={m.discovered} /></svg>
              </g>
            );
          })}
        </svg>

        {/* Silhueta Central do Navio (Gira com a proa/heading do navio); fora do navio some e a bússola segue o jogador */}
        {!offShip && <div
          ref={smoothHeading}
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          title={`Proa do Navio: ${Math.round(headingDeg)}°`}
        >
          <svg
            viewBox="0 0 40 40"
            className="w-[90%] h-[90%] filter drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
          >
            {/* Casco do barco visto de cima apontando para o topo */}
            <path
              d="M20,6 C23,12 25,22 23,32 C21,34 19,34 17,32 C15,22 17,12 20,6 Z"
              fill="#ffc247"
              stroke="#231009"
              strokeWidth="1.2"
            />
            {/* Mastro / Vergas */}
            <line x1="15" y1="18" x2="25" y2="18" stroke="#231009" strokeWidth="1.5" />
            <line x1="16" y1="25" x2="24" y2="25" stroke="#231009" strokeWidth="1.2" />
            <circle cx="20" cy="18" r="1.5" fill="#231009" />
          </svg>
        </div>}

        {/* Agulha / Vetor da Direção do Vento (Gira para onde o vento sopra) */}
        <div
          ref={smoothDir}
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
        >
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full filter drop-shadow-[0_0_5px_rgba(127,227,240,0.9)]"
          >
            {/* Seta do Vento (Ponta apontando na direção de sopro) */}
            {/* Ponta Laranja/Ciano Luminescente */}
            <polygon
              points="50,14 44,28 50,24 56,28"
              fill="#7fe3f0"
              stroke="#231009"
              strokeWidth="1"
            />
            {/* Linha de Fluxo / Haste da Agulha */}
            <line
              x1="50"
              y1="24"
              x2="50"
              y2="58"
              stroke="#7fe3f0"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Cauda com Penas de Biruta / Vento */}
            <path
              d="M47,56 L50,52 L53,56 M46,62 L50,58 L54,62 M48,68 L50,65 L52,68"
              fill="none"
              stroke="#45bfd6"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {/* Ponto Central de Pivô */}
            <circle cx="50" cy="50" r="3" fill="#ffd400" stroke="#231009" strokeWidth="1" />
          </svg>
        </div>
        </div>

        {/* Efeito Brilho de Vidro da Bússola */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            background: 'linear-gradient(135deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.03) 45%, transparent 60%)'
          }}
        />
      </div>

      {/* Plaqueta de telemetria: força do vento, ponto de vela e abertura das velas. A direção já está na agulha, e o
          casco no anel; a madeira só aparece quando há o que reparar. */}
      <div
        className="mt-1 px-2 py-1 rounded-md flex flex-col items-center justify-center gap-0.5 shadow-lg"
        style={{
          background: 'linear-gradient(180deg, #26160c 0%, #150b06 100%)',
          border: '1.5px solid #ffc247',
          boxShadow: '0 2px 8px rgba(0,0,0,0.8)'
        }}
      >
        <div className="flex items-center gap-1.5 leading-none">
          <span className="text-[12px] font-black font-mono text-[#ffd400]">
            {speed.toFixed(1)}<span className="text-[9px] text-white/70 font-normal"> m/s</span>
          </span>
          <span
            className="text-[10px] font-black uppercase tracking-wider px-1 rounded"
            style={{ backgroundColor: `${sailBadge.color}22`, color: sailBadge.color }}
          >
            {sailBadge.label}
          </span>
        </div>
        <div className="flex items-center gap-1.5 leading-none">
          {navTelemetry?.sailsPercent !== undefined && (
            <span
              className="text-[10px] font-mono font-bold"
              style={{ color: navTelemetry.sailsPercent > 0 ? '#ffd400' : 'rgba(255,255,255,0.45)' }}
              title={`Abertura das velas: ${navTelemetry.sailsPercent}%`}
            >
              ⛵{navTelemetry.sailsPercent}%
            </span>
          )}
          {hullIntegrity < 100 && (
            <span className="text-[10px] font-mono font-bold text-white/80" title="Madeira para reparos">
              🪵{Math.floor(wood)}
            </span>
          )}
        </div>
      </div>

      {/* Lista das ilhas mais próximas: nome (só das descobertas) e distância */}
      {marks.length > 0 && (
        <div className="mt-1 px-1.5 py-0.5 rounded-md flex flex-col gap-px shadow-lg" style={{ background: 'rgba(21,11,6,0.82)', border: '1px solid rgba(255,194,71,0.6)' }} data-testid="island-list">
          {marks.map((m) => (
            <div key={m.id} className="flex items-center gap-1 leading-none text-[10px] font-mono font-bold whitespace-nowrap" style={{ color: m.discovered ? '#ffd400' : '#9fb3c8' }}>
              <span className="inline-block w-[11px] h-[11px]"><IslandGlyph id={m.id} discovered={m.discovered} /></span>
              <span>{m.id === 'ship' ? 'Navio' : m.discovered ? ISLAND_NAMES[m.id] : '???'}</span>
              <span className="text-white/75 font-normal">{m.band}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
