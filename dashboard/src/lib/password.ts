// Sin 0/O ni 1/l/I: esta contraseña se dicta o se copia a mano.
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUPS = 4;
const GROUP_SIZE = 4;

/** Contraseña inicial aleatoria en grupos legibles, por ejemplo `kR7m-Zq2x-9fTb-Hw4n` (unos 93 bits). */
export const generatePassword = (): string => {
  // Se descartan los bytes que sesgarían el resto de la división.
  const limit = 256 - (256 % ALPHABET.length);
  let text = '';
  while (text.length < GROUPS * GROUP_SIZE) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < limit && text.length < GROUPS * GROUP_SIZE) text += ALPHABET[byte % ALPHABET.length];
    }
  }
  return text.match(new RegExp(`.{${GROUP_SIZE}}`, 'g'))!.join('-');
};
