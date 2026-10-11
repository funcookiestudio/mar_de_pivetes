/**
 * ammo.ts — Tipos e propriedades balísticas das munições de canhão.
 *
 * Três munições com perfis distintos:
 *  - Maciça: bola de ferro padrão, equilíbrio de dano contra casco e mastro.
 *  - Corrente: duas meias-esferas ligadas por barra, destroça mastros e velas.
 *  - Metralha: dispersão de esferas menores para varrer velas e tripulação.
 */

/** Partes de um navio passíveis de receber dano de artilharia */
export type TargetPartType = 'hull' | 'mast' | 'sail';

export interface AmmoConfig {
  /** Nome descritivo da munição */
  n: string;
  /** Multiplicador de velocidade de disparo */
  vel: number;
  /** Multiplicador do tempo de recarga */
  rec: number;
  /** Multiplicador do coeficiente de arrasto aerodinâmico */
  cd: number;
  /** Multiplicador de dano aplicado conforme o tipo de parte atingida */
  k: Record<TargetPartType, number>;
  /** Quantidade de projéteis disparados (1 para disparo único, >1 para estilhaços/metralha) */
  pel?: number;
  /** Ângulo do cone de dispersão extra em graus */
  cone?: number;
}

/** Tabela com as 3 munições disponíveis */
export const AMMO: readonly AmmoConfig[] = [
  {
    n: 'Maciça',
    vel: 1,
    rec: 1,
    cd: 1,
    k: {
      hull: 1,
      mast: 1,
      sail: 0.4,
    },
  },
  {
    n: 'Corrente',
    vel: 0.85,
    rec: 1.1,
    cd: 1.3,
    k: {
      hull: 0.25,
      mast: 0.8,
      sail: 3,
    },
  },
  {
    n: 'Metralha',
    vel: 1,
    rec: 0.9,
    cd: 3,
    k: {
      hull: 0.14,
      mast: 0.1,
      sail: 0.5,
    },
    pel: 7,
    cone: 3.5,
  },
];
