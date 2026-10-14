import type { FishingSystem } from './FishingSystem';

export function updateHUD(sys: FishingSystem): void {
  const isReelFight = sys.equipped && sys.state === 'reel' && sys.fish;
  const isRunning = isReelFight && sys.fish.ph === 2;
  const fd = isRunning ? (sys.fish.fd || 0) : 0;

  const boxLateral = document.getElementById('fishing-box-lateral');
  if (boxLateral) {
    boxLateral.style.display = isReelFight ? 'block' : 'none';
  }

  const boxTension = document.getElementById('fishing-box-tension');
  if (boxTension) {
    boxTension.style.display = isReelFight ? 'block' : 'none';
  }

  if (sys.ui.pwb) {
    if (isReelFight) {
      sys.ui.pwb.style.opacity = '1';
      if (sys.ui.pwf) {
        if (isRunning && fd !== 0) {
          const pullIntensity = Math.min(1, Math.abs(fd) * 0.9 + 0.1);
          const halfWidth = pullIntensity * 50;
          if (fd < 0) {
            sys.ui.pwf.style.left = `${50 - halfWidth}%`;
            sys.ui.pwf.style.width = `${halfWidth}%`;
          } else {
            sys.ui.pwf.style.left = '50%';
            sys.ui.pwf.style.width = `${halfWidth}%`;
          }
        } else {
          sys.ui.pwf.style.left = '50%';
          sys.ui.pwf.style.width = '0%';
        }
      }
    } else {
      sys.ui.pwb.style.opacity = '0';
      if (sys.ui.pwf) {
        sys.ui.pwf.style.left = '50%';
        sys.ui.pwf.style.width = '0%';
      }
    }
  }

  if (sys.ui.tnb) {
    sys.ui.tnb.style.opacity = isReelFight ? '1' : '0';
    if (sys.ui.tnf) {
      sys.ui.tnf.style.width = (sys.tension * 100) + '%';
      sys.ui.tnf.style.background = sys.tension > 0.8
        ? '#e0553a'
        : 'linear-gradient(#ffd86e 0 50%, #e0a02a 50%)';
    }

    const tnVal = document.getElementById('fishing-tn-val');
    if (tnVal) {
      tnVal.textContent = isReelFight ? Math.round(sys.tension * 100) + '%' : '0%';
      tnVal.style.color = sys.tension > 0.8 ? '#e0553a' : 'var(--cr)';
    }
  }

  if (sys.ui.btnAction && sys.ui.btnLabel && sys.ui.btnIcon) {
    const STAGE_CONFIG: Record<string, { icon: string; label: string }> = {
      charge: { icon: '⚡', label: 'FORÇA' },
      wait: { icon: '🌊', label: 'AGUARDE' },
      approach: { icon: '👀', label: 'ATENTO' },
      bite_pause: { icon: '👀', label: 'ATENTO' },
      bite: { icon: '❗', label: 'FISGAR!' },
      suspicious: { icon: '?', label: 'DESCONFIADO' },
      escape: { icon: '💨', label: 'FUGIU' },
      reel: { icon: '🔄', label: 'RECOLHER' },
      catch: { icon: '⭐', label: 'COLETAR' },
      default: { icon: '🎣', label: 'LANÇAR' }
    };

    const cfg = STAGE_CONFIG[sys.state] || STAGE_CONFIG.default;
    sys.ui.btnIcon.textContent = cfg.icon;
    sys.ui.btnLabel.textContent = cfg.label;

    if (sys.state === 'bite') {
      sys.ui.btnAction.style.setProperty('--bg', 'linear-gradient(#ff6e6e 0 34%, #e03a3a 34% 67%, #a82020 67%)');
    } else {
      sys.ui.btnAction.style.removeProperty('--bg');
    }
  }

  const isTouchDev = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;

  if (sys.ui.btnLeft) {
    const showLeft = isTouchDev && isRunning && fd === 1;
    sys.ui.btnLeft.classList.toggle('visible', showLeft);
    sys.ui.btnLeft.classList.toggle('pulse', showLeft && !sys.btnLeftHold);
  }

  if (sys.ui.btnRight) {
    const showRight = isTouchDev && isRunning && fd === -1;
    sys.ui.btnRight.classList.toggle('visible', showRight);
    sys.ui.btnRight.classList.toggle('pulse', showRight && !sys.btnRightHold);
  }
}
