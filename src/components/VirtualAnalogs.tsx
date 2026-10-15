import React, { useRef, useCallback, useState, useEffect } from 'react';
import { joy, camJoy, fpvView, interactionState, cameraState, VIRTUAL_ANALOGS } from '../core/state';
import { CONTROLS } from '../core/controlSettings';
import { isAimActive } from '../combat/cannon/cannonAim';

interface DynamicJoystickProps {
  isFpv?: boolean;
}

export const VirtualAnalogs: React.FC<DynamicJoystickProps> = ({ isFpv = false }) => {
  const [aimLabels, setAimLabels] = useState(false);
  useEffect(() => { const id = window.setInterval(() => setAimLabels(isAimActive()), 150); return () => window.clearInterval(id); }, []);
  const isShipMode = !isFpv;

  // Referências para o analógico esquerdo (Movimento / Leme)
  const leftBaseRef = useRef<HTMLDivElement | null>(null);
  const leftKnobRef = useRef<HTMLDivElement | null>(null);
  const leftBeamRef = useRef<HTMLDivElement | null>(null);
  const leftSurgeRef = useRef<HTMLDivElement | null>(null);
  const leftPointerIdRef = useRef<number | null>(null);
  const leftBasePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Referências para controle da câmera no lado direito
  const rightPointerIdRef = useRef<number | null>(null);
  const rightLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rightTouchHintRef = useRef<HTMLDivElement | null>(null);

  const MAX_RADIUS = 52;

  // =========================================================================
  // ANALÓGICO ESQUERDO: MOVIMENTO DO JOGADOR (FPV) OU LEME & VELAS (3ª PESSOA)
  // =========================================================================
  const handleLeftDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerIdRef.current !== null) return;
    leftPointerIdRef.current = e.pointerId;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}

    const x = e.clientX;
    const y = e.clientY;
    leftBasePosRef.current = { x, y };

    if (leftBaseRef.current) {
      leftBaseRef.current.style.transition = 'none';
      leftBaseRef.current.style.opacity = '1';
      leftBaseRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(1)`;
    }

    if (leftKnobRef.current) {
      leftKnobRef.current.style.transition = 'none';
      leftKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }

    if (leftBeamRef.current) {
      leftBeamRef.current.style.width = '0px';
      leftBeamRef.current.style.opacity = '0';
    }

    if (leftSurgeRef.current) {
      leftSurgeRef.current.style.opacity = '0';
    }

    joy.id = e.pointerId;
    joy.dx = 0;
    joy.dy = 0;
  }, []);

  const handleLeftMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerIdRef.current !== e.pointerId) return;

    const base = leftBasePosRef.current;
    let dx = e.clientX - base.x;
    let dy = e.clientY - base.y;
    let dist = Math.hypot(dx, dy);
    let angle = Math.atan2(dy, dx);

    // MODO DINÂMICO FLUTUANTE (Floating Dynamic Joystick):
    // Se o dedo arrastar além do raio, a base desliza suavemente com o polegar
    if (dist > MAX_RADIUS) {
      const excess = dist - MAX_RADIUS;
      base.x += Math.cos(angle) * excess;
      base.y += Math.sin(angle) * excess;
      leftBasePosRef.current = base;

      if (leftBaseRef.current) {
        leftBaseRef.current.style.transform = `translate3d(${base.x}px, ${base.y}px, 0) translate(-50%, -50%) scale(1)`;
      }

      dx = e.clientX - base.x;
      dy = e.clientY - base.y;
      dist = Math.hypot(dx, dy);
      angle = Math.atan2(dy, dx);
    }

    const clampedDist = Math.min(dist, MAX_RADIUS);
    const px = Math.cos(angle) * clampedDist;
    const py = Math.sin(angle) * clampedDist;

    if (leftKnobRef.current) {
      leftKnobRef.current.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    }

    const norm = clampedDist / MAX_RADIUS;
    if (leftBeamRef.current) {
      if (norm > 0.08) {
        const deg = (angle * 180) / Math.PI;
        leftBeamRef.current.style.width = `${clampedDist}px`;
        leftBeamRef.current.style.transform = `rotate(${deg}deg)`;
        leftBeamRef.current.style.opacity = `${Math.min(0.85, norm * 1.2)}`;
      } else {
        leftBeamRef.current.style.width = '0px';
        leftBeamRef.current.style.opacity = '0';
      }
    }

    const isSprint = norm > 0.85;
    VIRTUAL_ANALOGS.sprint = isSprint;
    if (leftSurgeRef.current) {
      leftSurgeRef.current.style.opacity = isSprint ? '1' : '0';
    }

    const profile = isFpv ? CONTROLS.fpv.left : CONTROLS.freeCam.left;
    const deadzone = profile.deadzone;

    if (norm < deadzone) {
      joy.dx = 0;
      joy.dy = 0;
    } else {
      const scaledNorm = (norm - deadzone) / (1 - deadzone);
      const curve = Math.pow(scaledNorm, 1.12);
      const xInvert = profile.invertX ? -1 : 1;
      joy.dx = Math.cos(angle) * curve * profile.sensX * xInvert;
      joy.dy = Math.sin(angle) * curve * profile.sensY;
    }
  }, [MAX_RADIUS, isFpv]);

  const handleLeftUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerIdRef.current !== e.pointerId) return;
    leftPointerIdRef.current = null;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}

    joy.dx = 0;
    joy.dy = 0;
    joy.id = -1;
    VIRTUAL_ANALOGS.sprint = false;

    if (leftKnobRef.current) {
      leftKnobRef.current.style.transition = 'transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1)';
      leftKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }

    if (leftBeamRef.current) {
      leftBeamRef.current.style.width = '0px';
      leftBeamRef.current.style.opacity = '0';
    }

    if (leftSurgeRef.current) {
      leftSurgeRef.current.style.opacity = '0';
    }

    if (leftBaseRef.current) {
      leftBaseRef.current.style.transition = 'opacity 0.22s ease, transform 0.22s ease';
      leftBaseRef.current.style.opacity = '0';
      leftBaseRef.current.style.transform = `translate3d(${leftBasePosRef.current.x}px, ${leftBasePosRef.current.y}px, 0) translate(-50%, -50%) scale(0.85)`;
    }
  }, []);

  // =========================================================================
  // LADO DIREITO: CONTROLE DINÂMICO DA CÂMERA (ARRASTE / OLHAR AO REDOR)
  // =========================================================================
  const handleRightDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerIdRef.current !== null) return;
    rightPointerIdRef.current = e.pointerId;
    rightLastPosRef.current = { x: e.clientX, y: e.clientY };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (_) {}

    if (rightTouchHintRef.current) {
      rightTouchHintRef.current.style.transition = 'none';
      rightTouchHintRef.current.style.opacity = '0.7';
      rightTouchHintRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) scale(1)`;
    }

    camJoy.id = e.pointerId;
    camJoy.dx = 0;
    camJoy.dy = 0;
  }, []);

  const handleRightMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerIdRef.current !== e.pointerId) return;

    const deltaX = e.clientX - rightLastPosRef.current.x;
    const deltaY = e.clientY - rightLastPosRef.current.y;
    rightLastPosRef.current = { x: e.clientX, y: e.clientY };

    if (rightTouchHintRef.current) {
      rightTouchHintRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%) scale(1)`;
    }

    const profile = isFpv ? CONTROLS.fpv.right : CONTROLS.freeCam.right;
    const yInvert = profile.invertY ? -1 : 1;

    // Em Primeira Pessoa (FPV): gira diretamente a cabeça/visão do jogador
    if (cameraState.fpv) {
      if (Math.abs(deltaX) < 150 && Math.abs(deltaY) < 150) {
        fpvView.yaw -= deltaX * 0.0036 * profile.sensX;
        fpvView.pit = Math.max(-1.4, Math.min(1.4, fpvView.pit - deltaY * 0.0032 * profile.sensY * yInvert));
        interactionState.pX += deltaX;
        interactionState.pY += deltaY;
      }
    } else {
      // Em Terceira Pessoa: orbita a câmera suavemente ao redor do navio
      if (Math.abs(deltaX) < 150 && Math.abs(deltaY) < 150) {
        camJoy.dx = deltaX * 0.08 * profile.sensX;
        camJoy.dy = deltaY * 0.08 * profile.sensY * yInvert;
      }
    }
  }, [isFpv]);

  const handleRightUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerIdRef.current !== e.pointerId) return;
    rightPointerIdRef.current = null;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch (_) {}

    camJoy.dx = 0;
    camJoy.dy = 0;
    camJoy.id = -1;

    if (rightTouchHintRef.current) {
      rightTouchHintRef.current.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      rightTouchHintRef.current.style.opacity = '0';
      rightTouchHintRef.current.style.transform = `${rightTouchHintRef.current.style.transform} scale(0.6)`;
    }
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-[var(--z-analog)] overflow-hidden touch-none">
      {/* ========================================================================= */}
      {/* ZONA DE MOVIMENTO (METADE ESQUERDA DA TELA)                                */}
      {/* ========================================================================= */}
      <div
        id="touch-zone-movement"
        onPointerDown={handleLeftDown}
        onPointerMove={handleLeftMove}
        onPointerUp={handleLeftUp}
        onPointerCancel={handleLeftUp}
        className="absolute left-0 top-[60px] w-[50vw] bottom-0 pointer-events-auto touch-none z-[var(--z-touch)] cursor-grab active:cursor-grabbing"
        style={{ touchAction: 'none' }}
      />

      {/* ========================================================================= */}
      {/* ZONA DE CÂMERA / MIRA (METADE DIREITA DA TELA)                            */}
      {/* ========================================================================= */}
      <div
        id="touch-zone-camera"
        onPointerDown={handleRightDown}
        onPointerMove={handleRightMove}
        onPointerUp={handleRightUp}
        onPointerCancel={handleRightUp}
        className="absolute right-0 top-[60px] w-[50vw] bottom-0 pointer-events-auto touch-none z-[var(--z-touch)] cursor-grab active:cursor-grabbing"
        style={{ touchAction: 'none' }}
      />

      {/* ========================================================================= */}
      {/* VISUAL DINÂMICO DO ANALÓGICO ESQUERDO (Surge apenas no toque)            */}
      {/* ========================================================================= */}
      <div
        ref={leftBaseRef}
        className="pointer-events-none fixed top-0 left-0 transition-opacity"
        style={{
          zIndex: 'var(--z-analog-knob)',
          opacity: 0,
          willChange: 'transform, opacity'
        }}
      >
        <div
          ref={leftSurgeRef}
          className="absolute -inset-3 rounded-full pointer-events-none opacity-0 transition-opacity duration-150"
          style={{
            border: '2px dashed #ffc247',
            boxShadow: '0 0 20px rgba(255, 194, 71, 0.6), inset 0 0 10px rgba(255, 212, 0, 0.4)'
          }}
        />

        <div
          className="w-[114px] h-[114px] rounded-full relative shadow-2xl flex items-center justify-center backdrop-blur-[2px]"
          style={{
            background: 'radial-gradient(circle, rgba(50, 30, 16, 0.9) 0%, rgba(22, 12, 6, 0.94) 75%, rgba(10, 5, 2, 0.98) 100%)',
            border: '2.5px solid rgba(255, 194, 71, 0.85)',
            boxShadow: '0 8px 28px rgba(0,0,0,0.7), 0 0 16px rgba(255, 194, 71, 0.35), inset 0 2px 10px rgba(0,0,0,0.8)'
          }}
        >
          <div className="absolute inset-2 rounded-full border border-white/10 pointer-events-none" />
          <div className="absolute w-[1.5px] h-full bg-white/15 pointer-events-none" />
          <div className="absolute h-[1.5px] w-full bg-white/15 pointer-events-none" />

          <span className="absolute top-1 text-[8.5px] font-black text-[#ffd400]/80 pointer-events-none">
            {aimLabels ? 'ELEV ▲' : isShipMode ? 'IÇAR ▲' : 'W'}
          </span>
          <span className="absolute bottom-1 text-[8.5px] font-black text-[#ffd400]/80 pointer-events-none">
            {aimLabels ? 'ELEV ▼' : isShipMode ? 'RECOLHER ▼' : 'S'}
          </span>
          <span className="absolute left-1.5 text-[8.5px] font-black text-[#ffd400]/80 pointer-events-none">
            {aimLabels ? '◄ POPA' : isShipMode ? '◄ BB' : 'A'}
          </span>
          <span className="absolute right-1.5 text-[8.5px] font-black text-[#ffd400]/80 pointer-events-none">
            {aimLabels ? 'PROA ►' : isShipMode ? 'EB ►' : 'D'}
          </span>

          <div
            ref={leftBeamRef}
            className="absolute left-1/2 top-1/2 h-[2.5px] bg-gradient-to-r from-[#ffd400]/20 to-[#ffe066] pointer-events-none origin-left opacity-0 rounded-full"
            style={{ width: '0px' }}
          />

          <div
            ref={leftKnobRef}
            className="w-12 h-12 rounded-full absolute shadow-xl flex items-center justify-center pointer-events-none"
            style={{
              background: 'radial-gradient(circle, #ffe066 10%, #d9954f 65%, #8a5230 100%)',
              border: '2.5px solid #231009',
              boxShadow: '0 4px 14px rgba(0,0,0,0.75), inset 0 2px 4px rgba(255,255,255,0.45)'
            }}
          >
            <span className="text-xl drop-shadow select-none">
              {aimLabels ? '🎯' : isShipMode ? '☸️' : '👞'}
            </span>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RETÍCULO DINÂMICO SUTIL DA CÂMERA (Apenas durante o arraste no lado direito) */}
      {/* ========================================================================= */}
      <div
        ref={rightTouchHintRef}
        className="pointer-events-none fixed top-0 left-0 w-10 h-10 rounded-full border border-cyan-400/50 flex items-center justify-center opacity-0 transition-opacity"
        style={{
          boxShadow: '0 0 12px rgba(34, 211, 238, 0.4)',
          background: 'radial-gradient(circle, rgba(6, 182, 212, 0.25) 0%, transparent 70%)',
          willChange: 'transform, opacity'
        }}
      >
        <span className="text-cyan-300 text-xs">👁️</span>
      </div>
    </div>
  );
};
