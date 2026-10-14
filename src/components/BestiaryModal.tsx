import React, { useEffect, useSyncExternalStore } from 'react';
import { GAME } from '../core/state';
import { bestiaryStore } from '../ui/bestiaryStore';
import { BESTIARY_SPECIES, SPI, icSvg } from '../ui/svgIcons';

const Icon: React.FC<{ name: string; size: number }> = ({ name, size }) => (
  <span dangerouslySetInnerHTML={{ __html: icSvg(name, size) }} />
);

const SpeciesCard: React.FC<{ index: number }> = ({ index }) => {
  const sp = BESTIARY_SPECIES[index];
  const known = (GAME.discoveredSpecies || []).includes(index);
  if (!known) {
    return (
      <div className="pn cd u">
        <span className="gl">?</span>
        <b>Desconhecido</b>
        <em>Espécie não catalogada</em>
        <span className="bg">???</span>
        <small>Porte: ??? · ???</small>
      </div>
    );
  }
  const draw = SPI[sp[5]];
  return (
    <div className="pn cd">
      {draw && <span dangerouslySetInnerHTML={{ __html: icSvg(draw(sp[6], sp[7]), 48) }} />}
      <b>{sp[0]}</b>
      <em>{sp[1]}</em>
      <span className="bg">{sp[2]}</span>
      <small>
        Porte: {sp[3]} · {sp[4]}
      </small>
    </div>
  );
};

export const BestiaryModal: React.FC = () => {
  const open = useSyncExternalStore(bestiaryStore.subscribe, bestiaryStore.isOpen, bestiaryStore.isOpen);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') bestiaryStore.close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      id="bestiary-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) bestiaryStore.close();
      }}
    >
      <div className="pn" id="bp">
        <div className="hd">
          <Icon name="book" size={34} />
          <div>
            <h1>BESTIÁRIO NÁUTICO</h1>
            <small>{BESTIARY_SPECIES.length} espécies catalogadas nas águas</small>
          </div>
          <div
            className="pn ab"
            onClick={() => bestiaryStore.close()}
            style={{ width: '42px', height: '42px', cursor: 'pointer' }}
            title="Fechar (Esc)"
          >
            <Icon name="x" size={22} />
          </div>
        </div>
        <div id="bestiary-list">
          {BESTIARY_SPECIES.map((_, i) => (
            <SpeciesCard key={i} index={i} />
          ))}
        </div>
      </div>
    </div>
  );
};
