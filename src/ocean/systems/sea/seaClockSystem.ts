import { SEAS } from '../../../core/state';
import { DEBUG_FLAGS } from '../../../core/debugProfiler';
import { baseAmp, baseChop } from '../../sea/seaControl';
import { followWaveHeading } from '../../../world/ocean';
import { stepSwellHeading, windSeaFactor } from '../../../world/wind';
import { sharedSeaTime, waveTime } from '../../../net/seaClock';
import { oceanOffMask } from '../../shaders/oceanFx';
import { syncWaveUniforms } from '../../sea/OceanMesh';
import type { SceneSystem } from '../types';

/** Relógio do mar: avança o tempo das ondas e deixa altura e direção do mar seguirem o vento. */
export const seaClockSystem: SceneSystem = {
  name: 'seaClock',
  update(rt, frame) {
    const { dt } = frame;
    // Atualiza tempo de animação das ondas (conectado: o relógio da sala, igual para todos)
    const shared = sharedSeaTime();
    if (shared !== null) rt.uniforms.uT.value = waveTime(shared);
    else rt.uniforms.uT.value += dt;
    SEAS.wt = rt.uniforms.uT.value;

    // Altura e agitação: este é o único lugar que as escreve (`seaControl` guarda o que o jogador e a sala pedem).
    // A base vem do jogador (ou da sala, online); o vento (com inércia) aumenta ou reduz. Chave "Ondas" do painel de
    // FPS desligada: mar liso (a altura e a física seguem a mesma amplitude)
    rt.uniforms.uH.value = DEBUG_FLAGS.waves ? baseAmp() * windSeaFactor() : 0;
    rt.uniforms.uC.value = baseChop();
    rt.uniforms.uOff.value = oceanOffMask(DEBUG_FLAGS);
    SEAS.amp = rt.uniforms.uH.value;
    SEAS.chop = rt.uniforms.uC.value;

    // Direção: as ondas giram devagar rumo à direção do vento (CPU e GPU usam o mesmo ângulo)
    SEAS.swellDir = stepSwellHeading(SEAS.swellDir, dt);
    // Na rede do toro (CPU e GPU leem as mesmas vagas): troca suave de vetor quando o mar gira; ver world/waveLattice.ts
    followWaveHeading(SEAS.swellDir, dt);
    syncWaveUniforms(rt.uniforms);
  },
};
