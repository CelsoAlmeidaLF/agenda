// Regra da senha do backup (frase longa, diferente do PIN). Pura: sem DOM e sem cripto.
// A senha é a única proteção do arquivo que sai do aparelho, então o piso é de comprimento, não de "símbolos".
export const SENHA_BACKUP_MIN = 12;
export const SENHA_BACKUP_MAX = 200;

const COMUNS = ['123456789012', 'senha1234567', 'senhasenhasenha', 'passwordpassword', 'qwertyuiopas', 'studioagenda', 'studio agenda', 'backupbackup', 'abcdefghijkl'];

export function senhaBackupProblem(senha) {
  const s = String(senha ?? '');
  if (s.length < SENHA_BACKUP_MIN) return `A senha do backup precisa ter pelo menos ${SENHA_BACKUP_MIN} caracteres. Uma frase com 4 palavras serve.`;
  if (s.length > SENHA_BACKUP_MAX) return `A senha do backup pode ter no máximo ${SENHA_BACKUP_MAX} caracteres.`;
  if (/^\d+$/.test(s)) return 'Não use só números: misture palavras ou letras.';
  if (new Set(s.toLowerCase()).size < 6) return 'Essa senha tem poucos caracteres diferentes. Use uma frase.';
  if (COMUNS.some((c) => s.toLowerCase().includes(c))) return 'Essa senha é muito comum. Escolha outra.';
  return null;
}
