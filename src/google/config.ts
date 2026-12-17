// Lê as variáveis do Vite sem quebrar nos testes em Node (onde import.meta.env não existe).
const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>;

export const GOOGLE_CLIENT_ID = env.VITE_GOOGLE_CLIENT_ID ?? '';
/** Num app instalado o "segredo" do cliente não é secreto de verdade (fica dentro do APK). Uso pessoal. */
export const GOOGLE_CLIENT_SECRET = env.VITE_GOOGLE_CLIENT_SECRET ?? '';
/** Página no GitHub Pages que só repassa o retorno do Google para o link do app. */
export const OAUTH_REDIRECT = env.VITE_OAUTH_REDIRECT ?? 'https://bealou.github.io/MeuHabitTracker/oauth-callback.html';
