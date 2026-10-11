import { GAME } from '../core/state';
import { BESTIARY_SPECIES, SPI, icSvg } from './svgIcons';

class BestiaryModalManager {
  private modalEl: HTMLElement | null = null;

  public init(): void {
    this.modalEl = document.getElementById('bestiary-modal');
  }

  public open(): void {
    if (!this.modalEl) {
      this.modalEl = document.getElementById('bestiary-modal');
    }
    if (this.modalEl) {
      this.render();
      this.modalEl.classList.add('on');
      this.modalEl.style.display = 'grid';
    }
  }

  public close(): void {
    if (!this.modalEl) {
      this.modalEl = document.getElementById('bestiary-modal');
    }
    if (this.modalEl) {
      this.modalEl.classList.remove('on');
      this.modalEl.style.display = 'none';
    }
  }

  public render(): void {
    const listEl = document.getElementById('bestiary-list');
    if (!listEl) return;

    listEl.innerHTML = '';
    const discovered = GAME.discoveredSpecies || [];

    BESTIARY_SPECIES.forEach((sp, idx) => {
      const isKnown = discovered.includes(idx);
      const card = document.createElement('div');

      if (isKnown) {
        card.className = 'pn cd';
        const typeKey = sp[5];
        const fn = SPI[typeKey];
        const iconSvg = fn ? icSvg(fn(sp[6], sp[7]), 48) : '';

        card.innerHTML = `
          ${iconSvg}
          <b>${sp[0]}</b>
          <em>${sp[1]}</em>
          <span class="bg">${sp[2]}</span>
          <small>Porte: ${sp[3]} · ${sp[4]}</small>
        `;
      } else {
        card.className = 'pn cd u';
        card.innerHTML = `
          <span class="gl">?</span>
          <b>Desconhecido</b>
          <em>Espécie não catalogada</em>
          <span class="bg">???</span>
          <small>Porte: ??? · ???</small>
        `;
      }

      listEl.appendChild(card);
    });
  }
}

export const bestiaryModal = new BestiaryModalManager();
if (typeof window !== 'undefined') {
  (window as any).bestiaryModal = bestiaryModal;
}
