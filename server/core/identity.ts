import { hmacHex } from './hmac';

/**
 * Identidade assinada: a sala dá a cada jogador um token `<id>.<assinatura>`, que o jogo guarda no aparelho e apresenta
 * ao entrar. A assinatura é HMAC-SHA256 do id com uma chave que só o dono do servidor conhece (variável `IDENTITY_KEY`),
 * então ninguém inventa o token de outro nem troca o id do seu. O id estável permite reservar o nome do jogador e
 * derrubar a sessão antiga quando ele reconecta. Sem a chave, a identidade fica desligada (como antes).
 */
export interface Identity {
  /** Cria um id novo e o token assinado dele. */
  issue(): { uid: string; token: string };
  /** O id do token, se a assinatura confere; senão null. */
  verify(token: unknown): string | null;
}

const UID_BYTES = 12;
const MAC_HEX = 32;
const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Comparação sem sair no primeiro byte diferente (a assinatura não vaza por tempo de resposta). */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function makeIdentity(key: string, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): Identity {
  const mac = (uid: string): string => hmacHex(key, 'uid:' + uid).slice(0, MAC_HEX);
  return {
    issue() {
      const uid = hex(random(UID_BYTES));
      return { uid, token: `${uid}.${mac(uid)}` };
    },
    verify(token) {
      if (typeof token !== 'string' || token.length > 100) return null;
      const dot = token.indexOf('.');
      if (dot <= 0) return null;
      const uid = token.slice(0, dot);
      if (!/^[0-9a-f]{24}$/.test(uid)) return null;
      return same(token.slice(dot + 1), mac(uid)) ? uid : null;
    },
  };
}
