/**
 * Menu radial de ordens: fachada pública. A implementação está em `./radial/`.
 */
export { angDiff, getSubTabs, hasSubs, getSubTabAngles, resolveStickSelection } from './radial/geometry';
export { showOrderToast, setSailHoist, setRigRotation } from './radial/actions';
export { isRadialMenuOpen, getActiveRadialMenu, registerRadialMenu, registerRadialIcons, openRadialMenu, closeRadialMenu, toggleRadialMenu } from './radial/menuView';
export { updateRadialSelectionByDirection, executeSelectedRadialAction } from './radial/selection';
