/** Dados da build que está rodando, embutidos pelo Vite a partir do git. */
export interface BuildData {
  number: number;
  sha: string;
  date: string;
  dirty: boolean;
}

export const BUILD: BuildData = {
  number: typeof __BUILD_NUMBER__ === 'number' ? __BUILD_NUMBER__ : 0,
  sha: typeof __BUILD_SHA__ === 'string' ? __BUILD_SHA__ : 'dev',
  date: typeof __BUILD_DATE__ === 'string' ? __BUILD_DATE__ : '',
  dirty: typeof __BUILD_DIRTY__ === 'boolean' ? __BUILD_DIRTY__ : false,
};

/** Texto do selo: `B.27`, com `*` se houver alterações não commitadas, ou `B.dev` se o número for desconhecido. */
export function formatBuildLabel(build: BuildData = BUILD): string {
  const id = build.number > 0 ? String(build.number) : 'dev';
  return `B.${id}${build.dirty ? '*' : ''}`;
}

/** Texto do tooltip com detalhes da build. */
export function formatBuildDetails(build: BuildData = BUILD): string {
  const parts = [build.number > 0 ? `Build ${build.number}` : 'Build de desenvolvimento', build.sha];
  if (build.date) parts.push(build.date.slice(0, 10));
  if (build.dirty) parts.push('com alterações não commitadas');
  return parts.join(' · ');
}
