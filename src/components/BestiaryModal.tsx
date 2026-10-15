import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { GAME } from '../core/state';
import { bestiaryStore } from '../ui/bestiaryStore';
import { BESTIARY_SPECIES, SPI, icSvg } from '../ui/svgIcons';
import { FishViewer, getFishThumbnails } from '../ui/bestiary/fishPreview';
import { FISH_SPECIES } from '../world/fish';

const Icon: React.FC<{ name: string; size: number }> = ({ name, size }) => (
  <span dangerouslySetInnerHTML={{ __html: icSvg(name, size) }} />
);

const speciesId = (index: number) => FISH_SPECIES[index]?.id;

const SpeciesCard: React.FC<{ index: number; thumb?: string; onSelect: (index: number) => void }> = ({ index, thumb, onSelect }) => {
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
    <div className="pn cd" role="button" tabIndex={0} onClick={() => onSelect(index)} onKeyDown={(e) => e.key === 'Enter' && onSelect(index)}>
      {thumb ? (
        <img className="th" src={thumb} alt={sp[0]} draggable={false} />
      ) : (
        draw && <span dangerouslySetInnerHTML={{ __html: icSvg(draw(sp[6], sp[7]), 48) }} />
      )}
      <b>{sp[0]}</b>
      <em>{sp[1]}</em>
      <span className="bg">{sp[2]}</span>
      <small>
        Porte: {sp[3]} · {sp[4]}
      </small>
    </div>
  );
};

/** Detalhe da espécie: peixe de perfil nadando ao vivo (um único canvas 3D) e a ficha ao lado. */
const SpeciesDetail: React.FC<{ index: number; onBack: () => void }> = ({ index, onBack }) => {
  const sp = BESTIARY_SPECIES[index];
  const info = FISH_SPECIES[index];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    const id = speciesId(index);
    if (!canvas || !id) return;
    const viewer = FishViewer.create(canvas, id);
    setLive(Boolean(viewer));
    return () => viewer?.dispose();
  }, [index]);

  const draw = SPI[sp[5]];
  return (
    <div id="bestiary-detail">
      <div className="bd-stage">
        <canvas ref={canvasRef} id="bestiary-fish-canvas" />
        {!live && draw && <span className="bd-fallback" dangerouslySetInnerHTML={{ __html: icSvg(draw(sp[6], sp[7]), 96) }} />}
      </div>
      <div className="bd-info">
        <button className="bd-back" onClick={onBack}>
          ← Voltar
        </button>
        <h2>{sp[0]}</h2>
        <em>{sp[1]}</em>
        <span className="bg">{sp[2]}</span>
        <p>{info?.desc}</p>
        <dl>
          <dt>Porte</dt>
          <dd>{sp[3]}</dd>
          <dt>Habitat</dt>
          <dd>{sp[4]}</dd>
          <dt>Velocidade</dt>
          <dd>{info?.speedText}</dd>
        </dl>
      </div>
    </div>
  );
};

/** Corpo do modal: só existe enquanto aberto, então a espécie selecionada volta a "nenhuma" ao fechar. */
const BestiaryPanel: React.FC = () => {
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selected !== null) setSelected(null);
      else bestiaryStore.close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  // Miniaturas só das espécies já descobertas; geradas uma vez e guardadas.
  const known = (GAME.discoveredSpecies || []).join(',');
  const thumbs = useMemo(() => {
    const ids = (GAME.discoveredSpecies || []).map(speciesId).filter((id): id is string => Boolean(id));
    return getFishThumbnails(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);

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
        {selected !== null ? (
          <SpeciesDetail index={selected} onBack={() => setSelected(null)} />
        ) : (
          <div id="bestiary-list">
            {BESTIARY_SPECIES.map((_, i) => (
              <SpeciesCard key={i} index={i} thumb={thumbs.get(speciesId(i) ?? '')} onSelect={setSelected} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const BestiaryModal: React.FC = () => {
  const open = useSyncExternalStore(bestiaryStore.subscribe, bestiaryStore.isOpen, bestiaryStore.isOpen);
  return open ? <BestiaryPanel /> : null;
};
