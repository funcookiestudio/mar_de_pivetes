import { shipModel } from '../../ship/ship';
import { radial } from './state';

export function registerRadialHelpers(helpers: any) {
  if (helpers && helpers.setAll) {
    radial.setAllFn = helpers.setAll;
  }
}

export function showOrderToast(msg: string) {
  const toast = document.getElementById('order-toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  if (radial.toastTimeout) clearTimeout(radial.toastTimeout);
  radial.toastTimeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 2500);
}

export function setSailHoist(group: string, hoistVal: number) {
  if (!shipModel || !shipModel.sails) return;
  shipModel.sails.forEach(so => {
    if (group === 'all') {
      so.t = hoistVal;
    } else if (group === 'front' && so.name === 'Bujarrona') {
      so.t = hoistVal;
    } else if (group === 'grande' && so.name === 'Grande') {
      so.t = hoistVal;
    } else if (group === 'gavea' && so.name === 'Gávea') {
      so.t = hoistVal;
    } else if (group === 'joanete' && so.name === 'Joanete') {
      so.t = hoistVal;
    } else if (group === 'rear' && so.name === 'Mezena') {
      so.t = hoistVal;
    } else if (group === 'main' && (so.name === 'Grande' || so.name === 'Gávea' || so.name === 'Joanete')) {
      so.t = hoistVal;
    }
  });
}

export function setRigRotation(group: string, dir: string) {
  if (!shipModel || !shipModel.rigs) return;
  shipModel.rigs.forEach(g => {
    let targetAngle = 0;
    if (dir === 'port') targetAngle = -g.lim;
    else if (dir === 'starboard') targetAngle = g.lim;
    else targetAngle = 0;

    if (group === 'all') {
      g.t = targetAngle;
    } else if (group === 'front' && g.name === 'Bujarrona') {
      g.t = targetAngle;
    } else if (group === 'main' && g.name === 'Principal') {
      g.t = targetAngle;
    } else if (group === 'rear' && g.name === 'Mezena') {
      g.t = targetAngle;
    }
  });
}
